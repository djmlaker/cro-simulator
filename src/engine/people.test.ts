import { declineEvent } from './eventPlan.test-helper';
import { expect, it } from 'vitest';
import { assumptions } from './assumptions';
import { advanceQuarter, createGame, forecast } from './game';
import type { GameState } from './game';
import { benchmark, personnelEffects, preparePersonnel, ramp, roles } from './people';
import type { PersonnelAction } from './people';
import { createDraws } from './rng';

const plan = (state: GameState, actions: PersonnelAction[] = []) => ({
  gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline: false, actions, ...declineEvent(state.pendingEvent),
});
function close(state: GameState, actions: PersonnelAction[] = [], peopleRoll = 0.99) {
  const { state: rng, draw } = createDraws(state.rng);
  const result = advanceQuarter(state, plan(state, actions), assumptions, {
    state: rng, draw: (stream) => stream === 'people' ? peopleRoll : draw(stream),
  });
  if ('error' in result) throw new Error(result.error);
  return result;
}

it('replays the seeded marketplace across turns without consuming RNG during preview', () => {
  const first = createGame(2025);
  expect(first.candidates).toEqual(createGame(2025).candidates);
  expect(first.candidates).not.toEqual(createGame(2026).candidates);
  for (const [role, entry] of Object.entries(roles)) {
    expect(first.candidates.filter((candidate) => candidate.role === role)).toHaveLength(entry[4]);
  }
  const snapshot = structuredClone(first);
  forecast(first, plan(first));
  expect(first).toEqual(snapshot);
  expect(close(first).state.candidates).toEqual(close(snapshot).state.candidates);
  expect(close(first).state.candidates.every(({ availableThrough }) => availableThrough === 2)).toBe(true);
});

it('rejects expired and underpaid offers and invalid promotions in preview and resolution', () => {
  const first = createGame(2025);
  const candidate = first.candidates[0];
  const second = close(first).state;
  expect(advanceQuarter(second, plan(second, [{ kind: 'hire', id: candidate.id, comp: candidate.expectedComp }])))
    .toHaveProperty('error', 'This candidate is unavailable or expired.');
  const low: PersonnelAction = { kind: 'hire', id: candidate.id, comp: { baseAnnual: 1, variableAnnual: 0 } };
  expect(forecast(first, plan(first, [low]))).toBeNull();
  expect(advanceQuarter(first, plan(first, [low]))).toHaveProperty('error', 'Offer at least 90% of expected total compensation.');
  for (const id of [0, 3]) {
    expect(advanceQuarter(first, plan(first, [{ kind: 'promote', id, comp: benchmark('CSM') }])))
      .toHaveProperty('error', 'This promotion is not available or reduces total pay.');
  }
});

it('charges hires, raise and severance once, transfers pipeline, and feeds ramp and morale into capacity', () => {
  const initial = createGame(2025);
  const ae = initial.candidates.find(({ role }) => role === 'AE')!;
  const se = initial.candidates.find(({ role }) => role === 'SE')!;
  const raise = { ...initial.employees[1].comp, baseAnnual: initial.employees[1].comp.baseAnnual + 4_000_000 };
  const actions: PersonnelAction[] = [
    { kind: 'hire', id: ae.id, comp: ae.expectedComp }, { kind: 'hire', id: se.id, comp: se.expectedComp },
    { kind: 'assign', id: 0, territory: 'midmarket' }, { kind: 'comp', id: 1, comp: raise },
    { kind: 'fire', id: 3 },
  ];
  const prepared = preparePersonnel(initial.employees, initial.candidates, actions, 1);
  if ('error' in prepared) throw new Error(prepared.error);
  expect(preparePersonnel(initial.employees, initial.candidates, [...actions, actions[0]], 1)).toHaveProperty('error');
  const forecasted = forecast(initial, plan(initial, actions))!;
  const transferred = forecast(initial, plan(initial, actions.filter(({ kind }) => kind !== 'assign')))!;
  expect(forecasted.base.generated).not.toBe(transferred.base.generated);
  expect(personnelEffects(prepared.employees, 1, initial.arr, assumptions).quota).toBe(121_875_000);
  const { state, result } = close(initial, actions);
  const load = 1 + assumptions.benefitLoad;
  const payroll = Math.round((assumptions.annualPayrollBase - benchmark('SE').baseAnnual + 4_000_000 + ae.expectedComp.baseAnnual + se.expectedComp.baseAnnual) / 4 * load);
  expect(forecasted.basePayroll).toBe(payroll);
  expect(result.ledger.filter(({ source }) => source === 'base')).toEqual([{ ledger: 'cash', source: 'base', cents: -payroll }]);
  expect(result.ledger.filter(({ source }) => source === 'severance')).toEqual([
    { ledger: 'cash', source: 'severance', cents: -Math.round(benchmark('SE').baseAnnual / 12 * load) },
  ]);
  expect(result.endCash).toBe(result.openingCash + result.ledger.filter(({ ledger }) => ledger === 'cash').reduce((sum, entry) => sum + entry.cents, 0));
  expect(result.review?.deals.some(({ rep }) => rep === 0)).toBe(false);
  expect(result.personnel).toMatchObject({ hired: [ae.name, se.name], fired: [initial.employees[3].name], headcount: 6 });
  expect(state.employees.find(({ id }) => id === 0)?.territory).toBe('midmarket');
  expect(state.employees.find(({ id }) => id === 1)?.comp).toEqual(raise);
  const compare = close(initial, actions.filter(({ kind }) => kind !== 'comp')).state;
  expect(state.employees.find(({ id }) => id === 1)!.morale).toBeGreaterThan(compare.employees.find(({ id }) => id === 1)!.morale);
  const from = (id: number) => state.employees.find((employee) => employee.id === id)!;
  expect([1, 2, 3, 4].map((turn) => ramp(from(ae.id), turn))).toEqual([0.25, 0.5, 0.75, 1]);
  expect([1, 2, 3, 4].map((turn) => ramp(from(se.id), turn))).toEqual([0.5, 0.75, 1, 1]);
  const next = close(state);
  expect(next.result.ledger.some(({ source }) => source === 'severance')).toBe(false);
  expect(next.result.personnel?.hired).toEqual([]);
});

it('resets promoted-role ramp and removes departed owners without paying severance', () => {
  const initial = createGame(2025);
  const promoted = close(initial, [{ kind: 'promote', id: 0, comp: { baseAnnual: 24_000_000, variableAnnual: 12_000_000 } }]);
  const manager = promoted.state.employees.find(({ id }) => id === 0)!;
  expect(manager.role).toBe('FrontlineManager');
  expect(ramp(manager, 1)).toBe(0.5);
  expect(promoted.state.opportunities.every(({ rep }) => rep !== 0)).toBe(true);
  const departed = close(initial, [], 0);
  expect(departed.result.personnel?.departures).toHaveLength(5);
  expect(departed.state.opportunities).toEqual([]);
  expect(departed.result.ledger.some(({ source }) => source === 'severance')).toBe(false);
  expect(close(departed.state).result.attainment).toBeNull();
});
