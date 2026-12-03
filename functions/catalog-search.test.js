import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { searchCatalog } from '../src/catalog-search.ts';

const catalog = JSON.parse(readFileSync(new URL('../catalog/berkeley.json', import.meta.url), 'utf8'));

test('catalog search returns the froyo listing when AI is unavailable', () => {
  const result = searchCatalog('Where can I get froyo?', catalog);
  assert.match(result.reply, /AI chat is temporarily unavailable/);
  assert.match(result.recommendations[0].name, /Yogurt Park/i);
  assert.equal(result.recommendations[0].item, null);
});

test('catalog search does not imply unverified hours, price, or suitability', () => {
  for (const question of ['Froyo open now?', 'Pizza under $10?', 'Pizza for a group?']) {
    assert.deepEqual(searchCatalog(question, catalog).recommendations, []);
  }
});
