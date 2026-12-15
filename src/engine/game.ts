import { assumptions } from './assumptions';
import type { Assumptions } from './assumptions';
import { defaultCompany, salesAssumptions } from './company';
import type { Company } from './company';
import { settleQuarter } from './finance';
import { createDraws, createRng } from './rng';
import type { RngState } from './rng';

export type Phase = 'playing' | 'won' | 'missed-target' | 'bankrupt';

interface Opportunity {
  id: number;
  rep: number;
  eligibleQuarter: number;
  estimatedArr: number;
  baseWin?: number;
}

interface Cohort {
  dueQuarter: number;
  arr: number;
}

interface PendingCollection { dueQuarter: number; cents: number }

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
  cohorts: Cohort[];
  nextId: number;
  lastResult: QuarterResult | null;
  lastPlan: QuarterPlan | null;
  history: QuarterResult[];
  pendingCollections: PendingCollection[];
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
    arr: config.openingArr, cash: config.openingCash, rng, opportunities, cohorts, nextId, lastResult: null,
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
  const quarter = plan.targetQuarter;
  return {
    openingArr: state.arr,
    openingCash: state.cash,
    dueArr: state.cohorts.filter((cohort) => cohort.dueQuarter === quarter)
      .reduce((sum, cohort) => sum + cohort.arr, 0),
    expansion: 0,
    contraction: 0,
    churn: 0,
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

function collectionsDue(state: GameState, quarter: number) {
  return state.pendingCollections.filter((entry) => entry.dueQuarter === quarter)
    .reduce((sum, entry) => sum + entry.cents, 0);
}

export function forecast(state: GameState, plan: QuarterPlan, config = assumptions) {
  if (validatePlan(state, plan)) return null;
  const inputs = quarterInputs(state, plan, config);
  const eligible = state.opportunities.filter((deal) => deal.eligibleQuarter === plan.targetQuarter);
  const sales = salesAssumptions(state.company, config);
  const due = collectionsDue(state, plan.targetQuarter);
  const estimate = (demand: number, winShift: number) => {
    const expected = eligible.reduce((sum, deal) => sum + pricedArr(deal, sales.pricing.factor) * clamp(
      winProbability(deal.baseWin ?? sales.openingWin, 1, demand, sales.category.win, config) + winShift, 0.05, 0.80,
    ), 0);
    const newArr = Math.min(Math.round(expected), Math.max(0, config.tamArr - state.arr));
    const collections = due + (sales.pricing.lag === 0 ? newArr + inputs.dueArr : 0);
    return {
      newArr,
      endCash: settleQuarter({ ...inputs, newArr, collections }, config).endCash,
      generated: config.reps * pipelineIntensity(state, plan, demand, config),
    };
  };
  return {
    campaignCost: inputs.campaignCost,
    eligibleDeals: eligible.length,
    generatedEligibleQuarter: plan.targetQuarter + sales.cycle,
    low: estimate(-config.demandHalfRange, -0.05),
    base: estimate(0, 0),
    high: estimate(config.demandHalfRange, 0.05),
  };
}

export function advanceQuarter(
  state: GameState, plan: QuarterPlan, config = assumptions,
): { state: GameState; result: QuarterResult } | { error: string } {
  const error = validatePlan(state, plan);
  if (error) return { error };
  const { targetQuarter: quarter } = plan;
  const sales = salesAssumptions(state.company, config);
  const { draw, state: rng } = createDraws(state.rng);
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
  let closedWon = 0;
  let eligibleArr = 0;
  for (const deal of eligible) {
    const amount = pricedArr(deal, sales.pricing.factor);
    eligibleArr += amount;
    const won = draw('deals') < winProbability(
      deal.baseWin ?? sales.openingWin, shocks[deal.rep], demand, sales.category.win, config,
    );
    if (won && state.arr + newArr + amount <= config.tamArr) {
      newArr += amount;
      closedWon++;
    }
  }

  const inputs = quarterInputs(state, plan, config);
  const bookings = newArr + inputs.dueArr;
  const pendingCollections = state.pendingCollections.filter((entry) => entry.dueQuarter > quarter);
  if (sales.pricing.lag > 0 && bookings > 0) {
    pendingCollections.push({ dueQuarter: quarter + sales.pricing.lag, cents: bookings });
  }
  const collections = collectionsDue(state, quarter) + (sales.pricing.lag === 0 ? bookings : 0);
  const financials = settleQuarter({ ...inputs, newArr, collections }, config);
  const cohorts = state.cohorts.filter((cohort) => cohort.dueQuarter > quarter);
  if (inputs.dueArr + newArr > 0) {
    cohorts.push({ dueQuarter: quarter + config.termQuarters, arr: inputs.dueArr + newArr });
  }
  const quota = config.annualQuota / 4 * config.reps;
  const result: QuarterResult = {
    ...financials, quarter, eligibleDeals: eligible.length, closedWon,
    pipelineCoverage: eligibleArr / quota,
    attainment: newArr / quota,
    generated, generatedEligibleQuarter, campaignCost: inputs.campaignCost,
  };
  const phase: Phase = result.endCash <= 0 ? 'bankrupt'
    : quarter === config.horizon ? (result.endArr >= config.targetArr ? 'won' : 'missed-target')
    : 'playing';
  return {
    result,
    state: {
      ...state, rng, opportunities, cohorts, nextId, phase, completedQuarter: quarter,
      arr: result.endArr, cash: result.endCash, lastResult: result, lastPlan: plan,
      history: [...state.history, result], pendingCollections,
    },
  };
}

export type Forecast = NonNullable<ReturnType<typeof forecast>>;
