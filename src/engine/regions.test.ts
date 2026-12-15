import { declineEvent } from './eventPlan.test-helper';
import { expect, it } from 'vitest';
import { assumptions, demoSeed } from './assumptions';
import { assignCustomerSuccess } from './customers';
import { advanceQuarter, createGame, forecast } from './game';
import type { GameState, QuarterPlan } from './game';
import { benchmark, recruit } from './people';
import { prepareHubs, regional } from './regions';
import type { Region } from './regions';
import { createDraws } from './rng';

const plan = (state: GameState, changes: Partial<QuarterPlan> = {}): QuarterPlan => ({
  gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline: false, ...declineEvent(state.pendingEvent), ...changes,
});

function close(state: GameState, changes: Partial<QuarterPlan> = {}) {
  const applied = advanceQuarter(state, plan(state, changes), assumptions, {
    state: createDraws(state.rng).state, draw: (stream) => stream === 'people' ? 0.99 : stream === 'deals' ? 0 : 0.5,
  });
  if ('error' in applied) throw new Error(applied.error);
  return applied;
}

it('enforces unlocks and one hub, posts setup once and charges upkeep only after launch', () => {
  const initial = createGame(demoSeed);
  expect(forecast(initial, plan(initial, { openHubs: ['EMEA'] }))).toBeNull();
  expect(advanceQuarter(initial, plan(initial, { openHubs: ['APAC'] }))).toHaveProperty('error', 'APAC unlocks after Q2.');
  const q1 = close(initial).state;
  expect(prepareHubs(q1.hubs, ['EMEA', 'EMEA'], 2)).toHaveProperty('error', 'Only one hub per region is allowed.');
  const q2 = close(q1, { openHubs: ['EMEA'] });
  expect(q2.state.hubs).toContainEqual({ region: 'EMEA', opensQuarter: 3 });
  expect(q2.result.ledger).toContainEqual({ ledger: 'cash', source: 'hub-setup', cents: -85_000_000 });
  expect(q2.result.ledger.some(({ source }) => source === 'hub-upkeep')).toBe(false);
  expect(advanceQuarter(q2.state, plan(q2.state, { openHubs: ['EMEA'] }))).toHaveProperty('error');
  const q3 = close(q2.state, { openHubs: ['APAC'] });
  expect(q3.state.hubs).toContainEqual({ region: 'APAC', opensQuarter: 5 });
  expect(q3.result.ledger).toContainEqual({ ledger: 'cash', source: 'hub-setup', cents: -65_000_000 });
  expect(q3.result.ledger).toContainEqual({ ledger: 'cash', source: 'hub-upkeep', cents: -18_000_000 });
  const q4 = close(q3.state);
  expect(q4.result.ledger.some(({ source }) => source === 'hub-setup')).toBe(false);
  const q5 = close(q4.state);
  expect(q5.result.ledger).toContainEqual({ ledger: 'cash', source: 'hub-upkeep', cents: -32_000_000 });
  expect(q5.result.endCash).toBe(q5.result.openingCash + q5.result.collections - q5.result.outflows);
});

it('offers local prelaunch recruiting, gates pipeline and relocates ownership without relocating payroll', () => {
  const q1 = close(createGame(demoSeed)).state;
  expect(advanceQuarter(q1, plan(q1, { actions: [{ kind: 'assign', id: 0, territory: 'APAC:enterprise' }] })))
    .toHaveProperty('error', 'Commit the destination hub before assigning its territories.');
  const q2 = close(q1).state;
  const q3 = close(q2, { openHubs: ['APAC'], actions: [{ kind: 'assign', id: 0, territory: 'APAC:enterprise' }] });
  expect(q3.result.review?.deals.every(({ rep, region }) => rep !== 0 && region === undefined)).toBe(true);
  expect(q3.state.opportunities.every(({ rep }) => rep !== 0)).toBe(true);
  expect(q3.state.employees[0].location).toBe(q2.employees[0].location);
  expect(q3.state.employees[0].comp).toEqual(q2.employees[0].comp);
  expect(q3.result.regions?.find(({ region }) => region === 'APAC')).toMatchObject({ active: false, generated: 0, eligible: 0, quota: 0 });
  const local = q3.state.candidates.filter(({ region }) => region === 'APAC');
  expect(local.map(({ role }) => role)).toEqual(['AE', 'SE', 'CSM']);
  const se = local.find(({ role }) => role === 'SE')!;
  const q4 = close({ ...q3.state, nextId: q3.state.nextId + 1, opportunities: [...q3.state.opportunities,
    { id: q3.state.nextId, rep: 0, region: 'APAC', estimatedArr: 25_000_000, eligibleQuarter: 4 }] },
  { actions: [{ kind: 'hire', id: se.id, comp: se.expectedComp }] });
  expect(q4.state.candidates.filter(({ region }) => region === 'APAC')).toHaveLength(10);
  const base = q4.result.ledger.find(({ source }) => source === 'base')?.cents;
  expect(base).toBe(-Math.round((q3.state.employees.reduce((sum, employee) => sum + employee.comp.baseAnnual * 1.22, 0)
    + se.expectedComp.baseAnnual * 1.25) / 4));
  expect(q4.result.regions?.find(({ region }) => region === 'APAC')).toMatchObject({ active: false, generated: 0, eligible: 0, technical: 0 });
  expect(q4.result.review?.deals.some(({ region }) => region === 'APAC')).toBe(false);
  const q5 = close(q4.state);
  expect(q5.result.regions?.find(({ region }) => region === 'APAC')).toMatchObject({ active: true, quota: assumptions.annualQuota / 4 });
  expect(q5.state.opportunities.some(({ rep, region, eligibleQuarter }) => rep === 0 && region === 'APAC' && eligibleQuarter === 7)).toBe(true);
});

