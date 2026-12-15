import { expect, it } from 'vitest';
import { assumptions, demoSeed } from './assumptions';
import { confidenceOf, eventId, offerAmount, selectEvent } from './events';
import type { EventChoice, StrategicEvent } from './events';
import { advanceQuarter, createGame, forecast } from './game';
import type { GameState, QuarterPlan } from './game';
import { createDraws } from './rng';

const withoutEvent = (state: GameState) => ({ ...state, pendingEvent: null });
const withEvent = (state: GameState, pendingEvent: StrategicEvent) => ({ ...state, pendingEvent });
function plan(state: GameState, optionId: EventChoice['optionId'] = 'decline'): QuarterPlan {
  const targetQuarter = state.completedQuarter + 1;
  return { gameId: state.gameId, targetQuarter, ...(state.pendingEvent &&
    { eventChoice: { eventId: eventId(targetQuarter, state.pendingEvent.kind), optionId } }) };
}
function close(state: GameState, optionId?: EventChoice['optionId'], deals = 0.99) {
  const next = advanceQuarter(state, plan(state, optionId), undefined, {
    state: createDraws(state.rng).state,
    draw: (stream) => stream === 'deals' ? deals : stream === 'market' ? 0.5 : 0.99,
  });
  if ('error' in next) throw new Error(next.error);
  return next;
}
const preview = (state: GameState, optionId?: EventChoice['optionId']) => forecast(state, plan(state, optionId))!;

it('selects at most one weighted eligible event using the separate seeded stream', () => {
  expect(createGame(2110).pendingEvent).toEqual({ quarter: 1, kind: 'competition' });
  expect(createGame(2110)).toEqual(createGame(2110));
  expect(createGame(demoSeed).pendingEvent?.kind).toBe('escalation');
  const opening = createGame(demoSeed);
  expect(selectEvent(opening, () => 0.7, assumptions.horizon)).toBeNull();
  const q2 = close(withoutEvent(opening)).state;
  const state = { ...q2, cash: 2_000_000_000, lastResult: null };
  const pick = (roll: number, source = state) => {
    const values = [0.69, roll];
    return selectEvent(source, () => values.shift()!, assumptions.horizon);
  };
  expect([0.01, 0.17, 0.30, 0.46, 0.62, 0.74, 0.90].map((roll) => pick(roll)?.kind))
    .toEqual(['competition', 'attrition', 'major-deal', 'escalation', 'fundraising', 'product', 'board']);
  const empty = { ...state, employees: [], customers: [], opportunities: [] };
  expect(pick(0.30, empty)?.kind).toBe('fundraising');
  expect(pick(0.50, empty)?.kind).toBe('product');
  expect(pick(0.9, { ...state, phase: 'bankrupt' })).toBeNull();
});

it('rejects stale options, retired boosts and targets that personnel actions make ineligible', () => {
  const opening = createGame(demoSeed);
  const deal = opening.opportunities[0];
  const state = withEvent(opening, { quarter: 1, kind: 'major-deal', subject: deal.id });
  const response = plan(state, 'respond');
  expect(advanceQuarter(state, { ...response, eventChoice: { eventId: '2:major-deal', optionId: 'respond' } })).toHaveProperty('error');
  expect(advanceQuarter(state, { ...response, boostPipeline: true })).toHaveProperty('error', expect.stringContaining('retired'));
  const actions = state.employees.filter(({ role }) => role === 'AE').map(({ id }) => ({ kind: 'fire' as const, id }));
  expect(advanceQuarter(state, { ...response, actions })).toHaveProperty('error', expect.stringContaining('eligible owner'));
  expect(forecast(state, { ...response, actions })).toBeNull();
});

it('requires explicit responses before recording any event or applying refusal effects', () => {
  const opening = createGame(demoSeed);
  for (const event of [{ quarter: 1, kind: 'attrition', subject: opening.employees[0].id }, { quarter: 1, kind: 'board' }] as const) {
    const state = withEvent(opening, event);
    const noChoice = plan(withoutEvent(state));
    const snapshot = structuredClone(state);
    expect(advanceQuarter(state, noChoice)).toEqual({ error: 'Choose a response to the strategic event before advancing.' });
    expect(forecast(state, noChoice)).toEqual(forecast(withoutEvent(state), noChoice));
    expect(state).toEqual(snapshot);
    expect(close(state).result.event?.option).toBe('decline');
  }
});

