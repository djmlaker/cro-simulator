import { assumptions } from './assumptions';
import type { Assumptions } from './assumptions';
import { defaultCompany, salesAssumptions, segments } from './company';
import type { Company } from './company';
import { accountsFromCohorts, assignCustomerSuccess, customerName, forecastRenewals, resolveRenewals } from './customers';
import type { Customer, Invoice, Renewal } from './customers';
import { acquisitionCost, settleQuarter } from './finance';
import { confidenceOf, resolveEvent, selectEvent } from './events';
import type { EventChoice, EventOutcome, Initiative, StrategicEvent } from './events';
import { organization, repairReporting } from './organization';
import { assignPipeline, coverageRegion, openingRoster, personnelEffects, preparePersonnel, ramp, recruit, territoryRegion, updatePeople, workRegion } from './people';
import type { Candidate, Employee, PersonnelAction } from './people';
import { createDraws, createRng } from './rng';
import type { RngState } from './rng';
import { openingHubs, prepareHubs, regional, regionIds } from './regions';
import type { Hub, Region } from './regions';

export type Phase = 'playing' | 'won' | 'missed-target' | 'bankrupt';

export interface Opportunity {
  id: number;
  rep: number;
  eligibleQuarter: number;
  estimatedArr: number;
  baseWin?: number;
  ownerName?: string;
  region?: Region;
}

export interface DealResult extends Opportunity { won: boolean; pricedArr: number }

export interface QuarterPlan {
  gameId: string;
  targetQuarter: number;
  boostPipeline?: boolean;
  actions?: PersonnelAction[];
  openHubs?: Region[];
  eventChoice?: EventChoice;
}

export interface RegionalResult {
  region: Region; active: boolean; arr: number; newArr: number; eligible: number;
  generated: number; setup: number; upkeep: number; quota: number; technical: number; csm: number;
}

export interface QuarterResult extends Omit<ReturnType<typeof settleQuarter>, 'eventCost' | 'financing'> {
  quarter: number;
  eligibleDeals: number;
  closedWon: number;
  pipelineCoverage: number | null;
  attainment: number | null;
  generated: number;
  generatedEligibleQuarter: number;
  campaignCost: number;
  eventCost?: number;
  financing?: number;
  event?: EventOutcome;
  regions?: RegionalResult[];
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
  hubs: Hub[];
  pendingEvent: StrategicEvent | null;
  initiatives: Initiative[];
}

export function createGame(seed: number, config: Assumptions = assumptions, company = defaultCompany, gameId?: string): GameState {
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
  const state: GameState = {
    gameId: gameId ?? `${config.version}:${rng.masterSeed}`, company, completedQuarter: 0, phase: 'playing',
    arr: config.openingArr, cash: config.openingCash, rng, opportunities,
    customers: accountsFromCohorts(cohorts, config, 'opening'), nextId, lastResult: null,
    lastPlan: null, history: [], pendingCollections: [],
    employees: openingRoster(config), candidates: recruit(1, () => draw('recruiting')), hubs: openingHubs(),
    pendingEvent: null, initiatives: [],
  };
  if (config.strategicEvents !== false) state.pendingEvent = selectEvent(state, () => draw('events'), config.horizon);
  return state;
}

