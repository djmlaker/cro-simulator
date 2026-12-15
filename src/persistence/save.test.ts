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

  it('migrates the raw and versioned M1 states without changing the live simulation', () => {
    const state = step(step(createGame(demoSeed)));
    const { gameId, phase, completedQuarter, arr, cash, rng, nextId, opportunities, cohorts, lastResult } = state;
    const m1 = { gameId, phase, completedQuarter, arr, cash, rng, nextId, opportunities, cohorts, lastResult };
    for (const serialized of [m1, { schemaVersion: 1, rulesetVersion: 'm1-na-v1', revision: 4, state: m1 }]) {
      const loaded = decodeSave(JSON.stringify(serialized));
      if (loaded.kind !== 'ready') throw new Error('Expected an M1 migration');
      expect(loaded.save.state).toMatchObject({ ...m1, company: defaultCompany, history: [lastResult], lastPlan: null });
      expect(step(loaded.save.state).lastResult).toEqual(step(state).lastResult);
      expect(step(loaded.save.state).rng).toEqual(step(state).rng);
    }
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
