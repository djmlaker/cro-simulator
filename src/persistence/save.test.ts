import { legacyFixture } from './legacyFixture.test-helper';
import { describe, expect, it } from 'vitest';
import { assumptions, demoSeed } from '../engine/assumptions';
import { defaultCompany } from '../engine/company';
import { advanceQuarter, createGame } from '../engine/game';
import type { GameState } from '../engine/game';
import { commitSave, decodeSave, loadSave, makeSave, saveKey } from './save';

function step(state: GameState) {
  const result = advanceQuarter(state, {
    gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline: false,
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

describe('local run persistence', () => {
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
    expect(loaded.save).toMatchObject({ schemaVersion: 3, revision: 4 });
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
