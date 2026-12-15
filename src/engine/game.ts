import { assumptions } from './assumptions';
import type { Assumptions } from './assumptions';
import { defaultCompany, salesAssumptions } from './company';
import type { Company } from './company';
import { accountsFromCohorts, forecastRenewals, resolveRenewals } from './customers';
import type { Customer, Invoice, Renewal } from './customers';
import { settleQuarter } from './finance';
import { createDraws, createRng } from './rng';
import type { RngState } from './rng';

export type Phase = 'playing' | 'won' | 'missed-target' | 'bankrupt';

export interface Opportunity {
  id: number;
  rep: number;
  eligibleQuarter: number;
  estimatedArr: number;
  baseWin?: number;
}

export interface DealResult extends Opportunity { won: boolean; pricedArr: number }

export interface QuarterPlan {
  gameId: string;
  targetQuarter: number;
  boostPipeline: boolean;
}

export interface QuarterResult extends ReturnType<typeof settleQuarter> {
  quarter: number;
  eligibleDeals: number;
  closedWon: number;
  pipelineCoverage: number;
  attainment: number;
  generated: number;
  generatedEligibleQuarter: number;
  campaignCost: number;
  review?: {
    planForecast: Forecast;
    baselineGenerated: number;
    goals: { arr: number; burn: number; retention: number };
    confidence: number;
    renewals: Renewal[];
    deals: DealResult[];
    issued: Invoice[];
    paid: Invoice[];
  };
}

export interface GameState {
  gameId: string;
  company: Company;
  phase: Phase;
  completedQuarter: number;
  arr: number;
  cash: number;
  rng: RngState;
  opportunities: Opportunity[];
  customers: Customer[];
  nextId: number;
  lastResult: QuarterResult | null;
  lastPlan: QuarterPlan | null;
  history: QuarterResult[];
  pendingCollections: Invoice[];
}

export function createGame(seed: number, config = assumptions, company = defaultCompany, gameId?: string): GameState {
  let nextId = 1;
  const opportunities = config.openingPipelinePerRep.flatMap((perRep, index) =>
    Array.from({ length: config.reps }, (_, rep) =>
      Array.from({ length: perRep }, () => ({
        id: nextId++, rep, eligibleQuarter: index + 1, estimatedArr: config.dealArr,
      })),
    ).flat(),
  );
  const cohorts = Array.from({ length: config.termQuarters }, (_, index) => ({
    dueQuarter: index + 1, arr: Math.floor(config.openingArr / config.termQuarters)
      + (index < config.openingArr % config.termQuarters ? 1 : 0),
  }));
  const rng = createRng(seed);
  return {
    gameId: gameId ?? `${config.version}:${rng.masterSeed}`, company, completedQuarter: 0, phase: 'playing',
    arr: config.openingArr, cash: config.openingCash, rng, opportunities,
    customers: accountsFromCohorts(cohorts, config, 'opening'), nextId, lastResult: null,
    lastPlan: null, history: [], pendingCollections: [],
  };
}

export function validatePlan(state: GameState, plan: QuarterPlan): string | null {
  if (state.phase !== 'playing') return 'This run has ended.';
  if (plan.gameId !== state.gameId || plan.targetQuarter !== state.completedQuarter + 1) {
    return 'This plan does not match the current run and quarter.';
  }
  if (typeof plan.boostPipeline !== 'boolean') return 'Choose whether to fund the pipeline boost.';
  return null;
}

const pricedArr = (deal: Opportunity, factor: number) => Math.round(deal.estimatedArr * factor);
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function quarterInputs(state: GameState, plan: QuarterPlan, config: Assumptions) {
  return {
    openingArr: state.arr,
    openingCash: state.cash,
    campaignCost: plan.boostPipeline ? config.campaignCost : 0,
  };
}

