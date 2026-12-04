import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parseQuickQuestion, rankRestaurants, withPilotMenus } from './rank.js';

const listings = JSON.parse(readFileSync(new URL('../catalog/berkeley.json', import.meta.url), 'utf8'));
const catalog = withPilotMenus(listings);
const menus = withPilotMenus([]);

// These run against the actual shipped data, not fabricated menus.
test('the reported Southside burgers-under-$20 search and rejection have real dishes', () => {
  const intent = parseQuickQuestion('Burgers under $20 in Southside');
  const result = rankRestaurants(catalog, intent);
  assert.ok(result.recommendations.length >= 2);
  for (const card of result.recommendations) {
    assert.equal(card.neighborhood, 'Southside');
    assert.ok(card.item.priceCents < 2000);
    assert.match(card.item.name, /burger/i);
  }
  const next = rankRestaurants(catalog, { ...intent, excludedRestaurantIds: [result.recommendations[0].id] });
  assert.ok(next.recommendations.length);
  assert.notEqual(next.recommendations[0].id, result.recommendations[0].id);
});

test('every craving has a priced match except froyo, whose official price is unknown', () => {
  for (const craving of ['Spicy food', 'Savory food', 'Sweet food', 'Light food', 'Thai', 'Chinese', 'Korean', 'Mexican', 'Pizza', 'Burgers']) {
    assert.ok(rankRestaurants(catalog, parseQuickQuestion(`${craving} under $20`)).recommendations.length, craving);
  }
  const result = rankRestaurants(catalog, parseQuickQuestion('Froyo under $10 in Southside'));
  assert.deepEqual(result.recommendations, []);
  assert.equal(result.dataStatus, 'missing-data');
  assert.ok(result.suggestions.some(({ label }) => label === 'Any budget'));
});

test('each area has a priced pick, and spicy-under-$10 is supported', () => {
  for (const area of ['Southside', 'Northside', 'Downtown']) {
    const result = rankRestaurants(catalog, parseQuickQuestion(`Food under $10 in ${area}`));
    assert.ok(result.recommendations.length, area);
    assert.ok(result.recommendations.every((card) => card.neighborhood.toLowerCase() === area.toLowerCase()));
  }
  assert.ok(rankRestaurants(catalog, parseQuickQuestion('Spicy food under $10')).recommendations.length);
  assert.ok(rankRestaurants(catalog, parseQuickQuestion('Find me spicy dishes under $10')).recommendations.length);
});

test('raw dropdown aliases behave the same locally as server-validated filters', () => {
  const intent = { ...parseQuickQuestion('Froyo in Southside'), categories: ['froyo'] };
  const result = rankRestaurants(catalog, intent);
  assert.equal(result.recommendations[0].name, 'Yogurt Park');
  const budget = rankRestaurants(catalog, { ...intent, maxPriceCents: 999 });
  assert.equal(budget.dataStatus, 'missing-data');
  assert.ok(budget.suggestions.some(({ label }) => label === 'Any budget'));
});

test('all shipped filter combinations honor constraints; suggestions change one filter and work', () => {
  for (const maxPriceCents of [null, 999, 1499, 1999]) {
    for (const craving of ['', 'spicy', 'savory', 'sweet', 'light', 'thai', 'chinese', 'korean', 'mexican', 'pizza', 'burgers', 'froyo']) {
      for (const area of [null, 'southside', 'northside', 'downtown']) {
        const intent = parseQuickQuestion(`${craving || 'food'}${maxPriceCents === null ? '' : ` under $${(maxPriceCents + 1) / 100}`}${area ? ` in ${area}` : ''}`)
          ?? { maxPriceCents: null, categories: [], flavorTags: [], requiredDietTags: [], area: null, areaRequired: false, excludedRestaurantIds: [], mode: 'ranked' };
        const result = rankRestaurants(catalog, intent);
        for (const card of result.recommendations) {
          if (intent.areaRequired) assert.equal(card.neighborhood.toLowerCase(), intent.area);
          if (intent.maxPriceCents !== null) assert.ok(Number.isInteger(card.item?.priceCents) && card.item.priceCents <= intent.maxPriceCents);
          for (const tag of intent.flavorTags) assert.ok(card.item.tags.includes(tag));
          for (const category of intent.categories) assert.ok((card.item?.categories ?? card.categories).map((value) => value.toLowerCase().replace(/ restaurant$/, '')).includes(category));
        }
        for (const suggestion of result.suggestions ?? []) {
          assert.ok(rankRestaurants(catalog, suggestion.intent).recommendations.length);
          const changed = ['maxPriceCents', 'categories', 'flavorTags', 'area'].filter((key) => JSON.stringify(intent[key]) !== JSON.stringify(suggestion.intent[key]));
          assert.equal(changed.length, 1, suggestion.label);
          assert.deepEqual(suggestion.intent.requiredDietTags, intent.requiredDietTags);
        }
      }
    }
  }
});

test('bundled menus have unique venue/item IDs, dated HTTPS evidence and integer prices', () => {
  assert.equal(new Set(menus.map(({ id }) => id)).size, menus.length);
  for (const record of menus) {
    assert.match(record.sourceUrl, /^https:\/\//);
    assert.match(record.verifiedOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.equal(new Set(record.menu.map(({ id }) => id)).size, record.menu.length);
    for (const item of record.menu) {
      assert.ok(item.name && Array.isArray(item.tags));
      if (item.priceCents !== undefined) assert.ok(Number.isInteger(item.priceCents) && item.priceCents > 0);
    }
  }
});

test('published hours retain their evidence in ranked cards', () => {
  const restaurant = menus.find(({ name }) => name === 'The Smokehouse');
  const result = rankRestaurants([restaurant], parseQuickQuestion('Burgers under $10'));
  assert.equal(result.recommendations[0].publishedHours.timezone, 'America/Los_Angeles');
  assert.equal(result.recommendations[0].publishedHours.sourceUrl, restaurant.sourceUrl);
  for (const record of menus.filter((record) => record.publishedHours)) {
    assert.match(record.publishedHours.sourceUrl, /^https:\/\//);
    assert.match(record.publishedHours.checkedOn, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(record.publishedHours.text);
  }
});
