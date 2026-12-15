import { assumptions } from '../engine/assumptions';
import { defaultCompany, isCompany, isRecord, pricingModels } from '../engine/company';
import { accountsFromCohorts } from '../engine/customers';
import type { Invoice } from '../engine/customers';
import { eventCopy, eventId, initiativeFor, isEventKind, offerAmount, selectEvent } from '../engine/events';
import type { EventOutcome, StrategicEvent } from '../engine/events';
import type { GameState, QuarterResult } from '../engine/game';
import { organization, reportingError } from '../engine/organization';
import { assignedAes, coverageRegion, isCandidate, isEmployee, isPersonnelAction, openingRoster, recruit, workRegion } from '../engine/people';
import { createDraws, createRng } from '../engine/rng';
import type { RngState } from '../engine/rng';
import { isRegion, openingHubs, regional } from '../engine/regions';
import type { Hub } from '../engine/regions';

export const saveKey = 'cro-simulator:save';
export const schemaVersion = 7;
export const rulesetVersion = assumptions.version;
const legacyRuleset = 'm1-na-v1';
const maxBackupSize = 5 * 1024 * 1024;

export interface SaveEnvelope {
  schemaVersion: typeof schemaVersion;
  rulesetVersion: typeof rulesetVersion;
  revision: number;
  state: GameState;
}

interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type LoadedSave = { kind: 'empty'; raw: null }
  | { kind: 'ready'; raw: string; save: SaveEnvelope; migrationNotice?: string }
  | { kind: 'invalid'; raw: string; message: string }
  | { kind: 'unavailable'; raw: null; message: string };

const integer = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const signed = (value: unknown): value is number => integer(value, Number.MIN_SAFE_INTEGER);
const list = (value: unknown): value is unknown[] => Array.isArray(value);
const operatingSources = ['base', 'commission', 'support', 'delivery', 'acquisition', 'core', 'campaign', 'severance', 'hub-setup', 'hub-upkeep', 'event'];
const cashSources = ['collection', 'financing', ...operatingSources];
const employeeName = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 100;
const fraction = (value: unknown) => finite(value) && value >= 0 && value <= 1;

const accountId = (value: unknown): value is string => typeof value === 'string'
  && /^(?:(?:opening|migrated)-[1-9]\d*-[1-9]\d*|deal-[1-9]\d*)$/.test(value) && value.length < 40;

function validEvent(value: unknown, quarter: number): value is StrategicEvent {
  if (!isRecord(value) || !isEventKind(value.kind) || value.quarter !== quarter) return false;
  if (value.kind === 'fundraising') return quarter >= 2 && (value.amount === 1_500_000_000 || value.amount === 2_500_000_000);
  if (value.kind === 'attrition') return integer(value.subject);
  if (value.kind === 'major-deal') return integer(value.subject, 1);
  if (value.kind === 'escalation') return accountId(value.subject);
  return true;
}

function validOutcome(value: unknown, quarter: number): value is EventOutcome {
  return isRecord(value) && validEvent(value.event, quarter)
    && (value.option === 'respond' || value.option === 'decline')
    && (value.targetName === undefined || employeeName(value.targetName));
}

function isInvoice(value: unknown): value is Invoice {
  return isRecord(value) && (value.accountId === null || accountId(value.accountId))
    && integer(value.signedQuarter, 1, assumptions.horizon)
    && integer(value.dueQuarter, value.signedQuarter, value.signedQuarter + 1) && integer(value.cents, 1);
}

function invoices(value: unknown): value is Invoice[] {
  return list(value) && value.every(isInvoice)
    && new Set(value.map((invoice) => `${invoice.accountId}:${invoice.signedQuarter}`)).size === value.length;
}

