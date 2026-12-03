import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { error as logError } from 'firebase-functions/logger';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import OpenAI, { toFile } from 'openai';
import { captionRequest, fetchRecipe, supportedRecipeUrl } from './recipe.js';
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
  timeoutSeconds: 65,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Refresh to reconnect to chat.');
  const messages = validateMessages(data?.messages);
  if (!messages) throw new HttpsError('invalid-argument', 'Enter a message of up to 800 characters.');

  let snapshot;
  try {
    snapshot = await db.collection('bbbRestaurants').select('name', 'neighborhood', 'address', 'sourceUrl', 'sourceDate', 'verifiedOn', 'categories', 'menu', 'notes').limit(500).get();
  } catch (error) {
    logError('Restaurant catalog read failed', { code: error?.code });
    throw new HttpsError('unavailable', 'The restaurant catalog could not be loaded. Try again shortly.');
  }
  const catalog = snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }))
    .filter((restaurant) => typeof restaurant.name === 'string' && Array.isArray(restaurant.menu));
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

export const importRecipe = onCall({
  region: 'us-central1',
  cors: [/^http:\/\/localhost(?::\d+)?$/, 'https://jayana-cpc.github.io'],
  secrets: [apiKey],
  maxInstances: 3,
  timeoutSeconds: 90,
}, async ({ auth, data }) => {
  if (!auth) throw new HttpsError('unauthenticated', 'Refresh to reconnect.');
  const caption = typeof data?.caption === 'string' ? data.caption.trim() : '';
  if (caption.length > 16000) throw new HttpsError('invalid-argument', 'Use a caption of up to 16,000 characters.');

  const url = typeof data?.url === 'string' && supportedRecipeUrl(data.url);
  if (url && !caption && !data?.audio) {
    try {
      const recipe = await fetchRecipe(url);
      if (recipe) return recipe;
    } catch {
      // The publisher may deny automated access or have no recipe markup.
    }
  }

  const audio = data?.audio;
  if (!caption && !audio) {
    throw new HttpsError('failed-precondition', 'No recipe ingredients were available from that link. Paste the caption or upload audio from the recipe.');
  }
  const formats = new Map([['audio/mpeg', 'mp3'], ['audio/mp4', 'm4a'], ['audio/wav', 'wav'], ['audio/webm', 'webm']]);
  if (!caption && (typeof audio?.base64 !== 'string' || audio.base64.length > 8_000_000 || !formats.has(audio.type))) {
    throw new HttpsError('invalid-argument', 'Use an MP3, M4A, WAV, or WebM audio file up to 6 MB.');
  }

  await reserveRequest();
  try {
    const client = new OpenAI({ apiKey: apiKey.value(), maxRetries: 0, timeout: 35000 });
    let text = caption;
    if (!text) {
      const bytes = Buffer.from(audio.base64, 'base64');
      const file = await toFile(bytes, `recipe.${formats.get(audio.type)}`, { type: audio.type });
      text = (await client.audio.transcriptions.create({ file, model: 'gpt-4o-mini-transcribe' })).text.slice(0, 16000);
    }
    const result = await client.responses.create(captionRequest(text));
    const recipe = JSON.parse(result.output_text);
    if (recipe.ingredients.length) return recipe;
  } catch (error) {
    logError('Recipe extraction failed', { status: error?.status, code: error?.code, name: error?.name });
    throw new HttpsError('unavailable', 'Recipe extraction is unavailable. You can enter ingredients and save the recipe below.');
  }
  throw new HttpsError('failed-precondition', 'No ingredients were identified. Enter the ingredients you want to save.');
});
