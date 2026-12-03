export type Recipe = { id: string; title: string; url: string; ingredients: string[] };

export function ingredientLines(text: string) {
  return text.split(/\r?\n/).map((line) => line.trim().replace(/^[-•*]\s+/, ''))
    .filter(Boolean);
}

export function shoppingList(recipes: Recipe[]) {
  const entries = new Map<string, { key: string; ingredient: string; recipes: string[] }>();
  for (const recipe of recipes) {
    for (const ingredient of new Set(recipe.ingredients)) {
      const key = ingredient.toLowerCase().replace(/\s+/g, ' ').trim();
      const previous = entries.get(key);
      if (previous) {
        if (!previous.recipes.includes(recipe.title)) previous.recipes.push(recipe.title);
      } else {
        entries.set(key, { key, ingredient, recipes: [recipe.title] });
      }
    }
  }
  return [...entries.values()];
}
