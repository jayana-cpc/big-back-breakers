import pilotMenus from './pilot-menus.json' with { type: 'json' };

const aliases = { froyo: 'frozen yogurt', 'frozen yogurt shop': 'frozen yogurt', hamburger: 'burgers' };
const normalize = (value) => {
  const term = typeof value === 'string' ? value.trim().toLowerCase().replace(/ restaurant$/, '') : '';
  return Object.hasOwn(aliases, term) ? aliases[term] : term;
};
const terms = (values) => Array.isArray(values) ? values.map(normalize).filter(Boolean) : [];
const areas = ['southside', 'northside', 'downtown'];
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function withPilotMenus(catalog) {
  const records = new Map(catalog.map((record) => [record.id, record]));
  for (const pilot of pilotMenus) {
    const existing = records.get(pilot.id);
    // An empty or historical menu must not hide the bundled, source-checked menu.
    const hasVerifiedMenu = existing?.menu?.some((item) =>
      /^\d{4}-\d{2}-\d{2}$/.test(item.verifiedOn ?? existing.verifiedOn ?? '') &&
      /^https:\/\//i.test(item.sourceUrl ?? existing.sourceUrl ?? ''));
    // The old listing date does not describe the replacement menu source.
    const { sourceDate: archivedDate, ...listing } = existing ?? {};
    records.set(pilot.id, hasVerifiedMenu
      ? { ...pilot, ...existing, neighborhood: existing.neighborhood || pilot.neighborhood }
      : { ...listing, ...pilot });
  }
  return [...records.values()];
}

export function validateIntent(value) {
  if (!value || !['ranked', 'surprise'].includes(value.mode)) return null;
  const { maxPriceCents: cap, area, areaRequired, excludedRestaurantIds } = value;
  if (cap !== null && (!Number.isInteger(cap) || cap < 0 || cap > 1000000)) return null;
  if (area !== null && !areas.includes(normalize(area))) return null;
  if (typeof areaRequired !== 'boolean' || (areaRequired && !area)) return null;
  const groups = [value.categories, value.flavorTags, value.requiredDietTags, excludedRestaurantIds];
  if (groups.some((group, index) => !Array.isArray(group) ||
    group.length > (index === 3 ? 500 : 12) ||
    group.some((term) => typeof term !== 'string' || !term.trim() || term.length > 120))) return null;
  return {
    maxPriceCents: cap, area: area === null ? null : normalize(area), areaRequired,
    categories: terms(value.categories), flavorTags: terms(value.flavorTags),
    requiredDietTags: terms(value.requiredDietTags), excludedRestaurantIds, mode: value.mode,
  };
}

function rank(catalog, intent, random) {
  const excluded = new Set(intent.excludedRestaurantIds);
  const cap = intent.maxPriceCents;
  const requiredTags = [...intent.flavorTags, ...intent.requiredDietTags];
  const needsItem = cap !== null || requiredTags.length > 0;
  let missing = false;
  const candidates = [];

  for (const restaurant of catalog) {
    if (excluded.has(restaurant.id)) continue;
    const categories = terms(restaurant.categories);
    const area = normalize(restaurant.neighborhood);
    const areaMatch = Boolean(intent.area && area === intent.area);
    if (intent.categories.some((category) => !categories.includes(category))) continue;
    if (intent.areaRequired && !areaMatch) {
      missing ||= !area;
      continue;
    }

    const menu = (restaurant.menu ?? []).filter((item) =>
      item && typeof item.name === 'string' && item.name.trim() &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.verifiedOn ?? restaurant.verifiedOn ?? '') &&
      /^https:\/\//i.test(item.sourceUrl ?? restaurant.sourceUrl ?? ''));
    if (needsItem && !menu.length) missing = true;
    const items = needsItem ? menu : [...menu, null];
    let best;

    for (const [index, item] of items.entries()) {
      // Explicit dish categories prevent a salad or dessert from matching burgers/pizza.
      if (item?.categories && intent.categories.some((category) => !terms(item.categories).includes(category))) continue;
      const tags = terms(item?.tags);
      const price = Number.isInteger(item?.priceCents) && item.priceCents >= 0 ? item.priceCents : null;
      if (cap !== null && price !== null && price > cap) continue;
      if (cap !== null && price === null) {
        missing = true;
        continue;
      }
      if (requiredTags.some((tag) => !tags.includes(tag))) {
        missing ||= !tags.length;
        continue;
      }

      const score = (intent.categories.length ? 3 : 0) + (intent.flavorTags.length ? 3 : 0) +
        (areaMatch ? 2 : 0) + (cap !== null && price !== null && price * 5 <= cap * 4 ? 1 : 0);
      const key = item?.id ?? item?.name ?? String(index);
      if (best && (best.score > score || (best.score === score && compare(best.key, key) <= 0 && (best.item || !item)))) continue;
      const facts = [];
      if (intent.categories.length) facts.push('Matches your cuisine choice.');
      if (intent.flavorTags.length) facts.push('The menu supports your craving.');
      if (intent.requiredDietTags.length) facts.push('The dish has the requested dietary tags.');
      if (areaMatch) facts.push('In your selected area.');
      if (cap !== null) facts.push('The listed price fits your budget.');
      if (!facts.length) facts.push(item ? 'A dish from a source-checked menu.' : 'A lead from the Berkeley restaurant catalog.');

      best = {
        id: restaurant.id, name: restaurant.name, address: restaurant.address,
        categories: restaurant.categories, neighborhood: restaurant.neighborhood,
        notes: restaurant.notes,
        publishedHours: restaurant.publishedHours,
        sourceDate: restaurant.sourceDate, sourceUrl: item?.sourceUrl ?? restaurant.sourceUrl,
        verifiedOn: item ? (item.verifiedOn ?? restaurant.verifiedOn) : undefined,
        item: item ? { id: item.id, name: item.name, priceCents: price ?? undefined, tags: item.tags, categories: item.categories } : null,
        reason: facts.join(' '), score, key,
      };
    }
    if (best) candidates.push(best);
  }

  candidates.sort((a, b) => b.score - a.score || Number(Boolean(b.item)) - Number(Boolean(a.item)) ||
    compare(a.id, b.id) || compare(a.key, b.key));
  if (intent.mode === 'surprise' && candidates.length) {
    const index = Math.floor(random() * Math.min(5, candidates.length));
    candidates.unshift(...candidates.splice(index, 1));
  }
  const recommendations = candidates.slice(0, 3).map(({ score, key, ...card }) => card);
  const first = recommendations[0];
  if (first) return { recommendations, reply: first.reason, dataStatus: first.item ? 'verified-match' : 'listing-lead' };
  return {
    recommendations, dataStatus: missing ? 'missing-data' : 'no-match',
    reply: excluded.size ? 'No more picks fit these filters. Undo or start a new decision.'
      : missing ? 'The catalog lacks enough verified details for these filters. Try changing one filter.'
      : 'No catalog picks fit these filters. Try changing one filter.',
  };
}

export function rankRestaurants(catalog, intent, random = Math.random) {
  intent = validateIntent(intent);
  if (!intent) throw new TypeError('Invalid restaurant filters');
  const result = rank(catalog, intent, random);
  if (result.recommendations.length || intent.excludedRestaurantIds.length) return result;
  const changes = [
    ...(intent.areaRequired ? [{ label: 'Any area', intent: { ...intent, area: null, areaRequired: false } }] : []),
    ...(intent.maxPriceCents !== null ? [{ label: 'Any budget', intent: { ...intent, maxPriceCents: null } }] : []),
    ...(intent.categories.length || intent.flavorTags.length
      ? [{ label: 'Anything to eat', intent: { ...intent, categories: [], flavorTags: [] } }] : []),
  ];
  const suggestions = changes.filter((change) => rank(catalog, change.intent, () => 0).recommendations.length);
  return {
    ...result, suggestions,
    reply: result.reply + (suggestions.length ? ` Available with one change: ${suggestions.map(({ label }) => label).join(', ')}.` : ''),
  };
}

export function parseQuickQuestion(question) {
  const match = /^(?:(?:find|recommend|suggest|show) me )?(?:(?:some|a) )?(?:(spicy|savory|sweet|light) )?(?:(vegetarian|vegan) )?(thai|chinese|korean|mexican|pizza|burgers|froyo|frozen yogurt|sushi|dishes|food|options|something)?(?: (under|at most) \$(\d{1,4})(?:\.(\d{2}))?)?(?: in (southside|northside|downtown))?[.!?]?$/i.exec(question.trim());
  if (!match) return null;
  const [, flavor, diet, food, limit, dollars, cents, area] = match;
  const category = food && !['dishes', 'food', 'options', 'something'].includes(food.toLowerCase()) ? food : null;
  if (!flavor && !diet && !category && !limit && !area) return null;
  return validateIntent({
    maxPriceCents: limit ? Number(dollars) * 100 + Number(cents ?? 0) - Number(limit.toLowerCase() === 'under') : null,
    categories: category ? [category] : [],
    flavorTags: flavor ? [flavor] : [],
    requiredDietTags: diet ? [diet] : [],
    area: area ?? null,
    areaRequired: Boolean(area),
    excludedRestaurantIds: [],
    mode: 'ranked',
  });
}