function validReview(value: unknown, quarter: number, bookings: number, collections: number, eligible: number, won: number) {
  if (!isRecord(value)) return false;
  const { planForecast, baselineGenerated, goals, confidence, renewals, deals, issued, paid } = value;
  if (!(isRecord(planForecast) && integer(planForecast.campaignCost) && planForecast.eligibleDeals === eligible
    && integer(planForecast.generatedEligibleQuarter, quarter + 1, quarter + 3)
    && finite(baselineGenerated) && isRecord(goals) && integer(goals.arr) && integer(goals.burn)
    && goals.retention === 0.97 && integer(confidence, 0, 100) && list(renewals) && list(deals)
    && invoices(issued) && invoices(paid))) return false;
  if (!['low', 'base', 'high'].every((key) => {
    const scenario = planForecast[key];
    return isRecord(scenario) && integer(scenario.newArr) && integer(scenario.endArr)
      && (scenario.acquisition === undefined || integer(scenario.acquisition))
      && signed(scenario.endCash) && signed(scenario.netBurn) && finite(scenario.generated)
      && (scenario.nrr === null || finite(scenario.nrr));
  })) return false;
  return renewals.every((renewal) => isRecord(renewal) && accountId(renewal.accountId)
    && integer(renewal.beforeArr, 1) && integer(renewal.afterArr)
    && typeof renewal.outcome === 'string' && ['flat', 'expanded', 'contracted', 'churned'].includes(renewal.outcome))
    && deals.length === eligible && deals.every((deal) => isRecord(deal) && integer(deal.id, 1)
      && (deal.region === undefined || isRegion(deal.region))
      && integer(deal.rep, 0, 2099) && (deal.ownerName === undefined || employeeName(deal.ownerName)) && deal.eligibleQuarter === quarter
      && integer(deal.estimatedArr, 1) && integer(deal.pricedArr, 1) && typeof deal.won === 'boolean')
    && deals.filter((deal) => (deal as { won: boolean }).won).length === won
    && issued.every((invoice) => invoice.accountId !== null && invoice.signedQuarter === quarter)
    && issued.reduce((total, invoice) => total + invoice.cents, 0) === bookings
    && paid.every((invoice) => invoice.dueQuarter === quarter)
    && paid.reduce((total, invoice) => total + invoice.cents, 0) === collections;
}

