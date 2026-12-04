import assert from 'node:assert/strict';
import test from 'node:test';
import { parseQuickQuestion, rankRestaurants, validateIntent, withPilotMenus } from './rank.js';

const intent = validateIntent({
  maxPriceCents: null, categories: [], flavorTags: [], requiredDietTags: [],
  area: null, areaRequired: false, excludedRestaurantIds: [], mode: 'ranked',
});
const item = (id, priceCents, tags) => ({ id, name: id, priceCents, tags });
const venue = (id, menu = []) => ({
  id, name: id, menu, categories: ['Thai restaurant'], neighborhood: 'Downtown',
  verifiedOn: '2026-12-01', sourceUrl: 'https://example.test/menu',
});
const ranked = (catalog, filters) => rankRestaurants(catalog, { ...intent, ...filters });
const catalog = [
  venue('a', [item('spicy-950', 950, ['spicy'])]),
  venue('b', [item('spicy-1000', 1000, ['spicy', 'vegetarian'])]),
  venue('c', [item('spicy-unknown', undefined, ['spicy']), item('vegetarian', 900, ['vegetarian'])]),
];

test('strict and inclusive caps use integer cents and exclude unknown prices', () => {
  for (const [prompt, expected] of [
    ['Spicy food under $10', ['a']],
    ['Spicy food at most $10', ['a', 'b']],
    ['Spicy food under $9.50', []],
  ]) {
    assert.deepEqual(rankRestaurants(catalog, parseQuickQuestion(prompt)).recommendations.map(({ id }) => id), expected);
  }
});

test('all required food tags must be present on the same dish', () => {
  const result = ranked(catalog, { flavorTags: ['spicy'], requiredDietTags: ['vegetarian'] });
  assert.deepEqual(result.recommendations.map(({ id }) => id), ['b']);
});

test('area is hard when required, and historical category listings are leads', () => {
  const lead = { id: 'lead', name: 'Yogurt', categories: ['frozen yogurt'], sourceDate: '2018-05-02', menu: [] };
  assert.equal(ranked([lead], { categories: ['frozen yogurt'] }).dataStatus, 'listing-lead');
  assert.equal(ranked([lead], { area: 'southside', areaRequired: true }).dataStatus, 'missing-data');
  assert.equal(ranked(catalog, { area: 'southside', areaRequired: true }).dataStatus, 'no-match');
});

test('surprise draws from the first five distinct venues and returns at most three', () => {
  const six = ['f', 'e', 'd', 'c', 'b', 'a'].map((id) => venue(id));
  const result = rankRestaurants(six, { ...intent, mode: 'surprise' }, () => 0.99);
  assert.deepEqual(result.recommendations.map(({ id }) => id), ['e', 'a', 'b']);
});

test('rejections exclude venues without loosening constraints', () => {
  const filters = { maxPriceCents: 999, flavorTags: ['spicy'] };
  assert.equal(ranked(catalog, filters).recommendations[0].id, 'a');
  const afterReject = ranked(catalog, { ...filters, excludedRestaurantIds: ['a'] });
  assert.deepEqual(afterReject.recommendations, []);
  assert.match(afterReject.reply, /No more picks/);
});

test('historical prices with no verification are missing data', () => {
  const [first] = catalog;
  assert.equal(ranked([{ ...first, verifiedOn: undefined }], { maxPriceCents: 999 }).dataStatus, 'missing-data');
});

test('fresh Firestore menu details win over the pilot menu', () => {
  const first = withPilotMenus([])[0];
  const edited = { ...first, menu: [{ ...first.menu[0], priceCents: 1111 }] };
  const result = ranked(withPilotMenus([edited]).filter(({ id }) => id === first.id), { categories: ['pizza'], maxPriceCents: 999 });
  assert.deepEqual(result.recommendations, []);
});

test('empty dated menus and unverified historical menus receive the bundled details', () => {
  const first = withPilotMenus([])[0];
  for (const existing of [
    { ...first, menu: [] },
    { ...first, verifiedOn: undefined, menu: [{ name: 'Old dish', priceCents: 1 }] },
  ]) {
    assert.deepEqual(withPilotMenus([existing]).find(({ id }) => id === first.id).menu, first.menu);
  }
});

test('dish categories prevent dessert and salad from satisfying a cuisine budget', () => {
  const pizza = withPilotMenus([]).filter(({ categories }) => categories.includes('pizza'));
  assert.deepEqual(ranked(pizza, { categories: ['pizza'], flavorTags: ['sweet'], maxPriceCents: 999 }).recommendations, []);
  assert.deepEqual(ranked(pizza, { categories: ['pizza'], flavorTags: ['light'], maxPriceCents: 999 }).recommendations, []);
});

test('unsupported and conversational requests stay on the existing chat path', () => {
  for (const question of ['Pizza open now?', 'What about Thai instead?', 'Which is better, Thai or pizza?',
    'Gluten-free pizza under $10', 'Pizza under $10 within five minutes', 'Spicy food but no pork']) {
    assert.equal(parseQuickQuestion(question), null);
  }
  assert.equal(validateIntent({ ...intent, area: null, areaRequired: true }), null);
});

test('the pilot can complete the spicy-under-$15 rejection flow', () => {
  const shortlist = withPilotMenus([]);
  const filters = { maxPriceCents: 1499, flavorTags: ['spicy'] };
  const first = ranked(shortlist, filters).recommendations[0];
  assert.ok(first.item.priceCents < 1500);
  const second = ranked(shortlist, { ...filters, excludedRestaurantIds: [first.id] }).recommendations[0];
  assert.ok(second.item.priceCents < 1500);
  assert.notEqual(first.id, second.id);
});
