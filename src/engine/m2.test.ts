import { declineEvent } from './eventPlan.test-helper';
import { describe, expect, it } from 'vitest';
import { assumptions, demoSeed } from './assumptions';
import { defaultCompany, defaultDraft, salesAssumptions, validateSetup } from './company';
import type { Company } from './company';
import { dashboardChartData, dashboardHistory } from './dashboard';
import { advanceQuarter, createGame, forecast } from './game';
import type { GameState } from './game';

function plan(game: GameState) {
  return { gameId: game.gameId, targetQuarter: game.completedQuarter + 1, boostPipeline: false, ...declineEvent(game.pendingEvent) };
}
function advance(game: GameState) {
  const turn = advanceQuarter(game, plan(game));
  if ('error' in turn) throw new Error(turn.error);
  return turn;
}
const newGame = (settings: Partial<Company> = {}) => createGame(demoSeed, assumptions, { ...defaultCompany, ...settings });

describe('company creation', () => {
  it('normalizes the name and validates choices and a uint32 seed', () => {
    const draft = { ...defaultDraft, name: '  Juniper AI  ', seed: '4294967295' };
    expect(validateSetup(draft)).toEqual({ company: { ...defaultCompany, name: 'Juniper AI' }, seed: 0xffffffff });
    for (const invalid of [
      { name: ' ' }, { name: 'x'.repeat(61) }, { seed: '4294967296' }, { seed: '-1' },
      { seed: '1.1' }, { focusKind: 'geographic', focusValue: 'enterprise' }, { category: 'constructor' },
      { pricing: 'free' },
    ]) expect(validateSetup({ ...draft, ...invalid })).toHaveProperty('error');
  });

  it('changes category and focus assumptions without changing the opening fixture', () => {
    const base = newGame();
    const governance = newGame({ category: 'ai-governance' });
    const copilot = newGame({ category: 'vertical-copilot', focus: { kind: 'vertical', vertical: 'healthcare' } });
    for (const game of [governance, copilot, newGame({ pricing: 'usage-commit', focus: { kind: 'geographic', region: 'APAC' } })]) {
      expect(game.arr).toBe(base.arr);
      expect(game.cash).toBe(base.cash);
      expect(game.customers).toEqual(base.customers);
      expect(game.opportunities).toEqual(base.opportunities);
    }
    expect(forecast(governance, plan(governance))!.base.newArr).toBeGreaterThan(forecast(base, plan(base))!.base.newArr);
    expect(forecast(governance, plan(governance))!.base.generated).toBeLessThan(forecast(base, plan(base))!.base.generated);
    expect(salesAssumptions(copilot.company).category.adoption).toBe(0.025);
    expect(salesAssumptions(copilot.company).focusMultiplier).toBeCloseTo((1.15 + 2 * 0.90) / 3);
    for (const region of ['NA', 'EMEA', 'APAC'] as const) {
      expect(salesAssumptions(newGame({ focus: { kind: 'geographic', region } }).company).focusMultiplier)
        .toBe(region === 'NA' ? 1.15 : 0.90);
    }
    const midmarket = newGame({ focus: { kind: 'segment', segment: 'midmarket' } });
    const strategic = newGame({ focus: { kind: 'segment', segment: 'strategic' } });
    expect(advance(midmarket).result.generatedEligibleQuarter).toBe(2);
    expect(advance(strategic).result.generatedEligibleQuarter).toBe(4);
  });

  it('prices new pipeline and collects committed usage bookings in the next quarter once', () => {
    const seat = advance(newGame());
    const platform = advance(newGame({ pricing: 'platform' }));
    const usage = advance(newGame({ pricing: 'usage-commit' }));
    expect(platform.result.newArr).toBeCloseTo(seat.result.newArr * 1.10, -1);
    expect(usage.result.newArr).toBeCloseTo(seat.result.newArr * 1.15, -1);
    expect(seat.result.bookings).toBe(seat.result.collections);
    expect(usage.result.renewalBookings).toBe(seat.result.renewalBookings);
    expect(usage.result.collections).toBe(0);
    const next = advance(usage.state);
    expect(next.result.collections).toBe(usage.result.bookings);
    expect(advance(next.state).result.collections).toBe(next.result.bookings);
  });
});

it('derives opening, comparison and chart metrics from a single snapshot series', () => {
  const first = advance(newGame());
  const second = advance(first.state);
  const rows = dashboardHistory(second.state);
  expect(rows.map((row) => row.quarter)).toEqual([0, 1, 2]);
  expect(rows[0]).toMatchObject({ arr: 500_000_000, cash: 2_000_000_000, valuation: 2_500_000_000, burn: null });
  expect(rows[2]).toMatchObject({
    arr: second.result.endArr, cash: second.result.endCash, growth: second.result.growth,
    newBookings: second.result.newBookings, nrr: second.result.nrr, grr: second.result.grr,
    churn: Math.abs(second.result.ledger.find(({ source }) => source === 'churn')?.cents ?? 0),
    expansion: second.result.ledger.find(({ source }) => source === 'expansion')?.cents ?? 0,
  });
  expect(rows[2].valuation).toBeGreaterThanOrEqual(2 * rows[2].arr);
  expect(rows[2].valuation).toBeLessThanOrEqual(15 * rows[2].arr);
  expect(dashboardChartData(rows)).toEqual(rows.map(({ quarter, arr, cash }) => ({ quarter, arr, cash })));
  expect(dashboardChartData([rows[0], rows[2]])[1]).toEqual({ quarter: 1, arr: null, cash: null });
});
