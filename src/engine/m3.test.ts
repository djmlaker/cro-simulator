import { declineEvent } from './eventPlan.test-helper';
import { expect, it } from 'vitest';
import { demoSeed } from './assumptions';
import { advanceQuarter, createGame, forecast } from './game';
import { createDraws } from './rng';

it('resolves the documented Q1 from controlled deal and renewal draws and preserves the chosen forecast', () => {
  const opening = createGame(demoSeed);
  const plan = { gameId: opening.gameId, targetQuarter: 1, boostPipeline: false, ...declineEvent(opening.pendingEvent) };
  const preview = forecast(opening, plan);
  const { state: rng } = createDraws(opening.rng);
  const renewals = [0.90, 0.90, 0.25, 0.10, 0.01].flatMap((outcome) => [0.5, outcome]);
  let dealCount = 0;
  const turn = advanceQuarter(opening, plan, undefined, {
    state: rng,
    draw: (stream) => stream === 'retention' ? renewals.shift() ?? 0.5
      : stream === 'deals' ? dealCount++ < 3 ? 0.1 : 0.9 : 0.5,
  });
  if ('error' in turn) throw new Error(turn.error);
  const { result, state } = turn;
  expect(opening.customers).toHaveLength(20);
  expect(result).toMatchObject({
    newArr: 75_000_000, endArr: 552_500_000, nrr: 0.955, grr: 0.945, renewalBookings: 102_500_000,
    collections: 177_500_000, netBurn: 196_232_500, endCash: 1_803_767_500, generated: 18,
    review: { planForecast: preview, goals: { arr: 550_000_000, burn: 200_000_000, retention: 0.97 }, confidence: 70 },
  });
  expect(result.review!.renewals.map(({ outcome }) => outcome)).toEqual(['flat', 'flat', 'expanded', 'contracted', 'churned']);
  expect(result.ledger.filter(({ ledger }) => ledger === 'arr')).toEqual([
    { ledger: 'arr', source: 'new', cents: 75_000_000 },
    { ledger: 'arr', source: 'expansion', cents: 5_000_000 },
    { ledger: 'arr', source: 'contraction', cents: -2_500_000 },
    { ledger: 'arr', source: 'churn', cents: -25_000_000 },
  ]);
  expect(state.customers.filter(({ dueQuarter }) => dueQuarter === 5)).toHaveLength(7);
  expect(state.customers.filter(({ dueQuarter }) => dueQuarter === null)).toHaveLength(1);
  expect(state.customers.find(({ id }) => id === 'deal-1')?.adoption).toBe(0.65);
  expect(result.review!.paid).toEqual(result.review!.issued);
  expect(state.pendingCollections).toHaveLength(0);
  expect(state.history[0]).toEqual(result);
});