function pipelineIntensity(state: GameState, plan: QuarterPlan, demand: number, config: Assumptions) {
  const sales = salesAssumptions(state.company, config);
  return sales.volume * (1 + demand)
    * sales.category.pipeline * sales.focusMultiplier
    * clamp(1 - state.arr / config.tamArr, 0, 1)
    * (plan.boostPipeline ? config.campaignPipelineMultiplier : 1);
}

function winProbability(baseWin: number, repShock: number, demand: number, bonus: number, config: Assumptions) {
  return clamp(baseWin * repShock + config.demandWinCoefficient * demand + bonus, 0.05, 0.80);
}

export function boardGoals(arr: number, config = assumptions) {
  return { arr: Math.ceil(arr * (100 + config.growthTarget * 100) / 100), burn: config.burnTarget, retention: 0.97 };
}

const invoiceTotal = (invoices: Invoice[]) => invoices.reduce((sum, invoice) => sum + invoice.cents, 0);

export function forecast(state: GameState, plan: QuarterPlan, config = assumptions) {
  if (validatePlan(state, plan)) return null;
  const inputs = quarterInputs(state, plan, config);
  const eligible = state.opportunities.filter((deal) => deal.eligibleQuarter === plan.targetQuarter);
  const sales = salesAssumptions(state.company, config);
  const due = invoiceTotal(state.pendingCollections.filter((invoice) => invoice.dueQuarter <= plan.targetQuarter));
  const estimate = (demand: number, winShift: number, churnShift: number) => {
    const expected = eligible.reduce((sum, deal) => sum + pricedArr(deal, sales.pricing.factor) * clamp(
      winProbability(deal.baseWin ?? sales.openingWin, 1, demand, sales.category.win, config) + winShift, 0.05, 0.80,
    ), 0);
    const newArr = Math.min(Math.round(expected), Math.max(0, config.tamArr - state.arr));
    const retention = forecastRenewals(state.customers, plan.targetQuarter, state.arr, sales.category.adoption, churnShift, config);
    const { dueArr, expansion, contraction, churn } = retention;
    const collections = due + (sales.pricing.lag === 0 ? newArr + dueArr + expansion - contraction - churn : 0);
    const { endArr, endCash, nrr, netBurn } = settleQuarter({ ...inputs, ...retention, newArr, collections }, config);
    return {
      newArr, endArr, endCash, nrr, netBurn,
      generated: config.reps * pipelineIntensity(state, plan, demand, config),
    };
  };
  return {
    campaignCost: inputs.campaignCost,
    eligibleDeals: eligible.length,
    generatedEligibleQuarter: plan.targetQuarter + sales.cycle,
    low: estimate(-config.demandHalfRange, -0.05, 0.03),
    base: estimate(0, 0, 0),
    high: estimate(config.demandHalfRange, 0.05, -0.03),
  };
}

