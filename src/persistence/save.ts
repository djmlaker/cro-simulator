import { assumptions } from '../engine/assumptions';
import { defaultCompany, isCompany, isRecord, pricingModels } from '../engine/company';
import type { GameState, QuarterResult } from '../engine/game';

export const saveKey = 'cro-simulator:save';
export const schemaVersion = 2;
export const rulesetVersion = 'm2-na-v1';
const legacyRuleset = 'm1-na-v1';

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
  | { kind: 'ready'; raw: string; save: SaveEnvelope }
  | { kind: 'invalid'; raw: string; message: string }
  | { kind: 'unavailable'; raw: null; message: string };

const integer = (value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const signed = (value: unknown): value is number => integer(value, Number.MIN_SAFE_INTEGER);
const list = (value: unknown): value is unknown[] => Array.isArray(value);
const cashSources = ['collection', 'base', 'commission', 'support', 'delivery', 'core', 'campaign'];

function isQuarterResult(value: unknown): value is QuarterResult {
  if (!isRecord(value)) return false;
  const {
    quarter, openingArr, openingCash, endArr, endCash, newArr, growth, newBookings, renewalBookings, bookings,
    collections, netBurn, outflows, nrr, grr, ledger, eligibleDeals, closedWon, pipelineCoverage,
    attainment, generated, generatedEligibleQuarter, campaignCost,
  } = value;
  if (!(integer(quarter, 1, assumptions.horizon) && integer(openingArr) && integer(openingCash)
    && integer(endArr) && signed(endCash) && integer(newArr) && finite(growth) && integer(newBookings)
    && integer(renewalBookings) && integer(bookings) && integer(collections) && signed(netBurn)
    && integer(outflows) && (nrr === null || finite(nrr)) && (grr === null || finite(grr)) && list(ledger)
    && integer(eligibleDeals) && integer(closedWon, 0, eligibleDeals) && finite(pipelineCoverage)
    && finite(attainment) && integer(generated) && integer(generatedEligibleQuarter, quarter + 1, quarter + 3)
    && integer(campaignCost))) return false;
  const entries = new Map<string, number>();
  for (const entry of ledger) {
    if (!isRecord(entry) || !signed(entry.cents) || entry.cents === 0 || typeof entry.source !== 'string') return false;
    const { source, cents } = entry;
    const valid = entry.ledger === 'booking' ? (source === 'new' || source === 'renewal') && cents > 0
      : entry.ledger === 'arr' ? source === 'new' && cents > 0
      : entry.ledger === 'cash' && cashSources.includes(source) && (source === 'collection' ? cents > 0 : cents < 0);
    const key = `${entry.ledger}:${source}`;
    if (!valid || entries.has(key)) return false;
    entries.set(key, cents);
  }
  const posted = (key: string) => entries.get(key) ?? 0;
  return posted('booking:new') === newBookings && posted('booking:renewal') === renewalBookings
    && bookings === newBookings + renewalBookings && posted('arr:new') === newArr && newArr === newBookings
    && endArr === openingArr + newArr && newArr <= endArr && posted('cash:collection') === collections
    && posted('cash:campaign') === -campaignCost && outflows === -cashSources.slice(1)
      .reduce((sum, source) => sum + posted(`cash:${source}`), 0)
    && netBurn === outflows - collections && endCash === openingCash - netBurn
    && nrr === (openingArr > 0 ? 1 : null) && grr === nrr;
}

function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false;
  const {
    gameId, company, phase, completedQuarter, arr, cash, rng, nextId, opportunities,
    cohorts, lastResult, lastPlan, history, pendingCollections,
  } = value;
  if (!(typeof gameId === 'string' && gameId.length > 0 && gameId.length <= 128 && isCompany(company)
    && integer(completedQuarter, 0, assumptions.horizon) && integer(arr) && signed(cash)
    && integer(nextId, 1) && isRecord(rng) && rng.algorithm === 'xorshift32-v1'
    && integer(rng.masterSeed, 0, 0xffffffff) && isRecord(rng.streams)
    && ['market', 'pipeline', 'deals'].every((key) => integer((rng.streams as Record<string, unknown>)[key], 1, 0xffffffff))
    && list(opportunities) && list(cohorts) && list(history) && list(pendingCollections))) return false;
  const expectedPhase = cash <= 0 ? 'bankrupt'
    : completedQuarter < assumptions.horizon ? 'playing' : arr >= assumptions.targetArr ? 'won' : 'missed-target';
  if (phase !== expectedPhase) return false;
  const ids = new Set<number>();
  for (const opportunity of opportunities) {
    if (!isRecord(opportunity) || !integer(opportunity.id, 1, nextId - 1) || ids.has(opportunity.id)
      || !integer(opportunity.rep, 0, assumptions.reps - 1)
      || !integer(opportunity.eligibleQuarter, completedQuarter + 1, completedQuarter + 3)
      || !integer(opportunity.estimatedArr, 1)
      || (opportunity.baseWin !== undefined && (!finite(opportunity.baseWin) || opportunity.baseWin < 0.05 || opportunity.baseWin > 0.80))) return false;
    ids.add(opportunity.id);
  }
  const dueQuarters = new Set<number>();
  let activeArr = 0;
  for (const cohort of cohorts) {
    if (!isRecord(cohort) || !integer(cohort.dueQuarter, completedQuarter + 1, completedQuarter + assumptions.termQuarters)
      || !integer(cohort.arr, 1) || dueQuarters.has(cohort.dueQuarter)) return false;
    dueQuarters.add(cohort.dueQuarter);
    activeArr += cohort.arr;
  }
  if (activeArr !== arr) return false;
  let previous: QuarterResult | undefined;
  for (const row of history) {
    if (!isQuarterResult(row) || (previous !== undefined && (row.quarter !== previous.quarter + 1
      || row.openingArr !== previous.endArr || row.openingCash !== previous.endCash))
      || (row.quarter === 1 && (row.openingArr !== assumptions.openingArr || row.openingCash !== assumptions.openingCash))) return false;
    previous = row;
  }
  if (!previous) {
    return completedQuarter === 0 && lastResult === null && lastPlan === null && pendingCollections.length === 0
      && arr === assumptions.openingArr && cash === assumptions.openingCash;
  }
  if (previous.quarter !== completedQuarter || previous.endArr !== arr || previous.endCash !== cash
    || !isQuarterResult(lastResult) || !sameResult(previous, lastResult)) return false;
  if (lastPlan !== null && !(isRecord(lastPlan) && lastPlan.gameId === gameId && lastPlan.targetQuarter === completedQuarter
    && typeof lastPlan.boostPipeline === 'boolean' && lastPlan.boostPipeline === (previous.campaignCost > 0))) return false;
  return pricingModels[company.pricing].lag > 0 && previous.bookings > 0
    ? pendingCollections.length === 1 && isRecord(pendingCollections[0])
      && pendingCollections[0].dueQuarter === completedQuarter + 1 && pendingCollections[0].cents === previous.bookings
    : pendingCollections.length === 0;
}

