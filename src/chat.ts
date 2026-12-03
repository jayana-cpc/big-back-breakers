import { isSpicyBudgetSearch, searchCatalog, spicyBudgetLeads } from './catalog-search';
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

export async function browseCatalog(question: string) {
  const { default: catalog } = await import('../catalog/berkeley.json');
  return searchCatalog(question, catalog, false);
}

async function loadBudgetLeads(question: string) {
  if (!isSpicyBudgetSearch(question)) return null;
  const { default: catalog } = await import('../catalog/berkeley.json');
  return spicyBudgetLeads(question, catalog);
}

export async function ask(messages: Message[]) {
  const question = messages.at(-1)?.content ?? '';
  await auth.authStateReady();
  if (!auth.currentUser) await signInAnonymously(auth);
  try {
    const { data } = await call({ messages });
    if (data.recommendations.length || useEmulators) return data;
    return (await loadBudgetLeads(question)) ?? data;
  } catch (error) {
    const code = (error as { code?: string })?.code;
    if (useEmulators || !['functions/unavailable', 'functions/resource-exhausted', 'functions/deadline-exceeded'].includes(code ?? '')) {
      throw error;
    }
    const { default: catalog } = await import('../catalog/berkeley.json');
    return spicyBudgetLeads(question, catalog) ?? searchCatalog(question, catalog);
  }
}

type RecipeImportInput = { url: string; caption: string; audio?: { base64: string; type: string } };
const importCall = httpsCallable<RecipeImportInput, { title: string; ingredients: string[] }>(functions, 'importRecipe', { timeout: 95000 });

export async function extractRecipe(input: RecipeImportInput) {
  await auth.authStateReady();
  if (!auth.currentUser) await signInAnonymously(auth);
  return (await importCall(input)).data;
}
