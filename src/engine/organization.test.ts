import { declineEvent } from './eventPlan.test-helper';
import { expect, it } from 'vitest';
import { assumptions, demoSeed } from './assumptions';
import { eventId } from './events';
import { advanceQuarter, createGame, forecast } from './game';
import { organization } from './organization';
import { benchmark, preparePersonnel } from './people';
import type { Employee, PersonnelAction } from './people';
import { createDraws } from './rng';

function fixture() {
  const game = createGame(demoSeed);
  const leader = (id: number, role: Employee['role'], coaching: number): Employee => ({
    ...game.employees[0], id, name: role, role, attributes: { ...game.employees[0].attributes, coaching }, comp: benchmark(role),
  });
  return { ...game, employees: [...game.employees, leader(9, 'FrontlineManager', 0.9), leader(10, 'RegionalVP', 0.75)] };
}

const plan = (game: ReturnType<typeof fixture>, actions: PersonnelAction[] = []) =>
  ({ gameId: game.gameId, targetQuarter: 1, boostPipeline: false, actions, ...declineEvent(game.pendingEvent) });
const delegation: PersonnelAction[] = [
  { kind: 'report', id: 9, managerId: 10 },
  ...[0, 1, 2].map((id): PersonnelAction => ({ kind: 'report', id, managerId: 9 })),
];

it('rejects new reports to a manager accepting departure but still repairs their existing reports', () => {
  const game = fixture();
  const state = { ...game, pendingEvent: { kind: 'attrition' as const, quarter: 1, subject: 9 },
    employees: game.employees.map((employee) => employee.id === 1 ? { ...employee, managerId: 9 } : employee) };
  const choice = { eventId: eventId(1, 'attrition'), optionId: 'decline' as const };
  const queued = { ...plan(state, [{ kind: 'report', id: 0, managerId: 9 }]), eventChoice: choice };
  expect(forecast(state, queued)).toBeNull();
  expect(advanceQuarter(state, queued)).toEqual({ error: 'Remove or redirect queued reporting changes to the departing manager.' });
  expect(forecast(state, { ...queued, eventChoice: { ...choice, optionId: 'respond' } })).not.toBeNull();
  const next = advanceQuarter(state, { ...queued, actions: [] }, assumptions, {
    state: createDraws(state.rng).state, draw: () => 0.5,
  });
  if ('error' in next) throw new Error(next.error);
  expect(next.state.employees.find(({ id }) => id === 9)).toBeUndefined();
  expect(next.state.employees.find(({ id }) => id === 1)?.managerId).toBe('player');
  expect(next.result.leadership?.reparented).toBe(1);
});

it('authorizes role-appropriate reporting changes but rejects self-management, cycles, and non-leaders', () => {
  const game = fixture();
  const prepare = (actions: PersonnelAction[]) => preparePersonnel(game.employees, game.candidates, actions, 1);
  expect(prepare([{ kind: 'report', id: 9, managerId: 9 }])).toHaveProperty('error', 'An employee cannot manage themselves.');
  expect(prepare([...delegation, { kind: 'report', id: 10, managerId: 9 }])).toHaveProperty('error', 'This reporting edit creates a cycle.');
  expect(prepare([{ kind: 'report', id: 0, managerId: 1 }])).toHaveProperty('error', 'Individual contributors report to the CRO or a frontline manager.');
  expect(prepare([{ kind: 'report', id: 0, managerId: 99 }])).toHaveProperty('error', 'The selected manager is not on the roster.');
  const result = prepare(delegation);
  if ('error' in result) throw new Error(result.error);
  const org = organization(result.employees, 1);
  expect(org.leaders.get('player')?.children.map(({ id }) => id)).toEqual([3, 4, 10]);
  expect(org.leaders.get(10)?.children.map(({ id }) => id)).toEqual([9]);
  expect(org.leaders.get(9)?.children.map(({ id }) => id)).toEqual([0, 1, 2]);
});

