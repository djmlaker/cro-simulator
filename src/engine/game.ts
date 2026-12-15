import { assumptions } from './assumptions';
import type { Assumptions } from './assumptions';
import { defaultCompany, salesAssumptions } from './company';
import type { Company } from './company';
import { accountsFromCohorts, forecastRenewals, resolveRenewals } from './customers';
import type { Customer, Invoice, Renewal } from './customers';
import { settleQuarter } from './finance';
import { organization } from './organization';
import { assignPipeline, openingRoster, personnelEffects, preparePersonnel, ramp, recruit, updatePeople } from './people';
import type { Candidate, Employee, PersonnelAction } from './people';
import { createDraws, createRng } from './rng';
import type { RngState } from './rng';

export type Phase = 'playing' | 'won' | 'missed-target' | 'bankrupt';

export interface Opportunity {
  id: number;
  rep: number;
  eligibleQuarter: number;
  estimatedArr: number;
  baseWin?: number;
  ownerName?: string;
}

export interface DealResult extends Opportunity { won: boolean; pricedArr: number }

export interface QuarterPlan {
  gameId: string;
  targetQuarter: number;
  boostPipeline: boolean;
  actions?: PersonnelAction[];
}

export interface QuarterResult extends ReturnType<typeof settleQuarter> {
  quarter: number;
  eligibleDeals: number;
  closedWon: number;
  pipelineCoverage: number | null;
  attainment: number | null;
  generated: number;
  generatedEligibleQuarter: number;
  campaignCost: number;
  personnel?: {
    headcount: number; hired: string[]; fired: string[]; departures: string[];
    csm: number; technical: number; generatedByQuarter: Record<number, number>;
  };
  leadership?: {
    croReports: number; overloadedLeaders: number; aeCoaching: number | null;
    enablement: number; reparented: number;
  };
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
  employees: Employee[];
  candidates: Candidate[];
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
  const { state: rng, draw } = createDraws(createRng(seed));
  return {
    gameId: gameId ?? `${config.version}:${rng.masterSeed}`, company, completedQuarter: 0, phase: 'playing',
    arr: config.openingArr, cash: config.openingCash, rng, opportunities,
    customers: accountsFromCohorts(cohorts, config, 'opening'), nextId, lastResult: null,
    lastPlan: null, history: [], pendingCollections: [],
    employees: openingRoster(config), candidates: recruit(1, () => draw('recruiting')),
  };
}