function sameResult(a: QuarterResult, b: QuarterResult) {
  const fields = Object.keys(a) as (keyof QuarterResult)[];
  return fields.every((key) => key === 'ledger' ? a.ledger.length === b.ledger.length
    && a.ledger.every((entry, index) => {
      const other = b.ledger[index];
      return entry.ledger === other.ledger && entry.source === other.source && entry.cents === other.cents;
    }) : a[key] === b[key]);
}

export function makeSave(state: GameState, revision: number): SaveEnvelope {
  return { schemaVersion, rulesetVersion, revision, state };
}

function migrateLegacy(value: Record<string, unknown>, revision: number) {
  const last = value.lastResult;
  return {
    schemaVersion, rulesetVersion, revision,
    state: { ...value, company: defaultCompany, pendingCollections: [], lastPlan: null, history: last === null ? [] : [last] },
  };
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
  let candidate = value;
  if (!Object.hasOwn(value, 'schemaVersion') && typeof value.gameId === 'string' && value.gameId.startsWith(`${legacyRuleset}:`)) {
    candidate = migrateLegacy(value, 0);
  } else if (value.schemaVersion === 1 && value.rulesetVersion === legacyRuleset && isRecord(value.state)) {
    if (!integer(value.revision, 0, Number.MAX_SAFE_INTEGER - 1)) return invalid('This save has an invalid revision.');
    candidate = migrateLegacy(value.state, value.revision);
  } else if (value.schemaVersion !== schemaVersion || value.rulesetVersion !== rulesetVersion) {
    return invalid('This save uses an unsupported schema or ruleset.');
  }
  if (!integer(candidate.revision, 0, Number.MAX_SAFE_INTEGER - 1) || !isGameState(candidate.state)) {
    return invalid('This save has invalid or inconsistent run data.');
  }
  return { kind: 'ready', raw, save: makeSave(candidate.state, candidate.revision) };
}

export function loadSave(storage: StoragePort): LoadedSave {
  try {
    const raw = storage.getItem(saveKey);
    return raw === null ? { kind: 'empty', raw: null } : decodeSave(raw);
  } catch {
    return { kind: 'unavailable', raw: null, message: 'Browser storage is not available.' };
  }
}

export function commitSave(storage: StoragePort, expectedRaw: string | null, save: SaveEnvelope):
  { raw: string } | { error: string; conflict: boolean } {
  try {
    if (storage.getItem(saveKey) !== expectedRaw) {
      return { error: 'This save changed in another tab. Reload before continuing.', conflict: true } as const;
    }
    const raw = JSON.stringify(save);
    storage.setItem(saveKey, raw);
    return { raw } as const;
  } catch {
    return { error: 'Could not save the run. The previous save was not replaced.', conflict: false } as const;
  }
}
