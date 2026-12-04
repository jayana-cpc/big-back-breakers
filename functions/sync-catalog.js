import { readFile } from 'node:fs/promises';
import { withPilotMenus } from './rank.js';

const args = process.argv.slice(2);
if (args.some((arg) => arg !== '--apply')) throw new Error('Usage: node functions/sync-catalog.js [--apply]');
const bundled = withPilotMenus([]);
const ids = new Set(bundled.map(({ id }) => id));
const listings = JSON.parse(await readFile(new URL('../catalog/berkeley.json', import.meta.url), 'utf8'));
const preview = withPilotMenus(listings).filter(({ id }) => ids.has(id));
if (!args.includes('--apply')) {
  console.log(JSON.stringify({ project: 'crup-project (or demo-bbb with FIRESTORE_EMULATOR_HOST)', collection: 'bbbRestaurants', records: preview }, null, 2));
  console.log('Preview only. Run with --apply to sync. Existing verified Firestore menus take precedence.');
} else {
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  const projectId = process.env.FIRESTORE_EMULATOR_HOST ? 'demo-bbb' : 'crup-project';
  const db = getFirestore(initializeApp({ projectId }));
  const collection = db.collection('bbbRestaurants');
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(collection.limit(501));
    const existing = snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }));
    const missing = bundled.filter(({ id }) => !existing.some((record) => record.id === id));
    if (snapshot.size + missing.length > 500) throw new Error('Sync would exceed the 500-record catalog limit.');
    const enriched = withPilotMenus(existing).filter(({ id }) => ids.has(id));
    for (const { id, ...record } of enriched) transaction.set(collection.doc(id), record);
  });
  console.log(`Synced ${bundled.length} enriched records to ${projectId}/bbbRestaurants.`);
}
