import type { Assumptions } from './assumptions';

export type LedgerEntry =
  | { ledger: 'booking'; source: 'new' | 'renewal'; cents: number }
  | { ledger: 'arr'; source: 'new' | 'expansion' | 'contraction' | 'churn'; cents: number }
  | { ledger: 'cash'; source: 'collection' | 'base' | 'commission' | 'support' | 'delivery' | 'acquisition' | 'core' | 'campaign' | 'severance' | 'hub-setup' | 'hub-upkeep' | 'event' | 'financing'; cents: number };

export function retentionMovements(ledger: LedgerEntry[]) {
  const movement = (source: string) => ledger.find((entry) => entry.ledger === 'arr' && entry.source === source)?.cents ?? 0;
  return { expansion: movement('expansion'), contraction: Math.abs(movement('contraction')), churn: Math.abs(movement('churn')) };
}

export const acquisitionCost = (newArr: number, config: Assumptions) => Math.round(newArr * config.acquisitionRate);

interface QuarterInput {
  openingArr: number;
  openingCash: number;
  newArr: number;
  dueArr: number;
  expansion: number;
  contraction: number;
  churn: number;
  campaignCost: number;
  hubSetup?: number;
  hubUpkeep?: number;
  eventCost?: number;
  financing?: number;
  collections?: number;
  pay?: { base: number; commission: number; supportAnnual: number; severance: number };
}

export function settleQuarter(input: QuarterInput, config: Assumptions) {
  const { openingArr, openingCash, newArr, dueArr, expansion, contraction, churn, campaignCost, hubSetup = 0, hubUpkeep = 0,
    eventCost = 0, financing = 0 } = input;
  const renewalArr = dueArr + expansion - contraction - churn;
  const endArr = openingArr + newArr + expansion - contraction - churn;
  const growth = openingArr === 0 ? 0 : (endArr - openingArr) / openingArr;
  const load = 1 + config.benefitLoad;
  const bookings = newArr + renewalArr;
  const collections = input.collections ?? bookings;
  const base = input.pay?.base ?? Math.round(config.annualPayrollBase / 4 * load);
  const commission = input.pay?.commission ?? Math.round(newArr * config.annualAeVariable / config.annualQuota * load);
  const severance = input.pay?.severance ?? 0;
  const support = Math.round((input.pay?.supportAnnual ?? config.annualSupportVariable * load) / 4 * Math.min(1, Math.max(0, growth / config.growthTarget)));
  const delivery = Math.round(endArr / 4 * config.deliveryRate);
  const acquisition = acquisitionCost(newArr, config);
  const outflows = base + commission + support + delivery + acquisition + config.coreCost + campaignCost + severance + hubSetup + hubUpkeep + eventCost;
  const netBurn = outflows - collections;
  const endCash = openingCash - netBurn + financing;
  const postings: LedgerEntry[] = [
    { ledger: 'booking', source: 'new', cents: newArr },
    { ledger: 'booking', source: 'renewal', cents: renewalArr },
    { ledger: 'arr', source: 'new', cents: newArr },
    { ledger: 'arr', source: 'expansion', cents: expansion },
    { ledger: 'arr', source: 'contraction', cents: -contraction },
    { ledger: 'arr', source: 'churn', cents: -churn },
    { ledger: 'cash', source: 'collection', cents: collections },
    { ledger: 'cash', source: 'base', cents: -base },
    { ledger: 'cash', source: 'commission', cents: -commission },
    { ledger: 'cash', source: 'support', cents: -support },
    { ledger: 'cash', source: 'delivery', cents: -delivery },
    { ledger: 'cash', source: 'acquisition', cents: -acquisition },
    { ledger: 'cash', source: 'core', cents: -config.coreCost },
    { ledger: 'cash', source: 'campaign', cents: -campaignCost },
    { ledger: 'cash', source: 'severance', cents: -severance },
    { ledger: 'cash', source: 'hub-setup', cents: -hubSetup },
    { ledger: 'cash', source: 'hub-upkeep', cents: -hubUpkeep },
    { ledger: 'cash', source: 'event', cents: -eventCost },
    { ledger: 'cash', source: 'financing', cents: financing },
  ];
  return {
    openingArr, openingCash, endArr, endCash, newArr, growth,
    newBookings: newArr, renewalBookings: renewalArr, bookings,
    collections, netBurn, outflows, eventCost, financing,
    nrr: openingArr === 0 ? null : (openingArr + expansion - contraction - churn) / openingArr,
    grr: openingArr === 0 ? null : (openingArr - contraction - churn) / openingArr,
    ledger: postings.filter(({ cents }) => cents !== 0),
  };
}