export function advanceQuarter(
  state: GameState, plan: QuarterPlan, config = assumptions, draws = createDraws(state.rng),
): { state: GameState; result: QuarterResult } | { error: string } {
  const error = validatePlan(state, plan);
  if (error) return { error };
  const { targetQuarter: quarter } = plan;
  const sales = salesAssumptions(state.company, config);
  const planForecast = forecast(state, plan, config)!;
  const inputs = quarterInputs(state, plan, config);
  const baselineGenerated = config.reps * pipelineIntensity(state, { ...plan, boostPipeline: false }, 0, config);
  const goals = boardGoals(state.arr, config);
  const { draw, state: rng } = draws;
  const demand = (draw('market') * 2 - 1) * config.demandHalfRange;
  const shocks = Array.from({ length: config.reps }, () =>
    1 + (draw('market') * 2 - 1) * config.repVariability,
  );
  const eligible = state.opportunities.filter((deal) => deal.eligibleQuarter === quarter)
    .sort((a, b) => a.id - b.id);
  const opportunities = state.opportunities.filter((deal) => deal.eligibleQuarter > quarter);
  const generatedEligibleQuarter = quarter + sales.cycle;
  const intensity = pipelineIntensity(state, plan, demand, config);
  let nextId = state.nextId;
  let generated = 0;
  for (let rep = 0; rep < config.reps; rep++) {
    const floor = Math.floor(intensity);
    const count = floor + Number(draw('pipeline') < intensity - floor);
    for (let index = 0; index < count; index++) {
      const sizeFactor = 1 + (draw('pipeline') + draw('pipeline') - 1) * config.dealSizeHalfRange;
      opportunities.push({
        id: nextId++, rep, eligibleQuarter: generatedEligibleQuarter,
        estimatedArr: Math.round(sales.dealArr * sizeFactor),
        ...(sales.segment !== 'enterprise' && { baseWin: sales.win }),
      });
      generated++;
    }
  }

  let newArr = 0;
  const newCustomers: Customer[] = [];
  const deals: DealResult[] = [];
  let eligibleArr = 0;
  for (const deal of eligible) {
    const amount = pricedArr(deal, sales.pricing.factor);
    eligibleArr += amount;
    const converted = draw('deals') < winProbability(
      deal.baseWin ?? sales.openingWin, shocks[deal.rep], demand, sales.category.win, config,
    );
    const won = converted && state.arr + newArr + amount <= config.tamArr;
    deals.push({ ...deal, won, pricedArr: amount });
    if (won) {
      newArr += amount;
      newCustomers.push({ id: `deal-${deal.id}`, arr: amount, adoption: 0.65, dueQuarter: quarter + config.termQuarters });
    }
  }

  const { customers, renewals, ...retention } = resolveRenewals(
    state.customers, quarter, state.arr, sales.category.adoption, () => draw('retention'), config,
  );
  const issued = [
    ...newCustomers.map(({ id, arr }) => ({ accountId: id, cents: arr })),
    ...renewals.filter(({ afterArr }) => afterArr > 0).map(({ accountId, afterArr }) => ({ accountId, cents: afterArr })),
  ].map((invoice) => ({ ...invoice, signedQuarter: quarter, dueQuarter: quarter + sales.pricing.lag }));
  const openInvoices = [...state.pendingCollections, ...issued];
  const paid = openInvoices.filter((invoice) => invoice.dueQuarter <= quarter);
  const pendingCollections = openInvoices.filter((invoice) => invoice.dueQuarter > quarter);
  const financials = settleQuarter({ ...inputs, ...retention, newArr, collections: invoiceTotal(paid) }, config);
  const confidence = clamp((state.lastResult?.review?.confidence ?? 65)
    + (financials.endArr >= goals.arr ? 4 : -6) + (financials.netBurn <= goals.burn ? 4 : -6)
    + (financials.nrr === null ? 0 : financials.nrr >= 1 ? 3 : financials.nrr < goals.retention ? -3 : 0), 0, 100);
  const quota = config.annualQuota / 4 * config.reps;
  const result: QuarterResult = {
    ...financials, quarter, eligibleDeals: eligible.length, closedWon: newCustomers.length,
    pipelineCoverage: eligibleArr / quota,
    attainment: newArr / quota,
    generated, generatedEligibleQuarter, campaignCost: inputs.campaignCost,
    review: { planForecast, baselineGenerated, goals, confidence, deals, renewals, issued, paid },
  };
  const phase: Phase = result.endCash <= 0 ? 'bankrupt'
    : quarter === config.horizon ? (result.endArr >= config.targetArr ? 'won' : 'missed-target')
    : 'playing';
  return {
    result,
    state: {
      ...state, rng, opportunities, customers: [...customers, ...newCustomers], nextId, phase, completedQuarter: quarter,
      arr: result.endArr, cash: result.endCash, lastResult: result, lastPlan: plan,
      history: [...state.history, result], pendingCollections,
    },
  };
}

export type Forecast = NonNullable<ReturnType<typeof forecast>>;
