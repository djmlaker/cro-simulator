import { regions } from './company';

export type Region = keyof typeof regions;
export const regionIds = Object.keys(regions) as Region[];
export const regional = {
  NA: { tam: 22_000_000_000, competition: 0.45, drag: 0, pay: 1, benefits: 0.22, setup: 0, upkeep: 0, delay: 0, unlock: 0 },
  EMEA: { tam: 14_500_000_000, competition: 0.55, drag: 0.06, pay: 0.95, benefits: 0.29, setup: 85_000_000, upkeep: 18_000_000, delay: 1, unlock: 1 },
  APAC: { tam: 10_500_000_000, competition: 0.50, drag: 0.09, pay: 0.85, benefits: 0.25, setup: 65_000_000, upkeep: 14_000_000, delay: 2, unlock: 2 },
};

export interface Hub { region: Region; opensQuarter: number }
export const openingHubs = (): Hub[] => [{ region: 'NA', opensQuarter: 0 }];
export const isRegion = (value: unknown): value is Region => typeof value === 'string' && Object.hasOwn(regional, value);

export function prepareHubs(hubs: Hub[], openings: Region[], quarter: number):
  { hubs: Hub[]; operational: Set<Region>; hubSetup: number; hubUpkeep: number } | { error: string } {
  const next = [...hubs];
  let hubSetup = 0;
  for (const region of openings) {
    if (!isRegion(region)) return { error: 'Unknown hub region.' } as const;
    if (next.some((hub) => hub.region === region)) return { error: 'Only one hub per region is allowed.' } as const;
    const { unlock, delay, setup } = regional[region];
    if (quarter <= unlock) return { error: `${regions[region]} unlocks after Q${unlock}.` } as const;
    next.push({ region, opensQuarter: quarter + delay });
    hubSetup += setup;
  }
  const operational = new Set(next.filter(({ opensQuarter }) => opensQuarter <= quarter).map(({ region }) => region));
  const hubUpkeep = [...operational].reduce((sum, region) => sum + regional[region].upkeep, 0);
  return { hubs: next, operational, hubSetup, hubUpkeep };
}
