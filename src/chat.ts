import { parseQuickQuestion, rankRestaurants, withPilotMenus, type Intent, type PickResult } from '../functions/rank.js';
import { searchCatalog } from './catalog-search';
import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';

const useEmulators = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS === 'true';
const app = initializeApp(useEmulators ? {
  apiKey: 'demo-bbb-local',
  projectId: 'demo-bbb',
} : {
  apiKey: 'AIzaSyDni5-jj4B1zDFZPlEeJAQhVacObsoE0aM',
  authDomain: 'crup-project.firebaseapp.com',
  projectId: 'crup-project',
  storageBucket: 'crup-project.firebasestorage.app',
  messagingSenderId: '1059382916583',
  appId: '1:1059382916583:web:631fc2d4037c9553697942',
  measurementId: 'G-VLKHLD8YE1',
});
const auth = getAuth(app);
const functions = getFunctions(app, 'us-central1');

if (useEmulators) {
  connectAuthEmulator(auth, 'http://localhost:9099');
  connectFunctionsEmulator(functions, 'localhost', 5001);
}

if (import.meta.env.PROD && app.options.measurementId) {
  void import('firebase/analytics').then(async ({ getAnalytics, isSupported }) => {
    if (await isSupported()) getAnalytics(app);
  }).catch((error: unknown) => {
    console.warn('Firebase Analytics could not be initialized.', error);
  });
}

export type Message = { role: 'user' | 'assistant'; content: string };
export type Recommendation = {
  id: string;
  name: string;
  neighborhood?: string;
  address?: string;
  categories?: string[];
  sourceDate?: string;
  sourceUrl?: string;
  verifiedOn?: string;
  reason?: string;
  notes?: string;
  publishedHours?: { text: string; sourceUrl: string; checkedOn: string; timezone: string };
  item: { id?: string; name: string; priceCents?: number; tags?: string[]; categories?: string[] } | null;
};
type Response = { reply: string; recommendations: Recommendation[] };

const call = httpsCallable<{ messages: Message[] }, Response>(functions, 'restaurantChat');

export async function browseCatalog(question: string) {
  const { default: catalog } = await import('../catalog/berkeley.json');
  return searchCatalog(question, withPilotMenus(catalog), false);
}

export async function ask(messages: Message[]) {
  const question = messages.at(-1)?.content ?? '';
  const intent = messages.length === 1 ? parseQuickQuestion(question) : null;
  if (intent) return pickRestaurant(intent);
  try {
    await connectAnonymously();
    const { data } = await call({ messages });
    return data;
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (useEmulators || !(code?.startsWith('auth/') || ['functions/unavailable', 'functions/not-found', 'functions/internal', 'functions/resource-exhausted', 'functions/deadline-exceeded'].includes(code ?? ''))) {
      throw error;
    }
    const { default: catalog } = await import('../catalog/berkeley.json');
    return searchCatalog(question, withPilotMenus(catalog));
  }
}

let signIn: Promise<void> | undefined;

function connectAnonymously() {
  signIn ??= auth.authStateReady().then(async () => {
    if (!auth.currentUser) await signInAnonymously(auth);
  }).finally(() => { signIn = undefined; });
  return signIn;
}

const callPick = httpsCallable<{ intent: Intent }, PickResult & { mode: Intent['mode']; requestId: string }>(
  functions, 'restaurantPick', { timeout: 4000 },
);

export async function pickRestaurant(intent: Intent): Promise<PickResult> {
  try {
    await connectAnonymously();
    return (await callPick({ intent })).data;
  } catch (error) {
    if (useEmulators) throw error;
    const { default: catalog } = await import('../catalog/berkeley.json');
    const result = rankRestaurants(withPilotMenus(catalog), intent);
    return {
      ...result,
      reply: result.recommendations.length ? result.reply : `Using the saved catalog. ${result.reply}`,
    };
  }
}
