import { declineEvent } from '../engine/eventPlan.test-helper';
import { expect, it } from 'vitest';
import { assumptions, demoSeed } from '../engine/assumptions';
import { dashboardHistory } from '../engine/dashboard';
import { advanceQuarter, createGame } from '../engine/game';
import type { GameState } from '../engine/game';
import { historyGapNote } from '../features/format';
import { decodeSave } from './save';
import { legacyFixture, preBalanceCosts } from './legacyFixture.test-helper';

function play(initial: GameState, count: number, config = assumptions) {
  let state = initial;
  for (let index = 0; index < count; index++) {
    const turn = advanceQuarter(state, {
      gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline: false, ...declineEvent(state.pendingEvent),
    }, config);
    if ('error' in turn) throw new Error(turn.error);
    state = turn.state;
  }
  return state;
}

function migrateM1(state: ReturnType<typeof legacyFixture>) {
  const { gameId, phase, completedQuarter, arr, cash, rng, nextId, opportunities, cohorts, lastResult } = state;
  const raw = JSON.stringify({ gameId, phase, completedQuarter, arr, cash, rng, nextId, opportunities, cohorts, lastResult });
  const loaded = decodeSave(raw);
  if (loaded.kind !== 'ready') throw new Error('Expected a migrated M1 state');
  return loaded.save.state;
}

it('recovers the prior-year close from the first retained opening when enough quarters are known', () => {
  const q5 = legacyFixture(5);
  const migratedQ8 = play(migrateM1(q5), 3);
  const fullQ8 = { ...migratedQ8, history: [...q5.history.slice(0, -1), ...migratedQ8.history] };
  const history = dashboardHistory(migratedQ8);

  expect(history.map(({ quarter }) => quarter)).toEqual([0, 5, 6, 7, 8]);
  expect(history.find(({ quarter }) => quarter === 7)?.growthYear).toBeNull();
  expect(history.at(-1)?.growthYear).toBeCloseTo(fullQ8.arr / q5.lastResult!.openingArr - 1);
  expect(history.at(-1)?.valuation).toBe(dashboardHistory(fullQ8).at(-1)?.valuation);
});

it('uses available net burn and net new ARR before the migrated history has four quarters', () => {
  const migratedQ5 = migrateM1(legacyFixture(5));
  const result = migratedQ5.history[0];
  const row = dashboardHistory(migratedQ5).at(-1)!;

  expect(migratedQ5.history).toHaveLength(1);
  expect(result.netBurn).toBeLessThan(0);
  expect(result.endArr - result.openingArr).toBeGreaterThan(0);
  expect(row.growthYear).toBeNull();
  expect(row.valuation).toBe(result.endArr * 5);
});

it('uses recorded flat M2 retention with the first M3 result instead of annualizing M3 alone', () => {
  const raw = JSON.stringify({ schemaVersion: 2, rulesetVersion: 'm2-na-v1', revision: 4, state: legacyFixture(3) });
  const loaded = decodeSave(raw);
  if (loaded.kind !== 'ready') throw new Error('Expected a migrated M2 state');
  const resumed = play(loaded.save.state, 1, { ...assumptions, ...preBalanceCosts });
  expect(resumed.history.map(({ nrr }) => nrr)).toEqual([1, 1, 1, 0.974040827426249]);
  const rows = dashboardHistory(resumed);
  expect(rows[3].nrr).toBeNull();
  expect(rows[4].valuation).toBe(4_758_311_508);
});

it('describes both retained and newly recorded quarters in the migrated history notice', () => {
  const q3 = play(createGame(demoSeed), 3);
  const migratedQ3 = migrateM1(legacyFixture(3));

  expect(historyGapNote(dashboardHistory(migratedQ3))).toBe('M1 did not save results for Q1–Q2. Showing Opening and Q3.');
  expect(historyGapNote(dashboardHistory(play(migratedQ3, 1))))
    .toBe('M1 did not save results for Q1–Q2. Showing Opening and Q3–Q4.');
  expect(historyGapNote(dashboardHistory(play(q3, 1)))).toBeNull();
});