export function validatePlan(state: GameState, plan: QuarterPlan, config: Assumptions = assumptions): string | null {
  if (state.phase !== 'playing') return 'This run has ended.';
  if (plan.gameId !== state.gameId || plan.targetQuarter !== state.completedQuarter + 1) {
    return 'This plan does not match the current run and quarter.';
  }
  if (plan.boostPipeline !== undefined && typeof plan.boostPipeline !== 'boolean') return 'Invalid legacy pipeline boost.';
  if (config.strategicEvents !== false && plan.boostPipeline) return 'The pipeline boost was retired. Use strategic event responses instead.';
  if (plan.actions !== undefined && !Array.isArray(plan.actions)) return 'Invalid personnel plan.';
  if (plan.openHubs !== undefined && !Array.isArray(plan.openHubs)) return 'Invalid hub plan.';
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
  salesAssumptions(state.company, config, employee.territory && employee.territory !== 'core'
    ? employee.territory.split(':').at(-1) as keyof typeof segments : undefined, territoryRegion(employee.territory));

const regionalTam = (region: Region, config: Assumptions) => region === 'NA' ? config.tamArr : regional[region].tam;

function pipelineIntensity(state: GameState, plan: QuarterPlan, demand: number, config: Assumptions, employee: Employee, support: number, transfer: boolean, openingArr: number) {
  const sales = territorySales(state, config, employee);
  return sales.volume * (1 + demand)
    * sales.category.pipeline * sales.focusMultiplier
    * clamp(1 - openingArr / regionalTam(territoryRegion(employee.territory), config), 0, 1)
    * (plan.boostPipeline ? config.campaignPipelineMultiplier : 1)
    * ramp(employee, plan.targetQuarter) * support * (transfer ? 0.85 : 1);
}

function winProbability(baseWin: number, repShock: number, demand: number, bonus: number, config: Assumptions,
  employee: Employee, effects: ReturnType<typeof personnelEffects>, coaching: number, shift = 0) {
  const { competition, drag } = regional[territoryRegion(employee.territory)];
  return clamp(baseWin * repShock + config.demandWinCoefficient * demand + bonus + shift
    + 0.12 * (employee.attributes.selling - 0.60) + 0.10 * (employee.morale - 0.75) + 0.10 * (coaching - 0.65)
    + 0.08 * (effects.technical - 1) + 0.05 * effects.enablement - 0.12 * (competition - 0.45) - drag, 0.05, 0.80);
}

function payroll(employees: Employee[], fired: Employee[], credits: Map<number, number>, config: Assumptions) {
  const load = (employee: Employee) => 1 + (workRegion(employee) === 'NA' ? config.benefitLoad : regional[workRegion(employee)].benefits);
  const sum = (staff: Employee[], amount: (employee: Employee) => number) => staff.reduce((total, employee) => total + amount(employee), 0);
  return {
    base: Math.round(sum(employees, (employee) => employee.comp.baseAnnual * load(employee)) / 4),
    commission: Math.round(sum(employees, (employee) => (credits.get(employee.id) ?? 0) * employee.comp.variableAnnual / config.annualQuota * load(employee))),
    supportAnnual: sum(employees, (employee) => employee.role === 'AE' ? 0 : employee.comp.variableAnnual * load(employee)),
    severance: Math.round(sum(fired, (employee) => employee.comp.baseAnnual * load(employee)) / 12),
  };
}

export function boardGoals(arr: number, config = assumptions) {
  return { arr: Math.ceil(arr * (100 + config.growthTarget * 100) / 100), burn: config.burnTarget, retention: 0.97 };
}

const invoiceTotal = (invoices: Invoice[]) => invoices.reduce((sum, invoice) => sum + invoice.cents, 0);

const byRegion = <T>(value: (region: Region) => T) => ({ NA: value('NA'), EMEA: value('EMEA'), APAC: value('APAC') });
const accountRegion = (account: Customer): Region => account.region ?? 'NA';
function regionalSales(state: GameState, employees: Employee[], quarter: number, operational: Set<Region>, config: Assumptions) {
  const arr = byRegion(() => 0);
  for (const account of state.customers) arr[accountRegion(account)] += account.arr;
  arr.NA += state.arr - arr.NA - arr.EMEA - arr.APAC;
  const effects = byRegion((region) => personnelEffects(
    operational.has(region) ? employees.filter((employee) => coverageRegion(employee) === region) : [], quarter, arr[region], config,
  ));
  const aEs = employees.filter((employee) => employee.role === 'AE' && employee.territory !== null && operational.has(coverageRegion(employee)));
  const csmOwners = assignCustomerSuccess(state.customers, employees.filter((employee) => employee.role === 'CSM' && operational.has(coverageRegion(employee)))
    .map((employee) => ({ id: employee.id, region: coverageRegion(employee) })));
  const quota = regionIds.reduce((sum, region) => sum + effects[region].quota, 0);
  const weighted = (metric: 'technical' | 'enablement' | 'csm', weight: (region: Region) => number, total: number) =>
    total > 0 ? regionIds.reduce((sum, region) => sum + effects[region][metric] * weight(region), 0) / total : 0;
  return { arr, effects, aEs, quota,
    technical: weighted('technical', (region) => effects[region].quota, quota),
    enablement: weighted('enablement', (region) => effects[region].quota, quota),
    csm: weighted('csm', (region) => arr[region], state.arr),
    coverage: (account: Customer) => {
      const region = accountRegion(account);
      return { csm: csmOwners.has(account.id) ? effects[region].csm : 0, fde: effects[region].fde, drag: regional[region].drag };
    } };
}

function prepareTurn(state: GameState, plan: QuarterPlan, config: Assumptions) {
  const error = validatePlan(state, plan, config);
  if (error) return { error };
  const quarter = plan.targetQuarter;
  if (quarter >= config.horizon && state.pendingEvent?.kind === 'product' && plan.eventChoice?.optionId === 'respond') {
    return { error: 'The accelerated release would arrive after the final quarter.' };
  }
  const hubs = prepareHubs(state.hubs, plan.openHubs ?? [], quarter);
  if ('error' in hubs) return { error: hubs.error };
  const event = resolveEvent(state, quarter, plan.eventChoice);
  if ('error' in event) return { error: event.error! };
  if (event.escalation !== null && !state.customers.some(({ id, dueQuarter }) => id === event.escalation && dueQuarter !== null)) {
    return { error: 'The featured account is no longer active.' };
  }
  const personnel = preparePersonnel(state.employees, state.candidates, plan.actions ?? [], quarter, hubs.hubs);
  if ('error' in personnel) return { error: personnel.error };
  if (event.departure !== null && plan.actions?.some((action) => action.kind === 'report' && action.managerId === event.departure)) {
    return { error: 'Remove or redirect queued reporting changes to the departing manager.' };
  }
  if (event.retain !== null && !personnel.employees.some(({ id }) => id === event.retain)) {
    return { error: 'The retention bonus cannot be paid to an employee leaving in this plan.' };
  }
  const departed = personnel.employees.find(({ id }) => id === event.departure);
  if (departed) {
    const repaired = repairReporting(personnel.employees.filter(({ id }) => id !== departed.id));
    personnel.employees = repaired.employees;
    personnel.reparented += repaired.reparented;
  }
  const team = regionalSales(state, personnel.employees, quarter, hubs.operational, config);
  const owners = new Map(team.aEs.map((employee) => [employee.id, employee]));
  const assigned = assignPipeline(state.opportunities, state.employees, personnel.employees);
  const eligible = assigned.filter((deal) => deal.eligibleQuarter === quarter && owners.has(deal.rep)).sort((a, b) => a.id - b.id);
  if (event.major !== null && !eligible.some(({ id }) => id === event.major)) {
    return { error: 'The featured deal needs an eligible owner before you can discount it.' };
  }
  const coverage = (account: Customer) => ({ ...team.coverage(account), adoptionBonus: account.id === event.escalation ? 0.12 : 0 });
  return { hubs, event, personnel, owners, team, assigned, eligible, coverage };
}

type PreparedTurn = Exclude<ReturnType<typeof prepareTurn>, { error: string }>;
const dealPrice = (deal: Opportunity, factor: number, major: number | null) =>
  pricedArr(deal, factor * (deal.id === major ? 0.90 : 1));

export function forecast(state: GameState, plan: QuarterPlan, config: Assumptions = assumptions) {
  const turn = prepareTurn(state, plan, config);
  return 'error' in turn ? null : project(state, plan, turn, config);
}

function project(state: GameState, plan: QuarterPlan, { personnel, hubs, team, owners, eligible, coverage, event }: PreparedTurn, config: Assumptions) {
  const { hubSetup, hubUpkeep } = hubs;
  const { eventCost, financing } = event;
  const inputs = { ...quarterInputs(state, plan, config), hubSetup, hubUpkeep, eventCost, financing };
  const { employees, fired, transferred } = personnel;
  const org = organization(employees, plan.targetQuarter);
  const sales = salesAssumptions(state.company, config);
  const due = invoiceTotal(state.pendingCollections.filter((invoice) => invoice.dueQuarter <= plan.targetQuarter));
  const estimate = (demand: number, winShift: number, churnShift: number) => {
    const credits = new Map<number, number>();
    const expected = byRegion(() => 0);
    let totalWinProbability = 0;
    for (const deal of eligible) {
      const owner = owners.get(deal.rep)!;
      const region = coverageRegion(owner);
      const headroom = Math.max(0, regionalTam(region, config) - team.arr[region]);
      const amount = dealPrice(deal, sales.pricing.factor, event.major);
      const probability = amount > headroom ? 0 : winProbability(
        deal.baseWin ?? sales.openingWin, 1, demand, sales.category.win, config, owner, team.effects[region], org.coachingFor(owner).coaching,
        winShift + event.win + (deal.id === event.major ? 0.12 : 0),
      );
      totalWinProbability += probability;
      const value = amount * probability;
      expected[region] += value;
      credits.set(deal.rep, (credits.get(deal.rep) ?? 0) + value);
    }
    const regionalNew = byRegion((region) => Math.min(Math.round(expected[region]), Math.max(0, regionalTam(region, config) - team.arr[region])));
    const newArr = regionIds.reduce((sum, region) => sum + regionalNew[region], 0);
    for (const [id, value] of credits) {
      const region = coverageRegion(owners.get(id)!);
      if (expected[region] > 0) credits.set(id, value * regionalNew[region] / expected[region]);
    }
    const retention = forecastRenewals(state.customers, plan.targetQuarter, coverage, sales.category.adoption, churnShift);
    const { dueArr, expansion, contraction, churn } = retention;
    const collections = due + (sales.pricing.lag === 0 ? newArr + dueArr + expansion - contraction - churn : 0);
    const pay = payroll(employees, fired, credits, config);
    const { endArr, endCash, nrr, netBurn } = settleQuarter({ ...inputs, ...retention, newArr, collections, pay }, config);
    return {
      newArr, acquisition: acquisitionCost(newArr, config), endArr, endCash, nrr, netBurn,
      winProbability: eligible.length ? totalWinProbability / eligible.length : null,
      generated: event.pipeline * team.aEs.reduce((sum, employee) => {
        const region = coverageRegion(employee);
        return sum + pipelineIntensity(state, plan, demand, config, employee, team.effects[region].pipeline, transferred.has(employee.id), team.arr[region]);
      }, 0),
    };
  };
  const cycles = team.aEs.map((employee) => territorySales(state, config, employee).cycle);
  return {
    campaignCost: inputs.campaignCost,
    eventCost, financing,
    hubSetup, hubUpkeep,
    regions: hubs.hubs.map(({ region }) => ({ region, quota: team.effects[region].quota, technical: team.effects[region].technical,
      csm: team.effects[region].csm, enablement: team.effects[region].enablement })),
    eligibleDeals: eligible.length,
    generatedEligibleQuarter: plan.targetQuarter + (cycles.length ? Math.max(...cycles) : sales.cycle),
    basePayroll: payroll(employees, fired, new Map(), config).base,
    severance: payroll(employees, fired, new Map(), config).severance,
    headcount: employees.length,
    croReports: org.leaders.get('player')!.children.length,
    aeCoaching: org.averageCoaching(team.aEs),
    low: estimate(-config.demandHalfRange, -0.05, 0.03),
    base: estimate(0, 0, 0),
    high: estimate(config.demandHalfRange, 0.05, -0.03),
  };
}

export function advanceQuarter(
  state: GameState, plan: QuarterPlan, config: Assumptions = assumptions, draws = createDraws(state.rng),
): { state: GameState; result: QuarterResult } | { error: string } {
  if (state.pendingEvent && plan.eventChoice === undefined) return { error: 'Choose a response to the strategic event before advancing.' };
  const turn = prepareTurn(state, plan, config);
  if ('error' in turn) return { error: turn.error! };
  const { targetQuarter: quarter } = plan;
  const { personnel, event, hubs, team, owners, assigned, eligible, coverage } = turn;
  const { employees, fired, transferred } = personnel;
  const org = organization(employees, quarter);
  const sales = salesAssumptions(state.company, config);
  const planForecast = project(state, plan, turn, config);
  const inputs = { ...quarterInputs(state, plan, config), hubSetup: hubs.hubSetup, hubUpkeep: hubs.hubUpkeep,
    eventCost: event.eventCost, financing: event.financing };
  const baselinePlan = { gameId: state.gameId, targetQuarter: quarter };
  const baselineTurn = prepareTurn(state, baselinePlan, config);
  const baselineGenerated = 'error' in baselineTurn ? planForecast.base.generated : project(state, baselinePlan, baselineTurn, config).base.generated;
  const goals = boardGoals(state.arr, config);
  const { draw, state: rng } = draws;
  const demand = byRegion((region) => hubs.operational.has(region) ? (draw('market') * 2 - 1) * config.demandHalfRange : 0);
  const shocks = new Map(team.aEs.map((employee) => [employee.id, 1 + (draw('market') * 2 - 1) * employee.attributes.variability]));
  const opportunities = assigned.filter((deal) => deal.eligibleQuarter > quarter);
  const generatedEligibleQuarter = planForecast.generatedEligibleQuarter;
  const generatedByQuarter: Record<number, number> = {};
  let nextId = state.nextId;
  let generated = 0;
  const regionalGenerated = byRegion(() => 0);
  const regionalEligible = byRegion(() => 0);
  const regionalNew = byRegion(() => 0);
  for (const employee of team.aEs) {
    const rep = employee.id;
    const region = coverageRegion(employee);
    const target = territorySales(state, config, employee);
    const eligibleQuarter = quarter + target.cycle;
    const intensity = event.pipeline * pipelineIntensity(state, plan, demand[region], config, employee, team.effects[region].pipeline, transferred.has(rep), team.arr[region]);
    const floor = Math.floor(intensity);
    const count = floor + Number(draw('pipeline') < intensity - floor);
    for (let index = 0; index < count; index++) {
      const sizeFactor = 1 + (draw('pipeline') + draw('pipeline') - 1) * config.dealSizeHalfRange;
      opportunities.push({
        id: nextId++, rep, eligibleQuarter,
        estimatedArr: Math.round(target.dealArr * sizeFactor),
        ...(region !== 'NA' && { region }),
        ...(target.segment !== 'enterprise' && { baseWin: target.win }),
      });
      generated++;
    }
    if (count) generatedByQuarter[eligibleQuarter] = (generatedByQuarter[eligibleQuarter] ?? 0) + count;
    regionalGenerated[region] += count;
  }

  let newArr = 0;
  const newCustomers: Customer[] = [];
  const deals: DealResult[] = [];
  const credits = new Map<number, number>();
  let eligibleArr = 0;
  for (const deal of eligible) {
    const amount = dealPrice(deal, sales.pricing.factor, event.major);
    eligibleArr += amount;
    const owner = owners.get(deal.rep)!;
    const region = coverageRegion(owner);
    regionalEligible[region]++;
    const converted = draw('deals') < winProbability(
      deal.baseWin ?? sales.openingWin, shocks.get(deal.rep)!, demand[region], sales.category.win, config, owner, team.effects[region], org.coachingFor(owner).coaching,
      event.win + (deal.id === event.major ? 0.12 : 0),
    );
    const won = converted && team.arr[region] + regionalNew[region] + amount <= regionalTam(region, config);
    deals.push({ ...deal, ownerName: owner.name, won, pricedArr: amount, ...(region !== 'NA' && { region }) });
    if (won) {
      newArr += amount;
      regionalNew[region] += amount;
      credits.set(deal.rep, (credits.get(deal.rep) ?? 0) + amount);
      newCustomers.push({ id: `deal-${deal.id}`, arr: amount, adoption: 0.65, dueQuarter: quarter + config.termQuarters, ...(region !== 'NA' && { region }) });
    }
  }

  const { customers, renewals, ...retention } = resolveRenewals(
    state.customers, quarter, coverage, sales.category.adoption, () => draw('retention'), config,
  );
  const issued = [
    ...newCustomers.map(({ id, arr }) => ({ accountId: id, cents: arr })),
    ...renewals.filter(({ afterArr }) => afterArr > 0).map(({ accountId, afterArr }) => ({ accountId, cents: afterArr })),
  ].map((invoice) => ({ ...invoice, signedQuarter: quarter, dueQuarter: quarter + sales.pricing.lag }));
  const openInvoices = [...state.pendingCollections, ...issued];
  const paid = openInvoices.filter((invoice) => invoice.dueQuarter <= quarter);
  const pendingCollections = openInvoices.filter((invoice) => invoice.dueQuarter > quarter);
  const { eventCost, financing, ...financials } = settleQuarter({ ...inputs, ...retention, newArr, collections: invoiceTotal(paid), pay: payroll(employees, fired, credits, config) }, config);
  const confidence = clamp(confidenceOf(state) + event.board
    + (financials.endArr >= goals.arr ? 4 : -6) + (financials.netBurn <= goals.burn ? 4 : -6)
    + (financials.nrr === null ? 0 : financials.nrr >= 1 ? 3 : financials.nrr < goals.retention ? -3 : 0), 0, 100);
  const quota = team.quota;
  const attainment = quota ? newArr / quota : null;
  const individual = new Map(team.aEs.map((employee) => [
    employee.id, (credits.get(employee.id) ?? 0) / (config.annualQuota / 4 * ramp(employee, quarter)),
  ]));
  const regionalAttainment = byRegion((region) => team.effects[region].quota ? regionalNew[region] / team.effects[region].quota : null);
  const { remaining, departures, reparented } = updatePeople(employees, quarter, attainment, individual, () => draw('people'), regionalAttainment, event.retain);
  const strategic = event.outcome?.event;
  const targetName = strategic?.kind === 'attrition' ? state.employees.find(({ id }) => id === strategic.subject)?.name
    : strategic?.kind === 'escalation' ? customerName(strategic.subject)
    : strategic?.kind === 'major-deal' ? customerName(`deal-${strategic.subject}`) : undefined;
  const closingArr = byRegion((region) => regionalNew[region]);
  for (const account of customers) closingArr[accountRegion(account)] += account.arr;
  const result: QuarterResult = {
    ...financials, quarter, eligibleDeals: eligible.length, closedWon: newCustomers.length,
    pipelineCoverage: quota ? eligibleArr / quota : null,
    attainment,
    generated, generatedEligibleQuarter, campaignCost: inputs.campaignCost,
    ...(config.strategicEvents !== false && { financing, eventCost }),
    ...(event.outcome && { event: { ...event.outcome, ...(targetName && { targetName }) } }),
    regions: hubs.hubs.map(({ region }) => ({
      region, active: hubs.operational.has(region), arr: closingArr[region], newArr: regionalNew[region],
      eligible: regionalEligible[region], generated: regionalGenerated[region], quota: team.effects[region].quota,
      technical: team.effects[region].technical, csm: team.effects[region].csm,
      setup: (plan.openHubs ?? []).includes(region) ? regional[region].setup : 0,
      upkeep: hubs.operational.has(region) ? regional[region].upkeep : 0,
    })),
    review: { planForecast, baselineGenerated, goals, confidence, deals, renewals, issued, paid },
    personnel: {
      headcount: remaining.length, hired: employees.filter(({ hiredQuarter }) => hiredQuarter === quarter).map(({ name }) => name),
      fired: fired.map(({ name }) => name),
      departures: [...(event.departure !== null ? state.employees.filter(({ id }) => id === event.departure && !fired.some((employee) => employee.id === id)) : []), ...departures].map(({ name }) => name),
      csm: team.csm, technical: team.technical, generatedByQuarter,
    },
    leadership: {
      croReports: org.leaders.get('player')!.children.length,
      overloadedLeaders: [...org.leaders.values()].filter(({ overload }) => overload > 0).length,
      aeCoaching: org.averageCoaching(team.aEs),
      enablement: team.enablement, reparented: personnel.reparented + reparented,
    },
  };
  const phase: Phase = result.endCash <= 0 ? 'bankrupt'
    : quarter === config.horizon ? (result.endArr >= config.targetArr ? 'won' : 'missed-target')
    : 'playing';
  const next: GameState = {
      ...state, rng, opportunities: assignPipeline(opportunities, employees, remaining), customers: [...customers, ...newCustomers],
      employees: remaining, candidates: phase === 'playing' ? recruit(quarter + 1, () => draw('recruiting'), hubs.hubs) : [], hubs: hubs.hubs, nextId, phase, completedQuarter: quarter,
      arr: result.endArr, cash: result.endCash, lastResult: result, lastPlan: plan,
      history: [...state.history, result], pendingCollections,
      pendingEvent: null, initiatives: event.initiatives,
  };
  if (config.strategicEvents !== false) next.pendingEvent = selectEvent(next, () => draw('events'), config.horizon);
  return { result, state: next };
}

export type Forecast = NonNullable<ReturnType<typeof forecast>>;