function isQuarterResult(value: unknown): value is QuarterResult {
  if (!isRecord(value)) return false;
  const {
    quarter, openingArr, openingCash, endArr, endCash, newArr, growth, newBookings, renewalBookings, bookings,
    collections, netBurn, outflows, nrr, grr, ledger, eligibleDeals, closedWon, pipelineCoverage,
    attainment, generated, generatedEligibleQuarter, campaignCost, review, personnel, leadership, regions, event,
    eventCost = 0, financing = 0,
  } = value;
  if (!(integer(quarter, 1, assumptions.horizon) && integer(openingArr) && integer(openingCash)
    && integer(endArr) && signed(endCash) && integer(newArr) && finite(growth) && integer(newBookings)
    && integer(renewalBookings) && integer(bookings) && integer(collections) && signed(netBurn)
    && integer(outflows) && (nrr === null || finite(nrr)) && (grr === null || finite(grr)) && list(ledger)
    && integer(eligibleDeals) && integer(closedWon, 0, eligibleDeals) && (pipelineCoverage === null || finite(pipelineCoverage))
    && (attainment === null || finite(attainment)) && integer(generated) && integer(generatedEligibleQuarter, quarter + 1, quarter + 3)
    && integer(campaignCost) && integer(eventCost) && integer(financing))) return false;
  if (event !== undefined && !validOutcome(event, quarter)) return false;
  const response = event && event.option === 'respond' ? event.event : null;
  if (eventCost !== (response ? eventCopy[response.kind][5] : 0)
    || financing !== (response?.kind === 'fundraising' ? response.amount : 0)) return false;
  if (personnel !== undefined && !(isRecord(personnel) && integer(personnel.headcount, 0, 705)
    && fraction(personnel.csm) && fraction(personnel.technical)
    && [personnel.hired, personnel.fired, personnel.departures].every((names) => list(names) && names.every(employeeName))
    && isRecord(personnel.generatedByQuarter)
    && Object.entries(personnel.generatedByQuarter).every(([period, count]) => /^\d+$/.test(period)
      && integer(Number(period), quarter + 1, quarter + 3) && integer(count, 1))
    && Object.values(personnel.generatedByQuarter).reduce<number>((sum, count) => sum + Number(count), 0) === generated)) return false;
  if (leadership !== undefined && !(isRecord(leadership)
    && integer(leadership.croReports) && integer(leadership.overloadedLeaders)
    && (leadership.aeCoaching === null || fraction(leadership.aeCoaching))
    && fraction(leadership.enablement) && integer(leadership.reparented))) return false;
  const entries = new Map<string, number>();
  for (const entry of ledger) {
    if (!isRecord(entry) || !signed(entry.cents) || entry.cents === 0 || typeof entry.source !== 'string') return false;
    const { source, cents } = entry;
    const valid = entry.ledger === 'booking' ? (source === 'new' || source === 'renewal') && cents > 0
      : entry.ledger === 'arr' ? (source === 'new' || (review !== undefined && source === 'expansion')) && cents > 0
        || (review !== undefined && (source === 'contraction' || source === 'churn') && cents < 0)
      : entry.ledger === 'cash' && cashSources.includes(source) && (source === 'collection' || source === 'financing' ? cents > 0 : cents < 0);
    const key = `${entry.ledger}:${source}`;
    if (!valid || entries.has(key)) return false;
    entries.set(key, cents);
  }
  const posted = (key: string) => entries.get(key) ?? 0;
  if (regions === undefined) {
    if (posted('cash:hub-setup') || posted('cash:hub-upkeep')) return false;
  } else {
    if (!list(regions)) return false;
    const seen = new Set();
    const totals = { arr: 0, newArr: 0, eligible: 0, generated: 0, setup: 0, upkeep: 0 };
    for (const row of regions) {
      if (!isRecord(row) || !isRegion(row.region) || seen.has(row.region) || typeof row.active !== 'boolean'
        || !integer(row.arr) || !integer(row.newArr, 0, row.arr) || !integer(row.eligible) || !integer(row.generated)
        || !finite(row.quota) || row.quota < 0 || !fraction(row.technical) || !fraction(row.csm)
        || (row.setup !== 0 && row.setup !== regional[row.region].setup)
        || row.upkeep !== (row.active ? regional[row.region].upkeep : 0)
        || (!row.active && (row.arr || row.newArr || row.eligible || row.generated || row.quota))) return false;
      seen.add(row.region);
      totals.arr += row.arr; totals.newArr += row.newArr; totals.eligible += row.eligible;
      totals.generated += row.generated; totals.setup += Number(row.setup); totals.upkeep += Number(row.upkeep);
    }
    if (!seen.has('NA') || totals.arr !== endArr || totals.newArr !== newArr || totals.eligible !== eligibleDeals
      || totals.generated !== generated || totals.setup !== -posted('cash:hub-setup') || totals.upkeep !== -posted('cash:hub-upkeep')) return false;
  }
  const retained = openingArr + posted('arr:expansion') + posted('arr:contraction') + posted('arr:churn');
  return posted('booking:new') === newBookings && posted('booking:renewal') === renewalBookings
    && bookings === newBookings + renewalBookings && posted('arr:new') === newArr && newArr === newBookings
    && endArr === retained + newArr && newArr <= endArr && posted('cash:collection') === collections
    && posted('cash:campaign') === -campaignCost && posted('cash:event') === -eventCost
    && posted('cash:financing') === financing && outflows === -operatingSources
      .reduce((sum, source) => sum + posted(`cash:${source}`), 0)
    && netBurn === outflows - collections && endCash === openingCash - netBurn + financing
    && nrr === (openingArr > 0 ? retained / openingArr : null)
    && grr === (openingArr > 0 ? (retained - posted('arr:expansion')) / openingArr : null)
    && (review === undefined || validReview(review, quarter, bookings, collections, eligibleDeals, closedWon));
}