it('charges competition once and applies win probability for exactly two turns', () => {
  const state = withEvent(createGame(demoSeed), { quarter: 1, kind: 'competition' });
  const before = structuredClone(state);
  expect(preview(state, 'respond').base.winProbability! - preview(state).base.winProbability!).toBeCloseTo(0.04);
  const funded = close(state, 'respond');
  const refused = close(state);
  expect(refused.result.event?.option).toBe('decline');
  expect(refused.result.ledger).toEqual(close(withoutEvent(state)).result.ledger);
  expect(funded.result.ledger.filter(({ source }) => source === 'event')).toEqual([{ ledger: 'cash', source: 'event', cents: -30_000_000 }]);
  const next = withoutEvent(funded.state);
  expect(preview(next).base.winProbability! - preview({ ...next, initiatives: [] }).base.winProbability!).toBeCloseTo(0.04);
  const q2 = close(next);
  expect(q2.result.eventCost).toBe(0);
  const q3 = withoutEvent(q2.state);
  expect(preview(q3)).toEqual(preview({ ...q3, initiatives: [] }));
  expect(close(q3).state.initiatives).toEqual([]);
  expect(state).toEqual(before);
});

it('starts product pipeline uplift next quarter and expires it after two quarters', () => {
  const state = withEvent(createGame(demoSeed), { quarter: 1, kind: 'product' });
  expect(preview(state, 'respond').base.generated).toBe(preview(state).base.generated);
  const first = close(state, 'respond');
  expect(first.result.netBurn - close(state).result.netBurn).toBe(50_000_000);
  let next = withoutEvent(first.state);
  for (const multiplier of [1.1, 1.1, 1]) {
    expect(preview(next).base.generated).toBeCloseTo(multiplier * preview({ ...next, initiatives: [] }).base.generated);
    next = withoutEvent(close(next).state);
  }
  expect(next.initiatives).toEqual([]);
});

it('offers product acceleration only while its first uplift fits in the run', () => {
  const opening = createGame(demoSeed);
  const eventFor = (quarter: number) => {
    const rolls = [0.5, 0.84];
    return selectEvent({ ...opening, completedQuarter: quarter - 1 }, () => rolls.shift()!, assumptions.horizon);
  };
  expect(eventFor(19)?.kind).toBe('product');
  expect(eventFor(20)?.kind).toBe('board');
  const obsolete = withEvent({ ...opening, completedQuarter: 19 }, { kind: 'product', quarter: 20 });
  expect(forecast(obsolete, plan(obsolete, 'respond'))).toBeNull();
  expect(advanceQuarter(obsolete, plan(obsolete, 'respond'))).toEqual({ error: 'The accelerated release would arrive after the final quarter.' });
});

it('targets only the featured deal with the price and win changes', () => {
  const opening = createGame(demoSeed);
  const deal = opening.opportunities[0];
  const state = withEvent(opening, { quarter: 1, kind: 'major-deal', subject: deal.id });
  const projected = preview(state, 'respond');
  expect(projected.base.winProbability! - preview(state).base.winProbability!).toBeCloseTo(0.12 / projected.eligibleDeals);
  const plain = close(state, 'decline', 0).result.review!.deals;
  const offered = close(state, 'respond', 0).result.review!.deals;
  expect(offered[0].pricedArr).toBe(Math.round(plain[0].pricedArr * 0.9));
  expect(offered.slice(1)).toEqual(plain.slice(1));
});

it('applies adoption to only the active escalation target once', () => {
  const opening = createGame(demoSeed);
  const subject = opening.customers.find(({ dueQuarter }) => dueQuarter === 2)!.id;
  const state = withEvent(opening, { quarter: 1, kind: 'escalation', subject });
  const response = close(state, 'respond');
  const plain = close(state);
  const target = (game: GameState) => game.customers.find(({ id }) => id === subject)!;
  expect(target(response.state).adoption - target(plain.state).adoption).toBeCloseTo(0.12);
  expect(response.state.customers.filter(({ id }) => id !== subject)).toEqual(plain.state.customers.filter(({ id }) => id !== subject));
  expect(response.result.netBurn - plain.result.netBurn).toBe(15_000_000);
  expect(response.state.initiatives).toEqual([]);
});

