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
});
const auth = getAuth(app);
const functions = getFunctions(app, 'us-central1');

if (useEmulators) {
  connectAuthEmulator(auth, 'http://localhost:9099');
  connectFunctionsEmulator(functions, 'localhost', 5001);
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
  item: { name: string; priceCents?: number; tags?: string[] } | null;
};
type Response = { reply: string; recommendations: Recommendation[] };

const call = httpsCallable<{ messages: Message[] }, Response>(functions, 'restaurantChat');

export async function ask(messages: Message[]) {
  await auth.authStateReady();
  if (!auth.currentUser) await signInAnonymously(auth);
  try {
    return (await call({ messages })).data;
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (useEmulators || !['functions/unavailable', 'functions/resource-exhausted', 'functions/deadline-exceeded'].includes(code ?? '')) {
      throw error;
    }
    const { default: catalog } = await import('../catalog/berkeley.json');
    return searchCatalog(messages.at(-1)?.content ?? '', catalog);
  }
}
