import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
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

export const restaurantChat = onCall({
  region: 'us-central1',
  cors: [/^http:\/\/localhost(?::\d+)?$/, 'https://jayana-cpc.github.io'],
  secrets: [apiKey],
  maxInstances: 3,
  concurrency: 10,
  timeoutSeconds: 45,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Refresh to reconnect to chat.');
  const messages = validateMessages(data?.messages);
  if (!messages) throw new HttpsError('invalid-argument', 'Enter a message of up to 800 characters.');

  let snapshot;
  try {
    snapshot = await db.collection('bbbRestaurants').select('name', 'neighborhood', 'address', 'sourceUrl', 'sourceDate', 'verifiedOn', 'categories', 'menu', 'notes').limit(500).get();
  } catch {
    throw new HttpsError('unavailable', 'The restaurant catalog could not be loaded. Try again shortly.');
  }
  const catalog = snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }))
    .filter((restaurant) => typeof restaurant.name === 'string' && Array.isArray(restaurant.menu));
  if (!catalog.length) {
    return { reply: 'The Berkeley restaurant catalog is empty. Try again after restaurants have been added.', recommendations: [] };
  }

  await reserveRequest();
  try {
    const openai = new OpenAI({ apiKey: apiKey.value(), maxRetries: 0, timeout: 30000 });
    const response = await openai.responses.create(requestFor(messages, catalog));
    return groundReply(JSON.parse(response.output_text), catalog);
  } catch {
    throw new HttpsError('unavailable', 'Chat is temporarily unavailable. Try again shortly.');
  }
});