function validHubs(value: unknown, quarter: number): value is Hub[] {
  if (!list(value)) return false;
  const seen = new Set();
  for (const hub of value) {
    if (!isRecord(hub) || !isRegion(hub.region) || seen.has(hub.region)) return false;
    const { unlock, delay } = regional[hub.region];
    if (hub.region === 'NA' ? hub.opensQuarter !== 0 : !integer(hub.opensQuarter, unlock + 1 + delay, quarter + delay)) return false;
    seen.add(hub.region);
  }
  return seen.has('NA');
}

function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false;
  const {
    gameId, company, phase, completedQuarter, arr, cash, rng, nextId, opportunities,
    customers, lastResult, lastPlan, history, pendingCollections, employees, candidates, hubs, pendingEvent, initiatives,
  } = value;
  if (!(typeof gameId === 'string' && gameId.length > 0 && gameId.length <= 128 && isCompany(company)
    && integer(completedQuarter, 0, assumptions.horizon) && integer(arr) && signed(cash)
    && integer(nextId, 1) && isRecord(rng) && rng.algorithm === 'xorshift32-v1'
    && integer(rng.masterSeed, 0, 0xffffffff) && isRecord(rng.streams)
    && Object.keys(createRng(0).streams).every((key) => integer((rng.streams as Record<string, unknown>)[key], 1, 0xffffffff))
    && list(opportunities) && list(customers) && list(history) && invoices(pendingCollections) && validHubs(hubs, completedQuarter)
    && list(employees) && employees.every((employee) => isEmployee(employee, completedQuarter))
    && list(candidates) && candidates.every((candidate) => isCandidate(candidate, completedQuarter + 1))
    && list(initiatives) && (pendingEvent === null || (phase === 'playing' && validEvent(pendingEvent, completedQuarter + 1))))) return false;
  const expectedPhase = cash <= 0 ? 'bankrupt'
    : completedQuarter < assumptions.horizon ? 'playing' : arr >= assumptions.targetArr ? 'won' : 'missed-target';
  if (phase !== expectedPhase) return false;
  const personIds = [...employees, ...candidates].map(({ id }) => id);
  if (new Set(personIds).size !== personIds.length || (phase !== 'playing' && candidates.length !== 0)) return false;
  if (phase === 'playing') {
    for (const { region, opensQuarter } of hubs) {
      const expected = region === 'NA' ? 15 : opensQuarter <= completedQuarter + 1 ? 10 : 3;
      if (candidates.filter((candidate) => workRegion(candidate) === region).length !== expected) return false;
    }
  }
  if (candidates.some((candidate) => !hubs.some(({ region }) => region === workRegion(candidate)))
    || employees.some((employee) => !hubs.some(({ region }) => region === coverageRegion(employee))
      || !hubs.some(({ region }) => region === workRegion(employee)))) return false;
  const roster = new Map(employees.map((employee) => [employee.id, employee]));
  if (employees.some((employee) => reportingError(employee, employee.managerId, roster))) return false;
  const sellers = new Set(assignedAes(employees).filter((employee) =>
    hubs.some(({ region, opensQuarter }) => region === coverageRegion(employee) && opensQuarter <= completedQuarter)).map(({ id }) => id));
  const ids = new Set<number>();
  for (const opportunity of opportunities) {
    if (!isRecord(opportunity) || !integer(opportunity.id, 1, nextId - 1) || ids.has(opportunity.id)
      || !integer(opportunity.rep) || !sellers.has(opportunity.rep)
      || (opportunity.region ?? 'NA') !== coverageRegion(roster.get(opportunity.rep)!)
      || !integer(opportunity.eligibleQuarter, completedQuarter + 1, completedQuarter + 3)
      || !integer(opportunity.estimatedArr, 1)
      || (opportunity.baseWin !== undefined && (!finite(opportunity.baseWin) || opportunity.baseWin < 0.05 || opportunity.baseWin > 0.80))) return false;
    ids.add(opportunity.id);
  }
  const accountIds = new Set<string>();
  let activeArr = 0;
  for (const customer of customers) {
    if (!isRecord(customer) || !accountId(customer.id) || accountIds.has(customer.id)
      || (customer.region !== undefined && !hubs.some(({ region, opensQuarter }) => region === customer.region && opensQuarter <= completedQuarter))
      || !finite(customer.adoption) || customer.adoption < 0 || customer.adoption > 1
      || !integer(customer.arr) || (customer.arr === 0 ? customer.dueQuarter !== null
        : !integer(customer.dueQuarter, completedQuarter + 1, completedQuarter + assumptions.termQuarters))) return false;
    accountIds.add(customer.id);
    activeArr += customer.arr;
  }
  if (activeArr !== arr) return false;
  let previous: QuarterResult | undefined;
  let lastFunded: number | undefined;
  const expectedInitiatives = [];
  for (const row of history) {
    if (!isQuarterResult(row) || (previous?.review && !row.review) || (previous !== undefined && (row.quarter !== previous.quarter + 1
      || row.openingArr !== previous.endArr || row.openingCash !== previous.endCash))
      || (row.quarter === 1 && (row.openingArr !== assumptions.openingArr || row.openingCash !== assumptions.openingCash))) return false;
    const strategic = row.event?.event;
    if (strategic?.kind === 'fundraising'
      && strategic.amount !== offerAmount(previous?.review?.confidence ?? 65, row.quarter, lastFunded)) return false;
    if (row.financing) lastFunded = row.quarter;
    const initiative = strategic && row.event?.option === 'respond' && initiativeFor(strategic.kind, row.quarter);
    if (initiative && initiative.until > completedQuarter) expectedInitiatives.push(initiative);
    if (row.regions) {
      const committed = hubs.filter(({ region, opensQuarter }) => opensQuarter - regional[region].delay <= row.quarter);
      if (row.regions.length !== committed.length || committed.some(({ region, opensQuarter }) => {
        const local = row.regions?.find((result) => result.region === region);
        return !local || local.active !== (opensQuarter <= row.quarter)
          || local.setup !== (opensQuarter - regional[region].delay === row.quarter ? regional[region].setup : 0);
      })) return false;
    } else if (previous?.regions || hubs.some(({ region, opensQuarter }) => region !== 'NA' && opensQuarter - regional[region].delay <= row.quarter)) return false;
    previous = row;
  }
  if (!sameResult(initiatives, expectedInitiatives)) return false;
  if (pendingEvent?.kind === 'fundraising'
    && pendingEvent.amount !== offerAmount(previous?.review?.confidence ?? 65, completedQuarter + 1, lastFunded)) return false;
  if (pendingEvent?.kind === 'attrition' && !roster.has(pendingEvent.subject)) return false;
  if (pendingEvent?.kind === 'major-deal' && !opportunities.some((deal) =>
    isRecord(deal) && deal.id === pendingEvent.subject && deal.eligibleQuarter === pendingEvent.quarter)) return false;
  if (pendingEvent?.kind === 'escalation' && !customers.some((account) =>
    isRecord(account) && account.id === pendingEvent.subject && account.dueQuarter !== null)) return false;
  if (!previous) {
    return completedQuarter === 0 && lastResult === null && lastPlan === null && pendingCollections.length === 0
      && arr === assumptions.openingArr && cash === assumptions.openingCash;
  }
  if (previous.quarter !== completedQuarter || previous.endArr !== arr || previous.endCash !== cash
    || !isQuarterResult(lastResult) || !sameResult(previous, lastResult)) return false;
  if (previous.personnel && previous.personnel.headcount !== employees.length) return false;
  if (lastPlan !== null && !(isRecord(lastPlan) && lastPlan.gameId === gameId && lastPlan.targetQuarter === completedQuarter
    && (lastPlan.boostPipeline === undefined || typeof lastPlan.boostPipeline === 'boolean')
    && Boolean(lastPlan.boostPipeline) === (previous.campaignCost > 0)
    && (lastPlan.eventChoice === undefined || (previous.event !== undefined && isRecord(lastPlan.eventChoice)
      && lastPlan.eventChoice.eventId === eventId(completedQuarter, previous.event.event.kind)
      && lastPlan.eventChoice.optionId === previous.event.option))
    && (lastPlan.openHubs === undefined || (list(lastPlan.openHubs)
      && new Set(lastPlan.openHubs).size === lastPlan.openHubs.length && lastPlan.openHubs.every((region) => isRegion(region)
        && hubs.some((hub) => hub.region === region && hub.opensQuarter - regional[region].delay === completedQuarter))))
    && (lastPlan.actions === undefined || (list(lastPlan.actions) && lastPlan.actions.every(isPersonnelAction))))) return false;
  const lag = pricingModels[company.pricing].lag;
  return lag === 0 ? pendingCollections.length === 0
    : pendingCollections.every((invoice) => invoice.signedQuarter === completedQuarter
      && invoice.dueQuarter === completedQuarter + lag && (invoice.accountId === null || accountIds.has(invoice.accountId)))
      && (previous.review ? sameResult(previous.review.issued, pendingCollections)
        : pendingCollections.length <= 1 && (pendingCollections[0]?.cents ?? 0) === previous.bookings);
}

