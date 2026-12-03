import assert from 'node:assert/strict';
import test from 'node:test';
import { recipeFromHtml, supportedRecipeUrl, fetchRecipe, captionRequest } from './recipe.js';
import { ingredientLines, shoppingList } from '../src/meal-data.ts';

test('extracts recipe ingredient lines from publisher markup', () => {
  const html = '<script type="application/ld+json">broken</script>' +
    '<script type="application/ld+json">' +
    JSON.stringify({ '@graph': [{ '@type': ['Recipe'], name: 'Soup', recipeIngredient: ['2 cups stock', '1 onion'] }] }) +
    '</script>';
  assert.deepEqual(recipeFromHtml(html), { title: 'Soup', ingredients: ['2 cups stock', '1 onion'] });
});

test('recipe fetching refuses private, spoofed, and redirected unapproved URLs', async (t) => {
  assert.equal(supportedRecipeUrl('https://127.0.0.1/foo'), null);
  assert.equal(supportedRecipeUrl('https://allrecipes.com.invalid/foo'), null);
  assert.equal(supportedRecipeUrl('https://www.allrecipes.com:8080/foo'), null);
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    status: 302, headers: { location: 'https://127.0.0.1/' },
  }));
  assert.equal(await fetchRecipe(supportedRecipeUrl('https://www.allrecipes.com/recipe/123')), null);
  assert.equal(transport.mock.callCount(), 1);
});

test('caption extraction keeps the supplied content as source data', () => {
  const request = captionRequest('Soup: 2 cups stock and 1 onion');
  assert.equal(request.input, 'Soup: 2 cups stock and 1 onion');
  assert.match(request.instructions, /explicitly mentioned/);
  assert.equal(request.text.format.strict, true);
});

test('shopping list groups repeated ingredient lines and keeps source recipes', () => {
  const recipes = [
    { id: 'a', title: 'Soup', ingredients: ingredientLines('- 1 onion\n\n2 cups stock') },
    { id: 'b', title: 'Tacos', ingredients: ingredientLines('1 Onion\n tortillas') },
  ];
  assert.deepEqual(shoppingList(recipes), [
    { key: '1 onion', ingredient: '1 onion', recipes: ['Soup', 'Tacos'] },
    { key: '2 cups stock', ingredient: '2 cups stock', recipes: ['Soup'] },
    { key: 'tortillas', ingredient: 'tortillas', recipes: ['Tacos'] },
  ]);
});
