import { declineEvent } from './eventPlan.test-helper';
import { describe, expect, it } from 'vitest';
import { assumptions, demoSeed } from './assumptions';
import type { Assumptions } from './assumptions';
import { settleQuarter } from './finance';
import { advanceQuarter, createGame, forecast } from './game';
import type { GameState, QuarterPlan } from './game';
import { createDraws, createRng } from './rng';

const planFor = (state: GameState, boostPipeline = false): QuarterPlan => ({
  gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline, ...declineEvent(state.pendingEvent),
});

const legacyConfig = { ...assumptions, strategicEvents: false };

function step(state: GameState, boost = false, config: Assumptions = legacyConfig) {
  const turn = advanceQuarter(state, planFor(state, boost), config);
  if ('error' in turn) throw new Error(turn.error);
  return turn;
}

describe('seeded quarter loop', () => {
  it('starts with the fixed NA enterprise setup and prepared pipeline', () => {
    const state = createGame(demoSeed);
    expect(state).toMatchObject({
      completedQuarter: 0, arr: 500_000_000, cash: 2_000_000_000,
      phase: 'playing', lastResult: null,
    });
    expect(assumptions).toMatchObject({ reps: 3, headcount: 5 });
    expect(state.opportunities.filter(({ eligibleQuarter }) => eligibleQuarter === 1)).toHaveLength(15);
    expect(state.opportunities.filter(({ eligibleQuarter }) => eligibleQuarter === 2)).toHaveLength(12);
  });

  it('replays matching sequences and diverges under another seed', () => {
    const play = (seed: number) => [true, false, false, true, false].reduce(
      (state, boost) => step(state, boost).state, createGame(seed, legacyConfig),
    );
    expect(play(demoSeed)).toEqual(play(demoSeed));
    expect(play(demoSeed).opportunities).not.toEqual(play(demoSeed + 1).opportunities);
  });

  it('uses versioned nonzero streams without mutating the input RNG', () => {
    const rng = createRng(0);
    expect(rng.algorithm).toBe('xorshift32-v1');
    expect(Object.values(rng.streams)).not.toContain(0);
    const fixture = { ...rng, streams: { ...rng.streams, market: 1 } };
    const { draw, state } = createDraws(fixture);
    expect(draw('market')).toBe(270369 / 2 ** 32);
    expect(draw('market')).toBe(67634689 / 2 ** 32);
    expect(state.streams.pipeline).toBe(fixture.streams.pipeline);
    expect(fixture.streams.market).toBe(1);
  });

  it('forecasts without consuming randomness and charges a one-turn boost once', () => {
    const opening = createGame(demoSeed, legacyConfig);
    const original = structuredClone(opening);
    const plain = forecast(opening, planFor(opening), legacyConfig);
    const boosted = forecast(opening, planFor(opening, true), legacyConfig);
    expect(boosted?.base.newArr).toBe(plain?.base.newArr);
    expect(boosted!.base.generated).toBeGreaterThan(plain!.base.generated);
    expect(plain!.base.endCash - boosted!.base.endCash).toBe(25_000_000);
    expect(boosted?.generatedEligibleQuarter).toBe(3);
    expect(opening).toEqual(original);

    const paid = step(opening, true);
    const unpaid = step(original);
    expect(paid.result.closedWon).toBe(unpaid.result.closedWon);
    expect(paid.result.generated).toBeGreaterThan(unpaid.result.generated);
    expect(paid.result.ledger.filter(({ source }) => source === 'campaign')).toEqual([
      { ledger: 'cash', source: 'campaign', cents: -25_000_000 },
    ]);
    const next = step(paid.state);
    expect(next.result.ledger.some(({ source }) => source === 'campaign')).toBe(false);
    expect(step(next.state).result.eligibleDeals).toBe(paid.result.generated);
    expect(opening).toEqual(original);
  });

  it('rejects stale, skipped-quarter and wrong-run plans', () => {
    const opening = createGame(demoSeed);
    const plan = planFor(opening, true);
    const { state } = step(opening);
    expect(advanceQuarter(state, plan)).toHaveProperty('error');
    expect(advanceQuarter(opening, { ...plan, targetQuarter: 2 })).toHaveProperty('error');
    expect(advanceQuarter(createGame(demoSeed + 1), plan)).toHaveProperty('error');
    expect(forecast(state, plan)).toBeNull();
  });

  it('wins or misses only at Q20 and refuses further turns', () => {
    const run = (config: typeof assumptions) => {
      let state = createGame(demoSeed, config);
      for (let quarter = 1; quarter <= 20; quarter++) {
        expect(state.phase).toBe('playing');
        state = step(state, false, config).state;
        expect(state.completedQuarter).toBe(quarter);
      }
      expect(advanceQuarter(state, planFor(state), config)).toHaveProperty('error');
      return state;
    };
    const solventConfig = { ...assumptions, openingCash: 10 * assumptions.openingCash };
    expect(run({ ...solventConfig, targetArr: 1 }).phase).toBe('won');
    expect(run(solventConfig).phase).toBe('missed-target');
  });

  it('ends immediately at zero cash, even at target ARR', () => {
    const config = { ...legacyConfig, openingArr: assumptions.targetArr, coreCost: 5_000_000_000 };
    const opening = createGame(demoSeed, config);
    const { result } = step(opening, true, config);
    const exact = { ...opening, cash: result.netBurn };
    const terminal = step(exact, true, config);
    expect(terminal.state).toMatchObject({ cash: 0, completedQuarter: 1, phase: 'bankrupt' });
    expect(advanceQuarter(terminal.state, planFor(terminal.state), config)).toHaveProperty('error');
  });
});

