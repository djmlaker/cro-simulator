import { declineEvent } from '../engine/eventPlan.test-helper';
import { legacyFixture, preBalanceCosts } from './legacyFixture.test-helper';
import { describe, expect, it, vi } from 'vitest';
import { assumptions, demoSeed } from '../engine/assumptions';
import { defaultCompany } from '../engine/company';
import { advanceQuarter, createGame } from '../engine/game';
import type { GameState } from '../engine/game';
import { commitSave, decodeSave, loadSave, makeSave, readSaveBackup, saveKey, serializeSave } from './save';

function step(state: GameState) {
  const result = advanceQuarter(state, {
    gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline: false, ...declineEvent(state.pendingEvent),
  });
  if ('error' in result) throw new Error(result.error);
  return result.state;
}

function memoryStorage(initial?: string) {
  const entries = new Map(initial === undefined ? [] : [[saveKey, initial]]);
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
  };
}

const m7Config = { ...assumptions, ...preBalanceCosts, version: 'm7-events-v1' };
const legacyConfig = { ...m7Config, strategicEvents: false };

function recruitMidMarket(quarters: number, hiresPerQuarter: number, boostPipeline: boolean) {
  const config = boostPipeline ? legacyConfig : m7Config;
  let state = createGame(demoSeed, config, { ...defaultCompany, focus: { kind: 'segment', segment: 'midmarket' } });
  for (let quarter = 1; quarter <= quarters; quarter++) {
    const hires = state.candidates.filter(({ role }) => role === 'AE').slice(0, hiresPerQuarter);
    expect(hires).toHaveLength(hiresPerQuarter);
    const turn = advanceQuarter(state, {
      gameId: state.gameId, targetQuarter: quarter, boostPipeline, ...declineEvent(state.pendingEvent),
      actions: hires.map(({ id, expectedComp }) => ({ kind: 'hire', id, comp: expectedComp })),
    }, config);
    if ('error' in turn) throw new Error(turn.error);
    state = turn.state;
  }
  return makeSave(state, quarters + 1);
}