function sameResult(a: unknown, b: unknown): boolean {
  if (list(a)) return list(b) && a.length === b.length && a.every((entry, index) => sameResult(entry, b[index]));
  if (isRecord(a)) return isRecord(b) && Object.keys(a).length === Object.keys(b).length
    && Object.keys(a).every((key) => Object.hasOwn(b, key) && sameResult(a[key], b[key]));
  return a === b;
}

export function makeSave(state: GameState, revision: number): SaveEnvelope {
  return { schemaVersion, rulesetVersion, revision, state };
}

function migrateLegacy(value: Record<string, unknown>, revision: number, m1: boolean) {
  const { cohorts, pendingCollections, rng, completedQuarter, ...rest } = value;
  if (!(list(cohorts) && isRecord(rng) && integer(rng.masterSeed, 0, 0xffffffff) && isRecord(rng.streams)
    && integer(completedQuarter, 0, assumptions.horizon))) return null;
  const validCohorts: { dueQuarter: number; arr: number }[] = [];
  for (const cohort of cohorts) {
    if (!isRecord(cohort) || !integer(cohort.dueQuarter, completedQuarter + 1, completedQuarter + assumptions.termQuarters)
      || !integer(cohort.arr, 1, assumptions.tamArr) || validCohorts.some((row) => row.dueQuarter === cohort.dueQuarter)) return null;
    validCohorts.push({ dueQuarter: cohort.dueQuarter, arr: cohort.arr });
  }
  const pending: Invoice[] = [];
  if (!m1) {
    if (!list(pendingCollections) || pendingCollections.length > 1) return null;
    for (const entry of pendingCollections) {
      if (!isRecord(entry) || entry.dueQuarter !== completedQuarter + 1 || !integer(entry.cents, 1)) return null;
      pending.push({ accountId: null, signedQuarter: completedQuarter, dueQuarter: entry.dueQuarter, cents: entry.cents });
    }
  }
  const last = value.lastResult;
  const history = m1 ? (last === null ? [] : [last]) : value.history;
  if (!list(history) || history.some((row) => !isRecord(row) || row.review !== undefined)) return null;
  return {
    schemaVersion, rulesetVersion, revision,
    state: withOpeningPersonnel({ ...rest, ...(m1 && { company: defaultCompany, lastPlan: null }), history, completedQuarter,
      rng: { ...rng, streams: { ...rng.streams, retention: createRng(rng.masterSeed).streams.retention } },
      customers: accountsFromCohorts(validCohorts, assumptions, completedQuarter === 0 ? 'opening' : 'migrated'),
      pendingCollections: pending }),
  };
}