describe('ledger separation', () => {
  it('reconciles every quarter and bills each returning account on its renewal turn', () => {
    let state = createGame(demoSeed);
    for (let quarter = 1; quarter <= 8; quarter++) {
      const next = step(state);
      const { result } = next;
      const sum = (ledger: 'arr' | 'booking' | 'cash') =>
        result.ledger.filter((entry) => entry.ledger === ledger).reduce((total, entry) => total + entry.cents, 0);
      expect(result.review?.renewals.map(({ accountId }) => accountId))
        .toEqual(state.customers.filter(({ dueQuarter }) => dueQuarter === quarter).map(({ id }) => id));
      expect(result.renewalBookings).toBe(result.review!.renewals.reduce((total, renewal) => total + renewal.afterArr, 0));
      expect(result.endArr).toBe(state.arr + sum('arr'));
      expect(result.endCash).toBe(state.cash + sum('cash'));
      expect(result.bookings).toBe(sum('booking'));
      expect(result.collections).toBe(result.newBookings + result.renewalBookings);
      expect(next.state.customers.reduce((sum, customer) => sum + customer.arr, 0)).toBe(result.endArr);
      state = next.state;
    }
  });

  it('reproduces the documented worked Q1 financials with controlled movements', () => {
    const result = settleQuarter({
      openingArr: 500_000_000, openingCash: 2_000_000_000, newArr: 75_000_000,
      dueArr: 125_000_000, expansion: 5_000_000, contraction: 2_500_000,
      churn: 25_000_000, campaignCost: 0,
    }, assumptions);
    expect(result).toMatchObject({
      endArr: 552_500_000, growth: 0.105, nrr: 0.955, grr: 0.945,
      newBookings: 75_000_000, renewalBookings: 102_500_000,
      bookings: 177_500_000, collections: 177_500_000, netBurn: 196_232_500,
      endCash: 1_803_767_500,
    });
    expect(result.ledger).toContainEqual({ ledger: 'arr', source: 'churn', cents: -25_000_000 });
    expect(result.ledger).toContainEqual({ ledger: 'cash', source: 'acquisition', cents: -48_750_000 });
    expect(result.ledger.filter(({ source }) => source === 'collection')).toHaveLength(1);
  });
});