export function validatePlan(state: GameState, plan: QuarterPlan): string | null {
  if (state.phase !== 'playing') return 'This run has ended.';
  if (plan.gameId !== state.gameId || plan.targetQuarter !== state.completedQuarter + 1) {
    return 'This plan does not match the current run and quarter.';
  }
  if (typeof plan.boostPipeline !== 'boolean') return 'Choose whether to fund the pipeline boost.';
  if (plan.actions !== undefined && !Array.isArray(plan.actions)) return 'Invalid personnel plan.';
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

const territorySales = (state: GameState, config: Assumptions, employee: Employee) =>
  salesAssumptions(state.company, config, employee.territory === 'core' ? undefined : employee.territory ?? undefined);

function pipelineIntensity(state: GameState, plan: QuarterPlan, demand: number, config: Assumptions, employee: Employee, support: number, transfer: boolean) {
  const sales = territorySales(state, config, employee);
  return sales.volume * (1 + demand)
    * sales.category.pipeline * sales.focusMultiplier
    * clamp(1 - state.arr / config.tamArr, 0, 1)
    * (plan.boostPipeline ? config.campaignPipelineMultiplier : 1)
    * ramp(employee, plan.targetQuarter) * support * (transfer ? 0.85 : 1);
}

function winProbability(baseWin: number, repShock: number, demand: number, bonus: number, config: Assumptions,
  employee: Employee, effects: ReturnType<typeof personnelEffects>, coaching: number, shift = 0) {
  return clamp(baseWin * repShock + config.demandWinCoefficient * demand + bonus + shift
    + 0.12 * (employee.attributes.selling - 0.60) + 0.10 * (employee.morale - 0.75) + 0.10 * (coaching - 0.65)
    + 0.08 * (effects.technical - 1) + 0.05 * effects.enablement, 0.05, 0.80);
}

function payroll(employees: Employee[], fired: Employee[], credits: Map<number, number>, config: Assumptions) {
  const load = 1 + config.benefitLoad;
  const sum = (staff: Employee[], amount: (employee: Employee) => number) => staff.reduce((total, employee) => total + amount(employee), 0);
  return {
    base: Math.round(sum(employees, ({ comp }) => comp.baseAnnual) / 4 * load),
    commission: Math.round(sum(employees, ({ id, comp }) => (credits.get(id) ?? 0) * comp.variableAnnual / config.annualQuota) * load),
    supportAnnual: sum(employees, ({ role, comp }) => role === 'AE' ? 0 : comp.variableAnnual),
    severance: Math.round(sum(fired, ({ comp }) => comp.baseAnnual) / 12 * load),
  };
}

export function boardGoals(arr: number, config = assumptions) {
  return { arr: Math.ceil(arr * (100 + config.growthTarget * 100) / 100), burn: config.burnTarget, retention: 0.97 };
}

const invoiceTotal = (invoices: Invoice[]) => invoices.reduce((sum, invoice) => sum + invoice.cents, 0);

export function forecast(state: GameState, plan: QuarterPlan, config = assumptions) {
  if (validatePlan(state, plan)) return null;
  const personnel = preparePersonnel(state.employees, state.candidates, plan.actions ?? [], plan.targetQuarter);
  return 'error' in personnel ? null : project(state, plan, personnel, config);
}

function project(state: GameState, plan: QuarterPlan, personnel: Exclude<ReturnType<typeof preparePersonnel>, { error: string }>, config: Assumptions) {
  const inputs = quarterInputs(state, plan, config);
  const { employees, fired, transferred } = personnel;
  const effects = personnelEffects(employees, plan.targetQuarter, state.arr, config);
  const org = organization(employees, plan.targetQuarter);
  const owners = new Map(effects.aEs.map((employee) => [employee.id, employee]));
  const eligible = assignPipeline(state.opportunities, state.employees, employees).filter((deal) => deal.eligibleQuarter === plan.targetQuarter);
  const sales = salesAssumptions(state.company, config);
  const due = invoiceTotal(state.pendingCollections.filter((invoice) => invoice.dueQuarter <= plan.targetQuarter));
  const estimate = (demand: number, winShift: number, churnShift: number) => {
    const credits = new Map<number, number>();
    let expected = 0;
    let totalWinProbability = 0;
    for (const deal of eligible) {
      const owner = owners.get(deal.rep)!;
      const probability = winProbability(
        deal.baseWin ?? sales.openingWin, 1, demand, sales.category.win, config, owner, effects, org.coachingFor(owner).coaching, winShift,
      );
      totalWinProbability += probability;
      const value = pricedArr(deal, sales.pricing.factor) * probability;
      expected += value;
      credits.set(deal.rep, (credits.get(deal.rep) ?? 0) + value);
    }
    const newArr = Math.min(Math.round(expected), Math.max(0, config.tamArr - state.arr));
    if (expected > 0) for (const [id, value] of credits) credits.set(id, value * newArr / expected);
    const retention = forecastRenewals(state.customers, plan.targetQuarter, effects, sales.category.adoption, churnShift);
    const { dueArr, expansion, contraction, churn } = retention;
    const collections = due + (sales.pricing.lag === 0 ? newArr + dueArr + expansion - contraction - churn : 0);
    const pay = payroll(employees, fired, credits, config);
    const { endArr, endCash, nrr, netBurn } = settleQuarter({ ...inputs, ...retention, newArr, collections, pay }, config);
    return {
      newArr, endArr, endCash, nrr, netBurn, winProbability: eligible.length ? totalWinProbability / eligible.length : null,
      generated: effects.aEs.reduce((sum, employee) => sum + pipelineIntensity(state, plan, demand, config, employee, effects.pipeline, transferred.has(employee.id)), 0),
    };
  };
  const cycles = effects.aEs.map((employee) => territorySales(state, config, employee).cycle);
  return {
    campaignCost: inputs.campaignCost,
    eligibleDeals: eligible.length,
    generatedEligibleQuarter: plan.targetQuarter + (cycles.length ? Math.max(...cycles) : sales.cycle),
    basePayroll: payroll(employees, fired, new Map(), config).base,
    severance: payroll(employees, fired, new Map(), config).severance,
    headcount: employees.length,
    croReports: org.leaders.get('player')!.children.length,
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
  const personnel = preparePersonnel(state.employees, state.candidates, plan.actions ?? [], quarter);
  if ('error' in personnel) return { error: personnel.error };
  const { employees, fired, transferred } = personnel;
  const effects = personnelEffects(employees, quarter, state.arr, config);
  const org = organization(employees, quarter);
  const owners = new Map(effects.aEs.map((employee) => [employee.id, employee]));
  const sales = salesAssumptions(state.company, config);
  const planForecast = project(state, plan, personnel, config);
  const inputs = quarterInputs(state, plan, config);
  const baselineGenerated = plan.boostPipeline ? project(state, { ...plan, boostPipeline: false }, personnel, config).base.generated : planForecast.base.generated;
  const goals = boardGoals(state.arr, config);
  const { draw, state: rng } = draws;
  const demand = (draw('market') * 2 - 1) * config.demandHalfRange;
  const shocks = new Map(effects.aEs.map((employee) => [employee.id, 1 + (draw('market') * 2 - 1) * employee.attributes.variability]));
  const assigned = assignPipeline(state.opportunities, state.employees, employees);
  const eligible = assigned.filter((deal) => deal.eligibleQuarter === quarter)
    .sort((a, b) => a.id - b.id);
  const opportunities = assigned.filter((deal) => deal.eligibleQuarter > quarter);
  const generatedEligibleQuarter = planForecast.generatedEligibleQuarter;
  const generatedByQuarter: Record<number, number> = {};
  let nextId = state.nextId;
  let generated = 0;
  for (const employee of effects.aEs) {
    const rep = employee.id;
    const target = territorySales(state, config, employee);
    const eligibleQuarter = quarter + target.cycle;
    const intensity = pipelineIntensity(state, plan, demand, config, employee, effects.pipeline, transferred.has(rep));
    const floor = Math.floor(intensity);
    const count = floor + Number(draw('pipeline') < intensity - floor);
    for (let index = 0; index < count; index++) {
      const sizeFactor = 1 + (draw('pipeline') + draw('pipeline') - 1) * config.dealSizeHalfRange;
      opportunities.push({
        id: nextId++, rep, eligibleQuarter,
        estimatedArr: Math.round(target.dealArr * sizeFactor),
        ...(target.segment !== 'enterprise' && { baseWin: target.win }),
      });
      generated++;
    }
    if (count) generatedByQuarter[eligibleQuarter] = (generatedByQuarter[eligibleQuarter] ?? 0) + count;
  }

  let newArr = 0;
  const newCustomers: Customer[] = [];
  const deals: DealResult[] = [];
  const credits = new Map<number, number>();
  let eligibleArr = 0;
  for (const deal of eligible) {
    const amount = pricedArr(deal, sales.pricing.factor);
    eligibleArr += amount;
    const owner = owners.get(deal.rep)!;
    const converted = draw('deals') < winProbability(
      deal.baseWin ?? sales.openingWin, shocks.get(deal.rep)!, demand, sales.category.win, config, owner, effects, org.coachingFor(owner).coaching,
    );
    const won = converted && state.arr + newArr + amount <= config.tamArr;
    deals.push({ ...deal, ownerName: owner.name, won, pricedArr: amount });
    if (won) {
      newArr += amount;
      credits.set(deal.rep, (credits.get(deal.rep) ?? 0) + amount);
      newCustomers.push({ id: `deal-${deal.id}`, arr: amount, adoption: 0.65, dueQuarter: quarter + config.termQuarters });
    }
  }

  const { customers, renewals, ...retention } = resolveRenewals(
    state.customers, quarter, effects, sales.category.adoption, () => draw('retention'), config,
  );
  const issued = [
    ...newCustomers.map(({ id, arr }) => ({ accountId: id, cents: arr })),
    ...renewals.filter(({ afterArr }) => afterArr > 0).map(({ accountId, afterArr }) => ({ accountId, cents: afterArr })),
  ].map((invoice) => ({ ...invoice, signedQuarter: quarter, dueQuarter: quarter + sales.pricing.lag }));
  const openInvoices = [...state.pendingCollections, ...issued];
  const paid = openInvoices.filter((invoice) => invoice.dueQuarter <= quarter);
  const pendingCollections = openInvoices.filter((invoice) => invoice.dueQuarter > quarter);
  const financials = settleQuarter({ ...inputs, ...retention, newArr, collections: invoiceTotal(paid), pay: payroll(employees, fired, credits, config) }, config);
  const confidence = clamp((state.lastResult?.review?.confidence ?? 65)
    + (financials.endArr >= goals.arr ? 4 : -6) + (financials.netBurn <= goals.burn ? 4 : -6)
    + (financials.nrr === null ? 0 : financials.nrr >= 1 ? 3 : financials.nrr < goals.retention ? -3 : 0), 0, 100);
  const quota = effects.quota;
  const attainment = quota ? newArr / quota : null;
  const individual = new Map(effects.aEs.map((employee) => [
    employee.id, (credits.get(employee.id) ?? 0) / (config.annualQuota / 4 * ramp(employee, quarter)),
  ]));
  const { remaining, departures, reparented } = updatePeople(employees, quarter, attainment, individual, () => draw('people'));
  const result: QuarterResult = {
    ...financials, quarter, eligibleDeals: eligible.length, closedWon: newCustomers.length,
    pipelineCoverage: quota ? eligibleArr / quota : null,
    attainment,
    generated, generatedEligibleQuarter, campaignCost: inputs.campaignCost,
    review: { planForecast, baselineGenerated, goals, confidence, deals, renewals, issued, paid },
    personnel: {
      headcount: remaining.length, hired: employees.filter(({ hiredQuarter }) => hiredQuarter === quarter).map(({ name }) => name),
      fired: fired.map(({ name }) => name), departures: departures.map(({ name }) => name),
      csm: effects.csm, technical: effects.technical, generatedByQuarter,
    },
    leadership: {
      croReports: org.leaders.get('player')!.children.length,
      overloadedLeaders: [...org.leaders.values()].filter(({ overload }) => overload > 0).length,
      aeCoaching: effects.aEs.length ? effects.aEs.reduce((sum, employee) => sum + org.coachingFor(employee).coaching, 0) / effects.aEs.length : null,
      enablement: effects.enablement, reparented: personnel.reparented + reparented,
    },
  };
  const phase: Phase = result.endCash <= 0 ? 'bankrupt'
    : quarter === config.horizon ? (result.endArr >= config.targetArr ? 'won' : 'missed-target')
    : 'playing';
  return {
    result,
    state: {
      ...state, rng, opportunities: assignPipeline(opportunities, employees, remaining), customers: [...customers, ...newCustomers],
      employees: remaining, candidates: phase === 'playing' ? recruit(quarter + 1, () => draw('recruiting')) : [], nextId, phase, completedQuarter: quarter,
      arr: result.endArr, cash: result.endCash, lastResult: result, lastPlan: plan,
      history: [...state.history, result], pendingCollections,
    },
  };
}

export type Forecast = NonNullable<ReturnType<typeof forecast>>;
