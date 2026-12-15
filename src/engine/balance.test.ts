import { describe, expect, it } from 'vitest';
import { decodeSave, makeSave, serializeSave } from '../persistence/save';
import { assumptions } from './assumptions';
import { runReference, strategies } from './balance.test-helper';
import { advanceQuarter } from './game';

describe('release balance on unmodified opening states', () => {
  it.each([
    [1000, 'scale', 'won', 20],
    [2025, 'retain', 'missed-target', 20],
    [222, 'exit-sales', 'bankrupt', 13],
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
      const runway = (cash: number, netBurn: number) => cash <= 0 ? 0 : netBurn > 0 ? cash / netBurn : Infinity;
      return {
        seed, strategy, phase: state.phase, quarter: state.completedQuarter, arr: state.arr,
        cash: state.cash, cashLow: Math.min(...state.history.map(({ endCash }) => endCash)),
        growth: state.arr / trailing[0].openingArr - 1,
        nrr: trailing.reduce((product, { nrr }) => product * (nrr ?? 1), 1),
        runway: runway(state.cash, burn),
        minRunway: Math.min(...state.history.map(({ endCash, netBurn }) => runway(endCash, netBurn))),
        minConfidence: Math.min(...state.history.map(({ review }) => review!.confidence)),
        rescued: state.history.some(({ endCash, financing }) => Boolean(financing && endCash <= financing)),
      };
    }));
    const scale = batch.filter(({ strategy }) => strategy === 'scale');
    const retain = batch.filter(({ strategy }) => strategy === 'retain');
    expect(scale.filter(({ phase }) => phase === 'won')).toHaveLength(3);
    expect(scale.filter(({ phase }) => phase === 'bankrupt')).toHaveLength(3);
    expect(scale.some(({ phase, rescued, minRunway }) => phase === 'won' && rescued && minRunway < 1)).toBe(true);
    expect(retain.filter(({ phase }) => phase === 'won')).toHaveLength(1);
    expect(retain.filter(({ phase }) => phase === 'missed-target')).toHaveLength(5);
    expect(retain.every((run, index) => run.minRunway > scale[index].minRunway && run.nrr > scale[index].nrr)).toBe(true);
    expect(batch.filter(({ phase }) => phase === 'won').every(({ arr, cash }) =>
      arr >= assumptions.targetArr && cash > 0 && cash < 5_000_000_000)).toBe(true);
    expect(batch.filter(({ strategy }) => strategy === 'exit-sales').every(({ phase, runway }) =>
      phase === 'bankrupt' && runway === 0)).toBe(true);
    if (process.env.CRO_BALANCE_REPORT) console.table(batch);
  });
});