function withOpeningPersonnel(value: Record<string, unknown>) {
  const { rng, completedQuarter, phase } = value;
  if (!(isRecord(rng) && isRecord(rng.streams) && integer(rng.masterSeed, 0, 0xffffffff)
    && integer(completedQuarter, 0, assumptions.horizon))) return null;
  const { people, recruiting } = createRng(rng.masterSeed).streams;
  const { state, draw } = createDraws({ ...rng, streams: { ...rng.streams, people, recruiting } } as unknown as RngState);
  return { ...value, rng: state, employees: openingRoster(assumptions),
    candidates: phase === 'playing' ? recruit(completedQuarter + 1, () => draw('recruiting')) : [] };
}

export function decodeSave(raw: string): LoadedSave {
  const invalid = (message: string): LoadedSave => ({ kind: 'invalid', raw, message });
  let value: unknown;
  try {
    value = JSON.parse(raw) as unknown;
  } catch {
    return invalid('This save is not valid JSON.');
  }
  if (!isRecord(value)) return invalid('This save does not contain a valid run.');
  const fromM4 = value.schemaVersion === 4 && value.rulesetVersion === 'm4-na-v1';
  const fromM5 = value.schemaVersion === 5 && value.rulesetVersion === 'm5-na-v1';
  const fromM6 = value.schemaVersion === 6 && value.rulesetVersion === 'm6-global-v1';
  const fromM7 = value.schemaVersion === schemaVersion && value.rulesetVersion === 'm7-events-v1';
  const legacy = value.schemaVersion !== schemaVersion;
  let candidate: Record<string, unknown> | null = value;
  if (!Object.hasOwn(value, 'schemaVersion') && typeof value.gameId === 'string' && value.gameId.startsWith(`${legacyRuleset}:`)) {
    candidate = migrateLegacy(value, 0, true);
  } else if (((value.schemaVersion === 1 && value.rulesetVersion === legacyRuleset)
    || (value.schemaVersion === 2 && value.rulesetVersion === 'm2-na-v1')) && isRecord(value.state)) {
    if (!integer(value.revision, 0, Number.MAX_SAFE_INTEGER - 1)) return invalid('This save has an invalid revision.');
    candidate = migrateLegacy(value.state, value.revision, value.schemaVersion === 1);
  } else if (value.schemaVersion === 3 && value.rulesetVersion === 'm3-na-v1' && isRecord(value.state)) {
    candidate = { ...value, state: withOpeningPersonnel(value.state) };
  } else if (fromM4 && isRecord(value.state) && list(value.state.employees)) {
    candidate = { ...value, state: { ...value.state, employees: value.state.employees.map((employee) =>
      isRecord(employee) ? { ...employee, managerId: 'player' } : employee) } };
  } else if ((fromM5 || fromM6) && isRecord(value.state)) {
    candidate = value;
  } else if (!fromM7 && (value.schemaVersion !== schemaVersion || value.rulesetVersion !== rulesetVersion)) {
    return invalid('This save uses an unsupported schema or ruleset.');
  }
  if (candidate && legacy && !fromM6 && isRecord(candidate.state)) {
    candidate = { ...candidate, state: { ...candidate.state, hubs: openingHubs() } };
  }
  if (candidate && legacy && isRecord(candidate.state) && isRecord(candidate.state.rng)
    && isRecord(candidate.state.rng.streams) && integer(candidate.state.rng.masterSeed, 0, 0xffffffff)) {
    const rng = candidate.state.rng;
    candidate = { ...candidate, state: { ...candidate.state, pendingEvent: null, initiatives: [],
      rng: { ...rng, streams: { ...(rng.streams as Record<string, unknown>), events: createRng(candidate.state.rng.masterSeed).streams.events } } } };
  }
  if (!candidate || !integer(candidate.revision, 0, Number.MAX_SAFE_INTEGER - 1) || !isGameState(candidate.state)) {
    return invalid('This save has invalid or inconsistent run data.');
  }
  const { state, revision } = candidate;
  if (legacy) {
    const { state: rng, draw } = createDraws(state.rng);
    state.pendingEvent = selectEvent(state, () => draw('events'), assumptions.horizon);
    state.rng = rng;
  }
  if (state.pendingEvent?.kind === 'product' && state.pendingEvent.quarter === assumptions.horizon) state.pendingEvent = null;
  if (fromM4) {
    const cro = organization(state.employees, state.completedQuarter + 1).leaders.get('player')!;
    const effect = cro.overload > 0
      ? ` The CRO is over capacity (${cro.children.length} direct reports; span ${cro.span}). This reduces coaching and morale for direct reports and can lower deal win odds. Review reporting assignments in Organization and leadership.`
      : '';
    return { kind: 'ready', raw, save: makeSave(state, revision),
      migrationNotice: `M4 save upgraded: leadership spans now affect coaching and morale. All employees initially report to the CRO.${effect}` };
  }
  if (fromM5) return { kind: 'ready', raw, save: makeSave(state, revision),
    migrationNotice: 'M5 save upgraded: global expansion is available. Previous quarters have no regional breakdown.' };
  if (fromM6) return { kind: 'ready', raw, save: makeSave(state, revision),
    migrationNotice: 'M6 save upgraded: strategic events and financing are available from the next quarter. Past quarters are unchanged.' };
  if (fromM7 && state.phase === 'playing') return { kind: 'ready', raw, save: makeSave(state, revision),
    migrationNotice: 'M7 save upgraded: from the next quarter, higher delivery and new-customer acquisition costs apply. Past quarters are unchanged. Review your cash forecast before advancing.' };
  return { kind: 'ready', raw, save: makeSave(state, revision) };
}