function localFixture(region: Region) {
  const initial = close(close(close(close(createGame(demoSeed)).state).state).state).state;
  const employee = initial.employees[0];
  return { ...initial, hubs: region === 'NA' ? initial.hubs : [...initial.hubs, { region, opensQuarter: region === 'EMEA' ? 3 : 5 }],
    employees: [{ ...employee, territory: region === 'NA' ? 'enterprise' as const : `${region}:enterprise` as const }],
    opportunities: [{ id: initial.nextId, rep: employee.id, eligibleQuarter: 5, estimatedArr: 25_000_000 }],
    nextId: initial.nextId + 1,
  };
}

it('localizes expected win odds, adoption and salary expectations using regional factors', () => {
  const odds = (region: Region) => {
    const state = localFixture(region);
    return forecast(state, plan(state))!.base.winProbability!;
  };
  expect(odds('NA') - odds('EMEA')).toBeCloseTo(0.12 * (0.55 - 0.45) + 0.06);
  expect(odds('NA') - odds('APAC')).toBeCloseTo(0.12 * (0.50 - 0.45) + 0.09);
  const adoption = (region: Region) => {
    const state = localFixture(region);
    state.customers = [{ id: 'account', arr: state.arr, adoption: 0.7, dueQuarter: 6, region }];
    return close(state).state.customers[0].adoption;
  };
  expect(adoption('NA') - adoption('EMEA')).toBeCloseTo(0.25 * regional.EMEA.drag);
  expect(adoption('NA') - adoption('APAC')).toBeCloseTo(0.25 * regional.APAC.drag);
  const hubs = [{ region: 'EMEA' as const, opensQuarter: 3 }, { region: 'APAC' as const, opensQuarter: 5 }];
  const catalog = recruit(5, () => 0.5, hubs);
  expect(recruit(5, () => 0.5, hubs)).toEqual(catalog);
  expect(catalog.find(({ region, role }) => region === 'EMEA' && role === 'AE')?.expectedComp.baseAnnual)
    .toBe(Math.round(benchmark('AE', 'EMEA').baseAnnual * (0.85 + 0.025 * 11)));
  expect(assignCustomerSuccess([
    { id: 'a', arr: 300, adoption: 0.7, dueQuarter: 5, region: 'EMEA' },
    { id: 'b', arr: 100, adoption: 0.7, dueQuarter: 5, region: 'EMEA' },
    { id: 'c', arr: 100, adoption: 0.7, dueQuarter: 5, region: 'APAC' },
  ], [{ id: 3, region: 'EMEA' }, { id: 2, region: 'EMEA' }, { id: 1, region: 'NA' }])).toEqual(new Map([['a', 2], ['b', 3]]));
});

it('caps acquisition by local TAM including wins earlier that quarter, without capping renewal expansion', () => {
  const state = localFixture('EMEA');
  const size = state.opportunities[0].estimatedArr;
  state.arr = regional.EMEA.tam - size;
  state.customers = [{ id: 'account', arr: state.arr, adoption: 0.95, dueQuarter: 5, region: 'EMEA' }];
  state.opportunities.push({ ...state.opportunities[0], id: state.nextId++ });
  const applied = advanceQuarter(state, plan(state), assumptions, {
    state: createDraws(state.rng).state, draw: (stream) => stream === 'retention' ? 0.20 : stream === 'deals' ? 0 : 0.5,
  });
  if ('error' in applied) throw new Error(applied.error);
  expect(applied.result.review?.deals.map(({ won }) => won)).toEqual([true, false]);
  expect(applied.result.regions?.find(({ region }) => region === 'EMEA')).toMatchObject({ newArr: size, generated: 0 });
  expect(applied.result.endArr).toBeGreaterThan(regional.EMEA.tam);
  expect(regional.EMEA.tam).not.toBe(regional.APAC.tam);
});