describe('local run persistence', () => {
  it('imports a pretty-printed M4 backup above the former 1 MiB cap', async () => {
    const save = recruitMidMarket(20, 3, true);
    const raw = JSON.stringify({ ...save, schemaVersion: 4, rulesetVersion: 'm4-na-v1' },
      (key, value) => ['hubs', 'regions', 'hubSetup', 'hubUpkeep', 'managerId', 'leadership', 'croReports', 'aeCoaching', 'winProbability'].includes(key) ? undefined : value, 2);
    const backup = new Blob([raw]);
    expect(backup.size).toBeGreaterThan(1024 * 1024);
    const imported = await readSaveBackup(backup);
    if ('error' in imported) throw new Error(imported.error);
    expect(imported.save.state.history).toEqual(JSON.parse(raw).state.history);
    expect(imported.save.state.employees).toEqual(save.state.employees);
  });

  it('exports and re-imports a full mid-market run that hires every available AE', async () => {
    const save = recruitMidMarket(20, 3, false);
    expect(save.state.completedQuarter).toBe(20);
    expect(save.state.history.reduce((count, quarter) => count + (quarter.personnel?.hired.length ?? 0), 0)).toBe(60);
    const backup = new Blob([serializeSave(save)]);
    expect(backup.size).toBeLessThan(5 * 1024 * 1024);
    const imported = await readSaveBackup(backup);
    if ('error' in imported) throw new Error(imported.error);
    expect(imported.save).toEqual(save);
  });

  it('rejects oversized backup files without reading them', async () => {
    const text = vi.fn<() => Promise<string>>();
    expect(await readSaveBackup({ size: 5 * 1024 * 1024 + 1, text })).toEqual({ error: 'The save file is larger than 5 MiB.' });
    expect(text).not.toHaveBeenCalled();
  });

  it('restores history, billing and RNG exactly after two turns', () => {
    const initial = createGame(demoSeed, assumptions, { ...defaultCompany, pricing: 'usage-commit' }, 'testing');
    const state = step(step(initial));
    const save = makeSave(state, 3);
    const storage = memoryStorage();
    expect(commitSave(storage, null, save)).toHaveProperty('raw');
    const loaded = loadSave(storage);
    expect(loaded).toMatchObject({ kind: 'ready', save });
    if (loaded.kind !== 'ready') throw new Error('Expected a restored game');
    expect(step(loaded.save.state)).toEqual(step(state));
  });

  it('migrates raw and versioned M1 states with the same preserved opening position and deterministic replay', () => {
    const state = legacyFixture(2);
    const { gameId, phase, completedQuarter, arr, cash, rng, nextId, opportunities, cohorts, lastResult } = state;
    const m1 = { gameId, phase, completedQuarter, arr, cash, rng, nextId, opportunities, cohorts, lastResult };
    const turns = [];
    for (const serialized of [m1, { schemaVersion: 1, rulesetVersion: 'm1-na-v1', revision: 4, state: m1 }]) {
      const loaded = decodeSave(JSON.stringify(serialized));
      if (loaded.kind !== 'ready') throw new Error('Expected an M1 migration');
      expect(loaded.save.state).toMatchObject({ gameId, phase, completedQuarter, arr, cash, rng,
        nextId, opportunities, lastResult, company: defaultCompany, history: [lastResult], lastPlan: null });
      turns.push(step(loaded.save.state));
    }
    expect(turns[0]).toEqual(turns[1]);
  });

  it('migrates an M2 usage run without changing recorded history, renewing twice or losing its pending invoice', () => {
    const state = legacyFixture(2, 'usage-commit');
    const loaded = decodeSave(JSON.stringify({ schemaVersion: 2, rulesetVersion: 'm2-na-v1', revision: 4, state }));
    if (loaded.kind !== 'ready') throw new Error('Expected an M2 migration');
    const migrated = loaded.save.state;
    expect(loaded.save).toMatchObject({ schemaVersion: 7, revision: 4 });
    expect(migrated).toMatchObject({ history: state.history, arr: state.arr, cash: state.cash, rng: state.rng, lastPlan: state.lastPlan });
    for (const { dueQuarter, arr } of state.cohorts) {
      expect(migrated.customers.filter((account) => account.dueQuarter === dueQuarter)
        .reduce((total, account) => total + account.arr, 0)).toBe(arr);
    }
    const next = step(migrated);
    expect(next.lastResult?.collections).toBe(state.pendingCollections[0].cents);
    expect(next.lastResult?.review?.paid).toEqual(migrated.pendingCollections);
    expect(step(next).lastResult?.review?.paid).toEqual(next.pendingCollections);
    expect(decodeSave(JSON.stringify(makeSave(next, 5))).kind).toBe('ready');
  });

  it('migrates M3 without changing accounts, outstanding invoices, historical ledgers or existing RNG streams', () => {
    const played = step(createGame(demoSeed, assumptions, { ...defaultCompany, pricing: 'usage-commit' }));
    const { market, pipeline, deals, retention } = played.rng.streams;
    const { personnel, ...lastResult } = played.lastResult!;
    expect(personnel).toBeDefined();
    const raw = JSON.stringify({ schemaVersion: 3, rulesetVersion: 'm3-na-v1', revision: 8,
      state: { ...played, history: [lastResult], lastResult, rng: { ...played.rng, streams: { market, pipeline, deals, retention } } },
    }, (key, value) => ['hubs', 'regions', 'hubSetup', 'hubUpkeep', 'employees', 'candidates', 'ownerName', 'basePayroll', 'severance', 'headcount'].includes(key) ? undefined : value);
    const loaded = decodeSave(raw);
    if (loaded.kind !== 'ready') throw new Error(loaded.kind === 'invalid' ? loaded.message : 'Expected an M3 migration');
    expect(loaded.save).toMatchObject({ schemaVersion: 7, rulesetVersion: 'm8-economy-v1', revision: 8 });
    expect(loaded.save.state).toMatchObject({
      customers: played.customers, pendingCollections: played.pendingCollections,
      arr: played.arr, cash: played.cash, rng: { streams: { market, pipeline, deals, retention } },
    });
    expect(loaded.save.state.lastResult?.ledger).toEqual(lastResult.ledger);
    expect(loaded.save.state.employees).toEqual(createGame(demoSeed).employees);
    expect(loaded.save.state.candidates.every(({ availableThrough }) => availableThrough === 2)).toBe(true);
    expect(step(loaded.save.state).lastResult?.review?.paid).toEqual(played.pendingCollections);
    expect(decodeSave(JSON.stringify(loaded.save))).toMatchObject({ kind: 'ready', save: loaded.save });
  });

  it('migrates an M4 run with its roster, history, and RNG intact without backfilling leadership results', async () => {
    const save = recruitMidMarket(3, 1, false);
    const raw = JSON.stringify({ ...save, schemaVersion: 4, rulesetVersion: 'm4-na-v1' },
      (key, value) => ['hubs', 'regions', 'hubSetup', 'hubUpkeep', 'managerId', 'leadership', 'croReports', 'aeCoaching', 'winProbability'].includes(key) ? undefined : value);
    const legacy = JSON.parse(raw).state;
    const migrated = await readSaveBackup(new Blob([raw]));
    if ('error' in migrated) throw new Error(migrated.error);
    expect(migrated.migrationNotice).toContain('leadership spans now affect coaching and morale');
    expect(migrated.migrationNotice).toContain(`over capacity (${save.state.employees.length} direct reports; span 5)`);
    expect(migrated.save).toMatchObject({ schemaVersion: 7, rulesetVersion: 'm8-economy-v1', revision: save.revision });
    expect(migrated.save.state).toEqual({ ...legacy, hubs: save.state.hubs, employees: save.state.employees,
      pendingEvent: expect.anything(), rng: { ...legacy.rng, streams: { ...legacy.rng.streams, events: expect.any(Number) } } });
    expect(migrated.save.state.employees.every(({ managerId }) => managerId === 'player')).toBe(true);
    expect(decodeSave(serializeSave(migrated.save))).not.toHaveProperty('migrationNotice');
    const resumed = step(migrated.save.state);
    expect(resumed.history.slice(0, -1)).toEqual(legacy.history);
    expect(resumed.lastResult?.leadership).toBeDefined();
    const invalid = { ...resumed, employees: resumed.employees.map((employee, i) => i === 0 ? { ...employee, managerId: employee.id } : employee) };
    expect(decodeSave(serializeSave(makeSave(invalid, 5))).kind).toBe('invalid');
  });

  it('announces leadership rules for an opening M4 roster without an overload warning', () => {
    const save = makeSave(createGame(demoSeed), 1);
    const raw = JSON.stringify({ ...save, schemaVersion: 4, rulesetVersion: 'm4-na-v1' },
      (key, value) => key === 'managerId' ? undefined : value);
    const loaded = loadSave(memoryStorage(raw));
    expect(loaded).toMatchObject({ kind: 'ready',
      migrationNotice: expect.stringContaining('M4 save upgraded: leadership spans now affect coaching and morale. All employees initially report to the CRO.') });
    if (loaded.kind !== 'ready') throw new Error('Expected an M4 migration');
    expect(loaded.migrationNotice).not.toContain('over capacity');
  });

  it('adds only the NA hub to an M5 save and leaves historical regional results unavailable', () => {
    const { hubs, ...state } = step(createGame(demoSeed));
    const raw = JSON.stringify({ schemaVersion: 5, rulesetVersion: 'm5-na-v1', revision: 2, state },
      (key, value) => ['regions', 'hubSetup', 'hubUpkeep'].includes(key) ? undefined : value);
    const migrated = decodeSave(raw);
    if (migrated.kind !== 'ready') throw new Error('Expected an M5 migration');
    expect(migrated.save.state).toMatchObject({ ...JSON.parse(raw).state, hubs,
      rng: { ...state.rng, streams: { ...state.rng.streams, events: expect.any(Number) } },
      pendingEvent: expect.anything() });
    const resumed = step(migrated.save.state);
    expect(resumed.history[0].regions).toBeUndefined();
    expect(resumed.history[1].regions?.map(({ region }) => region)).toEqual(['NA']);
    expect(decodeSave(serializeSave(makeSave(resumed, 3)))).toMatchObject({ kind: 'ready' });
  });

  it('migrates M6 without inventing event history or changing its regional results', () => {
    const opening = createGame(demoSeed, legacyConfig);
    const first = advanceQuarter(opening, { gameId: opening.gameId, targetQuarter: 1, boostPipeline: true }, legacyConfig);
    if ('error' in first) throw new Error(first.error);
    const second = advanceQuarter(first.state, { gameId: opening.gameId, targetQuarter: 2, openHubs: ['EMEA'] }, legacyConfig);
    if ('error' in second) throw new Error(second.error);
    const raw = JSON.stringify({ schemaVersion: 6, rulesetVersion: 'm6-global-v1', revision: 3, state: second.state },
      (key, value) => ['events', 'initiatives', 'pendingEvent', 'eventCost', 'financing'].includes(key) ? undefined : value);
    const migrated = decodeSave(raw);
    if (migrated.kind !== 'ready') throw new Error('Expected an M6 migration');
    expect(migrated.migrationNotice).toContain('M6 save upgraded: strategic events and financing are available');
    expect(migrated.migrationNotice).toContain('higher delivery and new-customer acquisition costs apply from the next quarter');
    expect(migrated.migrationNotice).toContain('Past quarters are unchanged');
    expect(migrated.save.state).toMatchObject({ hubs: second.state.hubs, history: JSON.parse(raw).state.history });
    expect(migrated.save.state.history.every(({ event, financing }) => event === undefined && financing === undefined)).toBe(true);
    expect(decodeSave(serializeSave(makeSave(step(migrated.save.state), 4))).kind).toBe('ready');
  });

  it('clears an already-saved Q20 product offer without changing prior results', () => {
    const save = recruitMidMarket(19, 3, false);
    const state: GameState = { ...save.state, pendingEvent: { kind: 'product', quarter: 20 } };
    const loaded = decodeSave(serializeSave(makeSave(state, save.revision)));
    if (loaded.kind !== 'ready') throw new Error('Expected a restored Q20 save');
    expect(loaded.save.state).toEqual({ ...state, pendingEvent: null });
  });

  it('loads an M7 run without repricing its ledgers or changing its next event and RNG', () => {
    const opening = createGame(demoSeed, m7Config);
    const prior = advanceQuarter(opening, { gameId: opening.gameId, targetQuarter: 1, ...declineEvent(opening.pendingEvent) }, m7Config);
    if ('error' in prior) throw new Error(prior.error);
    const raw = JSON.stringify({ ...makeSave(prior.state, 2), rulesetVersion: m7Config.version },
      (key, value) => key === 'acquisition' ? undefined : value);
    const loaded = decodeSave(raw);
    if (loaded.kind !== 'ready') throw new Error('Expected to restore the M7 save');
    expect(loaded.migrationNotice).toContain('Past quarters are unchanged');
    expect(loaded.save.state).toEqual(JSON.parse(raw).state);
    const next = step(loaded.save.state);
    expect(next.lastResult!.openingCash).toBe(prior.state.cash);
    expect(next.lastResult!.newArr).toBeGreaterThan(0);
    expect(next.lastResult!.ledger).toContainEqual({
      ledger: 'cash', source: 'acquisition', cents: -Math.round(next.lastResult!.newArr * 0.65),
    });
    expect(decodeSave(serializeSave(makeSave(next, 3)))).toMatchObject({ kind: 'ready' });
  });

  it('preserves an invalid save and rejects unsupported versions and broken accounting', () => {
    const storage = memoryStorage('{not json');
    expect(loadSave(storage)).toMatchObject({ kind: 'invalid', raw: '{not json' });
    expect(storage.getItem(saveKey)).toBe('{not json');
    const save = makeSave(step(createGame(demoSeed)), 2);
    expect(decodeSave(JSON.stringify({ ...save, schemaVersion: 99 }))).toMatchObject({
      kind: 'invalid', message: expect.stringContaining('unsupported'),
    });
    const corrupt = structuredClone(save);
    corrupt.state.history[0].ledger.push({ ledger: 'cash', source: 'collection', cents: 1 });
    expect(decodeSave(JSON.stringify(corrupt))).toMatchObject({ kind: 'invalid' });
    const badRng = structuredClone(save);
    badRng.state.rng.streams.deals = 0;
    expect(decodeSave(JSON.stringify(badRng))).toMatchObject({ kind: 'invalid' });
  });

  it('refuses stale writes and preserves the previous raw save if writing fails', () => {
    const storage = memoryStorage();
    const start = createGame(demoSeed);
    const first = commitSave(storage, null, makeSave(start, 1));
    if (!('raw' in first)) throw new Error('Expected user to create a run');
    const next = commitSave(storage, first.raw, makeSave(step(start), 2));
    if (!('raw' in next)) throw new Error('Expected user to advance the run');
    expect(commitSave(storage, first.raw, makeSave(step(start), 2))).toMatchObject({ conflict: true });
    expect(storage.getItem(saveKey)).toBe(next.raw);
    const refused = { ...storage, setItem() { throw new Error('Full storage'); } };
    expect(commitSave(refused, next.raw, makeSave(step(start), 3))).toMatchObject({ conflict: false });
    expect(storage.getItem(saveKey)).toBe(next.raw);
  });
});
