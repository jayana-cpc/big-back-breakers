import type { Recommendation } from './chat';

type Listing = Omit<Recommendation, 'item'>;

function normalize(text: string) {
  return text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '')
    .replace(/\bfro[ -]?yo\b/g, 'frozen yogurt')
    .replace(/\b(?:pizzerias?|pizza slices?|slices? of pizza)\b/g, 'pizza')
    .replace(/\b(?:coffee shops?|cafes?)\b/g, 'coffee')
    .replace(/\b(?:tacos?|taquerias?)\b/g, 'tacos')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

export const catalogPrompts = [
  'Where can I get froyo?',
  'Find pizza in Berkeley',
  'Where can I get sushi?',
];

export function isSpicyBudgetSearch(question: string) {
  return /\bspicy\b/i.test(question) && /\$\s*\d|\b(cheap|budget|affordable)\b/i.test(question) &&
    !/\b(no|not|without|avoid|allerg\w*|vegan|gluten|vegetarian|halal|kosher|open|hours)\b/i.test(question);
}

export function spicyBudgetLeads(question: string, catalog: Listing[]) {
  if (!isSpicyBudgetSearch(question)) return null;
  const leads = [
    ['berkeley-0dc563c8b7', 'Thai restaurant'],
    ['berkeley-293a571cec', 'Taco restaurant'],
  ];
  const recommendations = leads.flatMap(([id, category]) => {
    const listing = catalog.find((entry) => entry.id === id);
    return listing ? [{ ...listing, categories: [category], item: null }] : [];
  });
  return {
    reply: 'I don’t have menu prices or spice levels for these places. Here are two Berkeley leads to check. Use “Find on Maps” to look up their current menus before going.',
    recommendations,
  };
}

export function searchCatalog(question: string, catalog: Listing[], aiUnavailable = true) {
  const query = normalize(question);
  const prefix = aiUnavailable ? 'AI chat is temporarily unavailable. ' : '';
  if (/\$|\b(open|closed|hours|now|under|budget|cheap|cheaper|affordable|dollars|cents|prices?|cost|allerg\w*|gluten|vegan|vegetarian|halal|kosher|group|reservations?|accessible|distance|walk|spicy|without|except|avoid)\b/i.test(question)) {
    return { reply: prefix + 'Catalog search can match food categories, but it can’t verify that requirement. Try a cuisine or food name like sushi, pizza, or froyo.', recommendations: [] };
  }

  const matches = catalog.flatMap((listing) => {
    const terms = (listing.categories ?? []).map(normalize)
      .filter((term) => term.length > 2 && !['restaurant', 'market'].includes(term));
    const name = normalize(listing.name);
    if (name.length > 3 && ` ${query} `.includes(` ${name} `)) return [{ listing, score: 100 }];
    const lengths = terms.filter((term) => ` ${query} `.includes(` ${term} `)).map((term) => term.length);
    return lengths.length ? [{ listing, score: Math.max(...lengths) }] : [];
  });
  matches.sort((a, b) => b.score - a.score || (b.listing.sourceDate ?? '').localeCompare(a.listing.sourceDate ?? ''));
  const recommendations = matches.slice(0, 3).map(({ listing }) => ({ ...listing, item: null }));
  const reply = recommendations.length
    ? 'These listings match terms in your question. Confirm the details before visiting.'
    : 'Catalog search couldn’t find a matching name or food category. Try a term like pizza, sushi, or froyo.';
  return { reply: prefix + reply, recommendations };
}
