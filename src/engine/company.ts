import { assumptions, demoSeed } from './assumptions';
import type { Assumptions } from './assumptions';

export const categories = {
  'agent-platform': { label: 'Agent platform', pipeline: 1.08, win: 0, adoption: 0 },
  'vertical-copilot': { label: 'Vertical copilot', pipeline: 1, win: 0, adoption: 0.025 },
  'ai-governance': { label: 'AI governance', pipeline: 1, win: 0.02, adoption: 0 },
};
export const pricingModels = {
  seat: { label: 'Seat subscription', factor: 1, lag: 0 },
  'usage-commit': { label: 'Committed usage', factor: 1.15, lag: 1 },
  platform: { label: 'Platform subscription', factor: 1.10, lag: 0 },
};
export const regions = { NA: 'North America', EMEA: 'EMEA', APAC: 'APAC' };
export const verticals = { 'financial-services': 'Financial services', healthcare: 'Healthcare', technology: 'Technology' };
export const segments = {
  midmarket: { label: 'Mid-market', dealArr: 10_000_000, cycle: 1, win: 0.36, volume: 10 },
  enterprise: { label: 'Enterprise', dealArr: 25_000_000, cycle: 2, win: 0.30, volume: 5 },
  strategic: { label: 'Strategic', dealArr: 60_000_000, cycle: 3, win: 0.23, volume: 3 },
};

type Segment = keyof typeof segments;
type Focus = { kind: 'geographic'; region: keyof typeof regions }
  | { kind: 'vertical'; vertical: keyof typeof verticals }
  | { kind: 'segment'; segment: Segment };

export interface Company {
  name: string;
  category: keyof typeof categories;
  pricing: keyof typeof pricingModels;
  focus: Focus;
}

export const defaultCompany: Company = {
  name: 'Northstar AI', category: 'agent-platform', pricing: 'seat',
  focus: { kind: 'segment', segment: 'enterprise' },
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const keyOf = <T extends object>(catalog: T, value: unknown): value is keyof T =>
  typeof value === 'string' && Object.hasOwn(catalog, value);

export function isCompany(value: unknown): value is Company {
  if (!isRecord(value)) return false;
  const { name, category, pricing, focus } = value;
  return typeof name === 'string' && name.length > 0 && name.length <= 60 && name.trim() === name
    && keyOf(categories, category) && keyOf(pricingModels, pricing) && isRecord(focus)
    && ((focus.kind === 'segment' && keyOf(segments, focus.segment))
      || (focus.kind === 'geographic' && keyOf(regions, focus.region))
      || (focus.kind === 'vertical' && keyOf(verticals, focus.vertical)));
}

export interface SetupDraft {
  name: string; category: string; pricing: string; focusKind: string; focusValue: string; seed: string;
}

export const defaultDraft: SetupDraft = {
  name: '', category: defaultCompany.category, pricing: defaultCompany.pricing,
  focusKind: defaultCompany.focus.kind, focusValue: 'enterprise', seed: String(demoSeed),
};

export function validateSetup(draft: SetupDraft): { company: Company; seed: number } | { error: string } {
  const { category, pricing, focusKind, focusValue } = draft;
  const name = draft.name.trim();
  if (!name || name.length > 60) return { error: 'Enter a company name between 1 and 60 characters.' };
  const seed = draft.seed.trim();
  if (!/^\d{1,10}$/.test(seed) || Number(seed) > 0xffffffff) {
    return { error: 'Enter a whole-number seed from 0 to 4294967295.' };
  }
  const company = {
    name, category, pricing,
    focus: { kind: focusKind, region: focusValue, vertical: focusValue, segment: focusValue },
  };
  if (!isCompany(company)) return { error: 'Choose a valid category, pricing model, and sales focus.' };
  const { focus } = company;
  return {
    company: {
      name, category: company.category, pricing: company.pricing,
      focus: focus.kind === 'geographic' ? { kind: focus.kind, region: focus.region }
        : focus.kind === 'vertical' ? { kind: focus.kind, vertical: focus.vertical }
        : { kind: focus.kind, segment: focus.segment },
    },
    seed: Number(seed),
  };
}

export function salesAssumptions(company: Company, config: Assumptions = assumptions, territory?: Segment, region: keyof typeof regions = 'NA') {
  const { focus } = company;
  const segment = territory ?? (focus.kind === 'segment' ? focus.segment : 'enterprise');
  const profile = segment === 'enterprise'
    ? { dealArr: config.dealArr, cycle: config.cycle, win: config.baseWin, volume: config.qualifiedPerRep }
    : segments[segment];
  const match = config.focusPipelineMultiplier;
  const other = 0.90;
  return {
    segment, ...profile,
    category: company.category === 'agent-platform'
      ? { ...categories[company.category], pipeline: config.categoryPipelineMultiplier }
      : categories[company.category],
    pricing: pricingModels[company.pricing],
    focusMultiplier: focus.kind === 'vertical' ? (match + 2 * other) / 3
      : (focus.kind === 'geographic' && focus.region !== region) || (focus.kind === 'segment' && focus.segment !== segment) ? other : match,
    openingWin: config.baseWin,
  };
}

export function focusLabel(focus: Focus) {
  if (focus.kind === 'segment') return segments[focus.segment].label;
  if (focus.kind === 'geographic') return regions[focus.region];
  return verticals[focus.vertical];
}