it('pays a targeted morale bonus once or resolves an immediate non-severance departure', () => {
  const opening = createGame(demoSeed);
  const employee = opening.employees[0];
  const state = withEvent(opening, { quarter: 1, kind: 'attrition', subject: employee.id });
  const paid = close(state, 'respond');
  const noEvent = close(withoutEvent(state));
  expect(paid.state.employees[0].morale - noEvent.state.employees[0].morale).toBeCloseTo(0.15);
  expect(paid.result.eventCost).toBe(10_000_000);
  expect(paid.state.initiatives).toEqual([]);
  const departed = close(state);
  expect(departed.state.employees.some(({ id }) => id === employee.id)).toBe(false);
  expect(departed.result.personnel?.departures).toContain(employee.name);
  expect(departed.result.ledger.some(({ source }) => source === 'severance')).toBe(false);
});

it('updates and clamps board confidence and prioritizes pressure instead of routine events', () => {
  const opening = createGame(demoSeed);
  expect(confidenceOf(opening)).toBe(65);
  const state = withEvent(opening, { quarter: 1, kind: 'board' });
  const accepted = close(state, 'respond');
  const declined = close(state);
  const normal = close(withoutEvent(state));
  const { goals } = normal.result.review!;
  expect(goals).toMatchObject({ arr: 550_000_000, burn: 200_000_000 });
  expect(normal.result.review!.confidence).toBe(65 + (normal.result.endArr >= goals.arr ? 4 : -6)
    + (normal.result.netBurn <= goals.burn ? 4 : -6)
    + (normal.result.nrr! >= 1 ? 3 : normal.result.nrr! < 0.97 ? -3 : 0));
  expect(confidenceOf(accepted.state)).toBe(confidenceOf(normal.state) + 5);
  expect(confidenceOf(declined.state)).toBe(confidenceOf(normal.state) - 5);
  const q2 = withoutEvent(accepted.state);
  expect(preview(q2).base.generated).toBeCloseTo(0.9 * preview({ ...q2, initiatives: [] }).base.generated);
  const q3 = withoutEvent(close(q2).state);
  expect(preview(q3)).toEqual(preview({ ...q3, initiatives: [] }));
  const withConfidence = (confidence: number) => ({ ...q2, cash: 100_000_000_000,
    lastResult: { ...accepted.result, review: { ...accepted.result.review!, confidence } } });
  expect(selectEvent(withConfidence(44), () => 0.99, assumptions.horizon)?.kind).toBe('board');
  const low = close(withEvent(withConfidence(0), { kind: 'board', quarter: 2 }));
  expect(confidenceOf(low.state)).toBe(0);
  expect(low.state.phase).toBe('playing');
});

it('offers confidence tiers six turns apart and posts financing once before bankruptcy', () => {
  expect([34, 35, 64, 65].map((confidence) => offerAmount(confidence, 2, undefined)))
    .toEqual([0, 1_500_000_000, 1_500_000_000, 2_500_000_000]);
  expect(offerAmount(99, 1, undefined)).toBe(0);
  expect(offerAmount(99, 7, 2)).toBe(0);
  expect(offerAmount(99, 8, 2)).toBe(2_500_000_000);
  const first = close(withoutEvent(createGame(demoSeed)), 'decline', 0);
  const state = { ...first.state, cash: 1, lastResult: { ...first.result, netBurn: 100_000_000 } };
  const pending = selectEvent(state, () => 0.99, assumptions.horizon);
  expect(pending?.kind).toBe('fundraising');
  const offering = { ...state, pendingEvent: pending };
  const refuse = close(offering);
  const rescue = close(offering, 'respond');
  const cash = rescue.result.financing!;
  expect(refuse.result.financing).toBe(0);
  expect(refuse.state.phase).toBe('bankrupt');
  expect(rescue.state.phase).toBe('playing');
  expect(rescue.result).toMatchObject({ endArr: refuse.result.endArr, bookings: refuse.result.bookings, netBurn: refuse.result.netBurn });
  expect(rescue.result.endCash).toBe(refuse.result.endCash + cash);
  expect(rescue.result.ledger.filter(({ source }) => source === 'financing')).toEqual([{ ledger: 'cash', source: 'financing', cents: cash }]);
  expect(selectEvent({ ...rescue.state, cash: 1 }, () => 0.99, assumptions.horizon)?.kind).toBe('board');
  expect(close(withoutEvent(rescue.state)).result.financing).toBe(0);
});
