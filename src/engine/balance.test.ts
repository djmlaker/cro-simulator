import { describe, expect, it } from 'vitest';
import { decodeSave, makeSave, serializeSave } from '../persistence/save';
import { assumptions } from './assumptions';
import { runReference, strategies } from './balance.test-helper';
import { advanceQuarter } from './game';

describe('release balance on unmodified opening states', () => {
  it.each([
    [2025, 'scale', 'won', 20],
    [2025, 'retain', 'missed-target', 20],
    [222, 'exit-sales', 'bankrupt', 19],
  ] as const)('replays seed %i with %s through %s and preserves the terminal save', (seed, strategy, phase, quarter) => {
    const state = runReference(seed, strategy);
    expect(state.phase).toBe(phase);
    expect(state.completedQuarter).toBe(quarter);
    const save = makeSave(state, quarter + 1);
    expect(decodeSave(serializeSave(save))).toMatchObject({ kind: 'ready', save });
    expect(advanceQuarter(state, { gameId: state.gameId, targetQuarter: quarter + 1 })).toEqual({ error: 'This run has ended.' });
  });

  it('shows an ARR versus NRR and early cash trade-off across six paired seeds', () => {
    const seeds = [2025, 17, 83, 222, 390, 1000];
    const batch = seeds.flatMap((seed) => strategies.map((strategy) => {
      const state = runReference(seed, strategy);
      const trailing = state.history.slice(-4);
      const burn = state.lastResult!.netBurn;
      return {
        seed, strategy, phase: state.phase, quarter: state.completedQuarter, arr: state.arr,
        cash: state.cash, cashLow: Math.min(...state.history.map(({ endCash }) => endCash)),
        growth: state.arr / trailing[0].openingArr - 1,
        nrr: trailing.reduce((product, { nrr }) => product * (nrr ?? 1), 1),
        runway: burn > 0 ? Math.max(0, state.cash) / burn : null,
      };
    }));
    for (const seed of seeds) {
      const [scale, retain] = batch.filter((run) => run.seed === seed);
      expect(scale.arr).toBeGreaterThanOrEqual(assumptions.targetArr);
      expect(scale.phase).toBe('won');
      expect(retain.phase).toBe('missed-target');
      expect(retain.nrr - scale.nrr).toBeGreaterThan(0.05);
      expect(retain.cashLow).toBeGreaterThan(scale.cashLow);
      expect(scale.runway).toBeNull();
      expect(retain.runway).toBeNull();
      expect(scale.growth).toBeGreaterThan(0);
      expect(retain.growth).toBeGreaterThan(0);
    }
    const exits = batch.filter(({ strategy }) => strategy === 'exit-sales');
    expect(exits.filter(({ phase }) => phase === 'bankrupt')).toHaveLength(3);
    expect(exits.every(({ runway }) => runway !== null && runway < 2)).toBe(true);
    if (process.env.CRO_BALANCE_REPORT) console.table(batch);
  });
});
