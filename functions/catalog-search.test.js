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

test('existing Firestore links point to the same verified revision as the current catalog', async () => {
  const { sourceLink } = await import('../src/source-link.ts');
  const oldSource = 'https://github.com/ninopierre/berkeley-restaurant-inspections/blob/a99ad4a6dd2fceaf2396010557df17b5c01e/Restaurant_Inspections.csv';
  const yogurtPark = catalog.find(({ name }) => /Yogurt Park/i.test(name));
  assert.equal(sourceLink(oldSource), yogurtPark.sourceUrl);
  assert.equal(sourceLink(yogurtPark.sourceUrl), yogurtPark.sourceUrl);
});

test('each homepage prompt returns catalog cards', async () => {
  const { catalogPrompts } = await import('../src/catalog-search.ts');
  for (const prompt of catalogPrompts) {
    const result = searchCatalog(prompt, catalog, false);
    assert.ok(result.recommendations.length > 0, prompt);
    assert.doesNotMatch(result.reply, /AI chat is temporarily unavailable/);
  }
});

test('the former spicy budget prompt offers two explicitly unverified leads', async () => {
  const { spicyBudgetLeads } = await import('../src/catalog-search.ts');
  const result = spicyBudgetLeads('Find me two spicy options under $10', catalog);
  assert.match(result.reply, /don’t have menu prices or spice levels/);
  assert.deepEqual(result.recommendations.map(({ name, item }) => [name, item]), [
    ['Imm Thai', null],
    ['Tacos Sinaloa', null],
  ]);
  assert.equal(spicyBudgetLeads('No spicy dishes under $10', catalog), null);
});

test('alternate wording still finds pizza, coffee and froyo', () => {
  for (const prompt of ['Any pizzerias nearby?', 'Where are the cafés?', 'I feel like fro-yo', 'Who has a slice of pizza?']) {
    assert.ok(searchCatalog(prompt, catalog).recommendations.length > 0, prompt);
  }
});
