import assert from 'node:assert/strict';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('Run this check with Firebase emulators:exec.');
const root = `http://${host}/v1/projects/demo-bbb/databases/(default)/documents`;
const doc = `${root}/bbbRestaurants/rules-check`;
const data = JSON.stringify({ fields: { name: { stringValue: 'Test Restaurant' } } });
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };

assert.equal((await fetch(doc, { method: 'PATCH', headers: owner, body: data })).status, 200);
assert.equal((await fetch(doc)).status, 200);
const list = await fetch(`${root}/bbbRestaurants`);
assert.equal(list.status, 200);
assert.ok((await list.json()).documents.some((record) => record.name.endsWith('/rules-check')));
assert.equal((await fetch(doc, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: data })).status, 403);
assert.equal((await fetch(`${root}/bbbInternal/chatUsage`)).status, 403);
console.log('Catalog reads are public, catalog writes are denied, and internal documents are private.');
