import { readFile } from 'node:fs/promises';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const [filename, mode] = process.argv.slice(2);
if (!filename || (mode && mode !== '--apply')) {
  throw new Error('Usage: node functions/seed-catalog.js <catalog.json> [--apply]');
}

const records = JSON.parse(await readFile(filename, 'utf8'));
const ids = new Set();
if (!Array.isArray(records) || !records.length || records.length > 500) {
  throw new Error('Expected an array of 1–500 restaurant records.');
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

for (const record of records) {
  if (!record || typeof record.id !== 'string' || !/^[a-z0-9-]+$/.test(record.id) || ids.has(record.id)) {
    throw new Error('Every restaurant needs a unique lowercase document ID.');
  }
  ids.add(record.id);
  if (!hasText(record.name) || !(hasText(record.address) || hasText(record.neighborhood)) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(record.sourceDate ?? record.verifiedOn) ||
      !URL.canParse(record.sourceUrl) || new URL(record.sourceUrl).protocol !== 'https:' ||
      !Array.isArray(record.menu)) {
    throw new Error(`Invalid source or restaurant details for ${record.id}.`);
  }
  for (const item of record.menu) {
    if (!hasText(item?.name) || !Array.isArray(item.tags) || !item.tags.every(hasText) ||
        (item.priceCents !== undefined && (!Number.isSafeInteger(item.priceCents) || item.priceCents < 0))) {
      throw new Error(`Invalid menu entry for ${record.id}.`);
    }
  }
}

if (mode !== '--apply') {
  console.log(`Validated ${records.length} records for bbbRestaurants. Run with --apply to import.`);
} else {
  const projectId = process.env.FIRESTORE_EMULATOR_HOST ? 'demo-bbb' : 'crup-project';
  const db = getFirestore(initializeApp({ projectId }));
  const collection = db.collection('bbbRestaurants');
  let added = 0;
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(collection.limit(501));
    const missing = records.filter(({ id }) => !existing.docs.some((doc) => doc.id === id));
    if (existing.size + missing.length > 500) {
      throw new Error('The import would exceed the app’s 500-restaurant catalog limit.');
    }
    for (const { id, ...restaurant } of missing) {
      transaction.create(collection.doc(id), restaurant);
    }
    added = missing.length;
  });
  console.log(`Created ${added} records and skipped ${records.length - added} existing IDs in ${projectId}.`);
}
