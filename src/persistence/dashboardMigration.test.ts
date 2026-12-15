import { expect, it } from 'vitest';
import { demoSeed } from '../engine/assumptions';
import { dashboardHistory } from '../engine/dashboard';
import { advanceQuarter, createGame } from '../engine/game';
import type { GameState } from '../engine/game';
import { decodeSave } from './save';

function play(initial: GameState, count: number) {
  let state = initial;
  for (let index = 0; index < count; index++) {
    const turn = advanceQuarter(state, {
      gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline: false,
    });
    if ('error' in turn) throw new Error(turn.error);
    state = turn.state;
  }
  return state;
}

function migrateM1(state: GameState) {
  const { gameId, phase, completedQuarter, arr, cash, rng, nextId, opportunities, cohorts, lastResult } = state;
  const raw = JSON.stringify({ gameId, phase, completedQuarter, arr, cash, rng, nextId, opportunities, cohorts, lastResult });
  const loaded = decodeSave(raw);
  if (loaded.kind !== 'ready') throw new Error('Expected a migrated M1 state');
  return loaded.save.state;
}

it('recovers the prior-year close from the first retained opening when enough quarters are known', () => {
  const q5 = play(createGame(demoSeed), 5);
  const fullQ8 = play(q5, 3);
  const migratedQ8 = play(migrateM1(q5), 3);
  const history = dashboardHistory(migratedQ8);

  expect(history.map(({ quarter }) => quarter)).toEqual([0, 5, 6, 7, 8]);
  expect(history.find(({ quarter }) => quarter === 7)?.growthYear).toBeNull();
  expect(history.at(-1)?.growthYear).toBeCloseTo(fullQ8.arr / q5.lastResult!.openingArr - 1);
  expect(history.at(-1)?.valuation).toBe(dashboardHistory(fullQ8).at(-1)?.valuation);
});
