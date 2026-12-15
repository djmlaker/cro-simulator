import type { Assumptions } from './assumptions';

export interface Customer {
  id: string;
  arr: number;
  adoption: number;
  dueQuarter: number | null;
}

export interface Invoice {
  accountId: string | null;
  signedQuarter: number;
  dueQuarter: number;
  cents: number;
}

export type RenewalOutcome = 'churned' | 'contracted' | 'expanded' | 'flat';
export interface Renewal {
  accountId: string;
  outcome: RenewalOutcome;
  beforeArr: number;
  afterArr: number;
}

const industries = ['Aster', 'Briar', 'Cobalt', 'Driftwood', 'Ember', 'Fable', 'Granite', 'Harbor'];
const names = ['Systems', 'Works', 'Labs', 'Industries', 'Partners', 'Networks', 'Group'];

export function customerName(id: string) {
  const [kind, quarter, number] = id.split('-');
  const index = kind === 'deal' ? Number(quarter) + 20 : (Number(quarter) - 1) * 5 + Number(number) - 1;
  return `${industries[index % industries.length]} ${names[Math.floor(index / industries.length) % names.length]} · ${id}`;
}

export function accountsFromCohorts(cohorts: { dueQuarter: number; arr: number }[], config: Assumptions, kind: 'opening' | 'migrated') {
  return cohorts.flatMap(({ dueQuarter, arr }) => {
    const size = kind === 'opening' ? Math.min(5, arr) : Math.max(1, Math.round(arr / config.dealArr));
    return Array.from({ length: size }, (_, index): Customer => ({
      id: `${kind}-${dueQuarter}-${index + 1}`,
      arr: Math.floor(arr / size) + Number(index < arr % size), adoption: 0.70, dueQuarter,
    }));
  });
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const support = (openingArr: number, config: Assumptions) => Math.min(1, config.openingArr / openingArr);
const adoptionAfter = (account: Customer, coverage: number, category: number, noise: number) =>
  clamp(account.adoption + 0.04 * (coverage - 0.75) + category + noise, 0, 1);

function chances(adoption: number, churnShift = 0) {
  return {
    churn: clamp(0.06 + 0.25 * (0.70 - adoption) + churnShift, 0.01, 0.25),
    contraction: clamp(0.09 + 0.20 * (0.70 - adoption), 0.03, 0.22),
    expansion: clamp(0.20 + 0.30 * (adoption - 0.70), 0.05, 0.40),
  };
}

function termValues(arr: number) {
  return { contracted: Math.round(arr * 0.9), expanded: Math.round(arr * 1.2), churned: 0, flat: arr };
}

const emptyMovements = () => ({ dueArr: 0, expansion: 0, contraction: 0, churn: 0 });

export function forecastRenewals(accounts: Customer[], quarter: number, openingArr: number, category: number, churnShift: number, config: Assumptions) {
  const coverage = support(openingArr, config);
  const totals = emptyMovements();
  for (const account of accounts) {
    if (account.dueQuarter !== quarter) continue;
    const { arr } = account;
    const values = termValues(arr);
    const rates = chances(adoptionAfter(account, coverage, category, 0), churnShift);
    totals.dueArr += arr;
    totals.expansion += (values.expanded - arr) * rates.expansion;
    totals.contraction += (arr - values.contracted) * rates.contraction;
    totals.churn += arr * rates.churn;
  }
  return { dueArr: totals.dueArr, expansion: Math.round(totals.expansion),
    contraction: Math.round(totals.contraction), churn: Math.round(totals.churn) };
}

export function resolveRenewals(accounts: Customer[], quarter: number, openingArr: number, category: number, draw: () => number, config: Assumptions) {
  const coverage = support(openingArr, config);
  const totals = emptyMovements();
  const renewals: Renewal[] = [];
  const customers = accounts.map((account) => {
    if (account.dueQuarter === null) return account;
    const adoption = adoptionAfter(account, coverage, category, (draw() * 2 - 1) * 0.03);
    if (account.dueQuarter !== quarter) return { ...account, adoption };
    const rates = chances(adoption);
    const roll = draw();
    const outcome = roll < rates.churn ? 'churned' : roll < rates.churn + rates.contraction ? 'contracted'
      : roll < rates.churn + rates.contraction + rates.expansion ? 'expanded' : 'flat';
    const arr = termValues(account.arr)[outcome];
    renewals.push({ accountId: account.id, outcome, beforeArr: account.arr, afterArr: arr });
    totals.dueArr += account.arr;
    if (outcome === 'expanded') totals.expansion += arr - account.arr;
    if (outcome === 'contracted') totals.contraction += account.arr - arr;
    if (outcome === 'churned') totals.churn += account.arr;
    return { ...account, adoption, arr, dueQuarter: arr > 0 ? quarter + config.termQuarters : null };
  });
  return { customers, renewals, ...totals };
}
