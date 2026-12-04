import type { Recommendation } from '../src/chat';

export type Intent = {
  maxPriceCents: number | null;
  categories: string[];
  flavorTags: string[];
  requiredDietTags: string[];
  area: string | null;
  areaRequired: boolean;
  excludedRestaurantIds: string[];
  mode: 'ranked' | 'surprise';
};

type CatalogRecord = Omit<Recommendation, 'item'> & {
  menu: (NonNullable<Recommendation['item']> & { sourceUrl?: string; verifiedOn?: string })[];
};

export type PickResult = {
  recommendations: Recommendation[];
  reply: string;
  dataStatus: 'verified-match' | 'listing-lead' | 'missing-data' | 'no-match';
  suggestions?: { label: string; intent: Intent }[];
};

export function validateIntent(input: unknown): Intent | null;
export function rankRestaurants(catalog: CatalogRecord[], intent: Intent, random?: () => number): PickResult;

export function withPilotMenus(catalog: CatalogRecord[]): CatalogRecord[];

export function parseQuickQuestion(question: string): Intent | null;
