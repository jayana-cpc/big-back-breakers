import { randomUUID } from 'node:crypto';
import { parseQuickQuestion, rankRestaurants, validateIntent, withPilotMenus } from './rank.js';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { error as logError } from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import OpenAI from 'openai';
import { groundReply, requestFor, validateMessages } from './recommend.js';

initializeApp();
const db = getFirestore();
const apiKey = defineSecret('OPENAI_API_KEY');

async function reserveRequest(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const ref = db.collection('bbbInternal').doc('chatUsage');
  await db.runTransaction(async (transaction) => {
    const usage = (await transaction.get(ref)).data();
    const count = usage?.day === day ? usage.count : 0;
    if (count >= 200) {
      throw new HttpsError('resource-exhausted', 'The chat has reached its daily limit. Try again tomorrow (UTC).');
    }
    transaction.set(ref, { day, count: count + 1 });
  });
}

async function readCatalog() {
  let snapshot;
  try {
    snapshot = await db.collection('bbbRestaurants').select('name', 'neighborhood', 'address', 'sourceUrl', 'sourceDate', 'verifiedOn', 'categories', 'menu', 'notes', 'publishedHours').limit(500).get();
  } catch (error) {
    logError('Restaurant catalog read failed', { code: error?.code });
    throw new HttpsError('unavailable', 'The restaurant catalog could not be loaded. Try again shortly.');
  }
  return snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }))
    .filter((restaurant) => typeof restaurant.name === 'string' && Array.isArray(restaurant.menu));
}

export const restaurantPick = onCall({
  region: 'us-central1',
  cors: [/^http:\/\/localhost(?::\d+)?$/, 'https://jayana-cpc.github.io'],
  maxInstances: 3,
  timeoutSeconds: 15,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Refresh to reconnect to the catalog.');
  const intent = validateIntent(data?.intent);
  if (!intent) throw new HttpsError('invalid-argument', 'Choose valid quick-pick filters.');
  return {
    ...rankRestaurants(withPilotMenus(await readCatalog()), intent),
    mode: intent.mode,
    requestId: randomUUID(),
  };
});

export const restaurantChat = onCall({
  region: 'us-central1',
  cors: [/^http:\/\/localhost(?::\d+)?$/, 'https://jayana-cpc.github.io'],
  secrets: [apiKey],
  maxInstances: 3,
  concurrency: 10,
  timeoutSeconds: 65,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Refresh to reconnect to chat.');
  const messages = validateMessages(data?.messages);
  if (!messages) throw new HttpsError('invalid-argument', 'Enter a message of up to 800 characters.');

  const catalog = withPilotMenus(await readCatalog());
  const intent = messages.length === 1 ? parseQuickQuestion(messages[0].content) : null;
  if (intent) return rankRestaurants(catalog, intent);
  if (!catalog.length) {
    return { reply: 'The Berkeley restaurant catalog is empty. Try again after restaurants have been added.', recommendations: [] };
  }

  await reserveRequest();
  let response;
  try {
    const openai = new OpenAI({ apiKey: apiKey.value(), maxRetries: 1, timeout: 23000 });
    response = await openai.responses.create(requestFor(messages, catalog), { signal: AbortSignal.timeout(50000) });
  } catch (error) {
    logError('OpenAI request failed', {
      status: error?.status,
      code: error?.code,
      name: error?.name,
      requestId: error?.request_id,
    });
    if (['insufficient_quota', 'credit_balance_exhausted'].includes(error?.code)) {
      throw new HttpsError('unavailable', 'The AI provider quota is exhausted. The site owner needs to check API billing.');
    }
    throw new HttpsError('unavailable', 'The AI provider could not answer. Try again shortly.');
  }

  try {
    return groundReply(JSON.parse(response.output_text), catalog);
  } catch {
    logError('OpenAI returned an unusable recommendation', {
      status: response.status,
      reason: response.incomplete_details?.reason,
      responseId: response.id,
    });
    throw new HttpsError('unavailable', 'Chat received an incomplete answer. Try again shortly.');
  }
});