it('applies ramp and spans to coaching, and changes forecast, realized wins and morale under controlled draws', () => {
  const game = fixture();
  const before = organization(game.employees, 1);
  expect(before.leaders.get('player')?.coaching).toBeCloseTo(0.65 * 5 / 7);
  expect(before.leaders.get(9)?.span).toBe(7);
  expect(before.leaders.get(10)?.span).toBe(6);
  const prepared = preparePersonnel(game.employees, game.candidates, delegation, 1);
  if ('error' in prepared) throw new Error(prepared.error);
  const ramping = prepared.employees.map((employee) => employee.id === 9 ? { ...employee, roleStartQuarter: 1 } : employee);
  const org = organization(ramping, 1);
  expect(org.coachingFor(ramping[0]).coaching).toBeCloseTo(0.8 * 0.9 * 0.5 + 0.2 * 0.75);
  const overloaded = forecast(game, plan(game))!;
  const delegated = forecast(game, plan(game, delegation))!;
  expect(overloaded.aeCoaching).toBeCloseTo(0.65 * 5 / 7);
  expect(delegated.aeCoaching).toBeCloseTo(0.8 * 0.9 + 0.2 * 0.75);
  expect(delegated.base.winProbability! - overloaded.base.winProbability!)
    .toBeCloseTo(0.10 * (0.8 * 0.9 + 0.2 * 0.75 - 0.65 * 5 / 7));
  const turn = (actions: PersonnelAction[]) => advanceQuarter(game, plan(game, actions), assumptions, {
    state: createDraws(game.rng).state, draw: (stream) => stream === 'deals' ? 0.30 : stream === 'people' ? 0.99 : 0.5,
  });
  const direct = turn([]);
  const healthy = turn(delegation);
  if ('error' in direct || 'error' in healthy) throw new Error('Expected both plans to resolve');
  expect(direct.result.closedWon).toBe(0);
  expect(healthy.result.closedWon).toBe(15);
  expect(healthy.state.employees[0].morale).toBeGreaterThan(direct.state.employees[0].morale);
  expect(healthy.result.leadership).toMatchObject({ croReports: 3, overloadedLeaders: 0, reparented: 0 });
  expect(healthy.result.endCash).toBe(healthy.result.openingCash + healthy.result.collections - healthy.result.outflows);
});

it('shows lower effective AE coaching and win odds when delegating to a ramping leader despite freeing CRO capacity', () => {
  const initial = fixture();
  const game = { ...initial, employees: initial.employees.map((employee) => employee.id === 9
    ? { ...employee, roleStartQuarter: 1, attributes: { ...employee.attributes, coaching: 0.5 } } : employee) };
  const direct = forecast(game, plan(game))!;
  const delegated = forecast(game, plan(game, delegation))!;
  expect(delegated.croReports).toBeLessThan(direct.croReports);
  expect(delegated.aeCoaching).toBeCloseTo(0.8 * 0.5 * 0.5 + 0.2 * 0.75);
  expect(delegated.aeCoaching!).toBeLessThan(direct.aeCoaching!);
  expect(delegated.base.winProbability!).toBeLessThan(direct.base.winProbability!);
});

it('reparents on dismissal or voluntary departure and accepts an explicit replacement after dismissal', () => {
  const game = fixture();
  const prepared = preparePersonnel(game.employees, game.candidates, delegation, 1);
  if ('error' in prepared) throw new Error(prepared.error);
  const dismissed = preparePersonnel(prepared.employees, game.candidates, [{ kind: 'fire', id: 9 }], 1);
  if ('error' in dismissed) throw new Error(dismissed.error);
  expect(dismissed.reparented).toBe(3);
  expect(dismissed.employees.slice(0, 3).map(({ managerId }) => managerId)).toEqual(['player', 'player', 'player']);
  const resigned = { ...game, employees: prepared.employees };
  let drawIndex = 0;
  const result = advanceQuarter(resigned, plan(resigned), assumptions, { state: createDraws(game.rng).state,
    draw: (stream) => stream === 'people' ? (drawIndex++ === 5 ? 0 : 0.99) : 0.5,
  });
  if ('error' in result) throw new Error(result.error);
  expect(result.state.employees.find(({ id }) => id === 9)).toBeUndefined();
  expect(result.state.employees.slice(0, 3).map(({ managerId }) => managerId)).toEqual(['player', 'player', 'player']);
  expect(result.result.leadership?.reparented).toBe(3);
  const withoutVp = preparePersonnel(prepared.employees, game.candidates, [{ kind: 'fire', id: 10 }], 1);
  if ('error' in withoutVp) throw new Error(withoutVp.error);
  expect(withoutVp.reparented).toBe(1);
  expect(withoutVp.employees.find(({ id }) => id === 9)?.managerId).toBe('player');
  expect(withoutVp.employees[0].managerId).toBe(9);
  const candidate = game.candidates.find(({ role }) => role === 'FrontlineManager')!;
  const replacement = preparePersonnel(prepared.employees, game.candidates, [
    { kind: 'fire', id: 9 }, { kind: 'hire', id: candidate.id, comp: candidate.expectedComp },
    { kind: 'report', id: 0, managerId: candidate.id },
  ], 1);
  if ('error' in replacement) throw new Error(replacement.error);
  expect(replacement.employees[0].managerId).toBe(candidate.id);
});