export function loadSave(storage: StoragePort): LoadedSave {
  try {
    const raw = storage.getItem(saveKey);
    return raw === null ? { kind: 'empty', raw: null } : decodeSave(raw);
  } catch {
    return { kind: 'unavailable', raw: null, message: 'Browser storage is not available.' };
  }
}

export function serializeSave(save: SaveEnvelope): string {
  return JSON.stringify(save);
}

export async function readSaveBackup(file: Pick<Blob, 'size' | 'text'>): Promise<{ save: SaveEnvelope; migrationNotice?: string } | { error: string }> {
  if (file.size > maxBackupSize) return { error: 'The save file is larger than 5 MiB.' };
  let raw: string;
  try {
    raw = await file.text();
  } catch {
    return { error: 'Could not read that file.' };
  }
  const incoming = decodeSave(raw);
  return incoming.kind === 'ready' ? { save: incoming.save, migrationNotice: incoming.migrationNotice }
    : { error: incoming.kind === 'invalid' ? incoming.message : 'Could not load that save.' };
}

export function commitSave(storage: StoragePort, expectedRaw: string | null, save: SaveEnvelope):
  { raw: string } | { error: string; conflict: boolean } {
  try {
    if (storage.getItem(saveKey) !== expectedRaw) {
      return { error: 'This save changed in another tab. Reload before continuing.', conflict: true } as const;
    }
    const raw = serializeSave(save);
    storage.setItem(saveKey, raw);
    return { raw } as const;
  } catch {
    return { error: 'Could not save the run. The previous save was not replaced.', conflict: false } as const;
  }
}
