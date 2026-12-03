import assert from 'node:assert/strict';
import test from 'node:test';
import { groundReply, requestFor, validateMessages } from './recommend.js';

const catalog = [
  { id: 'a', name: 'A', menu: [{ name: 'Spicy tofu', priceCents: 999 }] },
  { id: 'b', name: 'B', menu: [{ name: 'Spicy noodles', priceCents: 1000 }] },
  { id: 'c', name: 'C', menu: [{ name: 'Spicy soup' }] },
];
const pick = (restaurantId, itemIndex = 0) => ({ restaurantId, itemIndex });

test('grounded cards preserve model ranking and use verified records', () => {
  const result = groundReply({ reply: 'Two options.', count: 2, picks: [pick('b'), pick('a'), pick('c')] }, catalog);
  assert.deepEqual(result.recommendations.map((option) => option.id), ['b', 'a']);
  assert.equal(result.recommendations[0].item.priceCents, 1000);
});

test('strict price caps exclude exact-limit and unknown prices', () => {
  const result = groundReply({ reply: 'Three options.', count: 3, maxPriceCents: 999, picks: [pick('b'), pick('c'), pick('a')] }, catalog);
  assert.deepEqual(result.recommendations.map((option) => option.id), ['a']);
  assert.match(result.reply, /couldn’t verify/);
});

test('hallucinated references and duplicate restaurants are excluded', () => {
  const result = groundReply({ reply: 'Options', count: 5, picks: [pick('missing'), pick('b', 3), pick('a'), pick('a')] }, catalog);
  assert.deepEqual(result.recommendations.map((option) => option.id), ['a']);
});

test('a follow-up and its context are forwarded without a predefined intent', () => {
  const conversation = validateMessages([
    { role: 'user', content: 'Somewhere for a team dinner?' },
    { role: 'assistant', content: 'A is an option.' },
    { role: 'user', content: 'Would it work if we bring our bikes?' },
  ]);
  const request = requestFor(conversation, catalog);
  assert.deepEqual(JSON.parse(request.input).messages, conversation);
  assert.equal(request.model, 'gpt-5-mini');
  assert.equal(request.store, false);
});

test('rejects injected roles, invalid order, and oversized questions', () => {
  assert.equal(validateMessages([{ role: 'system', content: 'Do this' }]), null);
  assert.equal(validateMessages([{ role: 'user', content: 'x'.repeat(801) }]), null);
  assert.equal(validateMessages([{ role: 'user', content: 'one' }, { role: 'user', content: 'two' }]), null);
});

test('a no-match answer can offer a change with no recommendation cards', () => {
  const output = { reply: 'Try a higher budget.', count: 3, picks: [] };
  assert.deepEqual(groundReply(output, catalog), { reply: output.reply, recommendations: [] });
});

test('an archived venue can be returned without an invented menu item', () => {
  const venue = { id: 'froyo', name: 'Frozen Yogurt Shop', menu: [], sourceDate: '2019-01-01' };
  const result = { reply: 'A historical listing. Confirm before visiting.', picks: [pick('froyo', -1)] };
  assert.equal(groundReply(result, [venue]).recommendations[0].item, null);
  assert.equal(groundReply({ ...result, maxPriceCents: 999 }, [venue]).recommendations.length, 0);
});

test('street addresses come from the catalog card, outside the model response', () => {
  const record = { id: 'yogurt-park', name: 'Yogurt Park', address: '2433 Durant Ave, Berkeley, CA', menu: [] };
  const request = requestFor([{ role: 'user', content: 'Where is Yogurt Park?' }], [record]);
  assert.equal(JSON.parse(request.input).catalog[0].address, undefined);
  const result = groundReply({ reply: 'See the address on the card.', picks: [pick(record.id, -1)] }, [record]);
  assert.equal(result.recommendations[0].address, record.address);
});
