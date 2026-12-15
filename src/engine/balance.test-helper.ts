import { assumptions } from './assumptions';
import type { Assumptions } from './assumptions';
import { defaultCompany } from './company';
import { eventId } from './events';
import { advanceQuarter, createGame, forecast } from './game';
import type { GameState, QuarterPlan } from './game';
import { workRegion } from './people';
import type { Employee, Role } from './people';

export const strategies = ['scale', 'retain', 'exit-sales'] as const;
export type Strategy = typeof strategies[number];

export function referenceGame(seed: number, strategy: Strategy, config: Assumptions = assumptions) {
  return createGame(seed, config, {
    ...defaultCompany,
    ...(strategy !== 'exit-sales' && { pricing: 'platform' as const }),
    ...(strategy === 'retain' && { category: 'vertical-copilot' as const }),
  });
}

export function referencePlan(state: GameState, strategy: Strategy, config: Assumptions = assumptions): QuarterPlan {
  const targetQuarter = state.completedQuarter + 1;
  const actions: NonNullable<QuarterPlan['actions']> = [];
  const plan: QuarterPlan = { gameId: state.gameId, targetQuarter, actions };
  const event = state.pendingEvent;
  if (event) {
    const respond = strategy !== 'exit-sales' && (event.kind === 'fundraising' || event.kind === 'board'
      || event.kind === 'attrition' || (strategy === 'scale' && event.kind !== 'escalation')
      || (strategy === 'retain' && event.kind === 'escalation'));
    plan.eventChoice = { eventId: eventId(targetQuarter, event.kind), optionId: respond ? 'respond' : 'decline' };
  }
  if (strategy === 'exit-sales') {
    actions.push(...state.employees.filter(({ role }) => role === 'AE').map(({ id }) => ({ kind: 'fire' as const, id })));
    return plan;
  }
  const roster = state.employees.map(({ id, role, managerId }) => ({ id, role, managerId }));
  function hire(role: Role, target: number, max: number) {
    const current = roster.filter((person) => person.role === role).length;
    for (const candidate of state.candidates.filter((person) => person.role === role && workRegion(person) === 'NA')
      .sort((a, b) => b.attributes.selling - a.attributes.selling || a.id - b.id)
      .slice(0, Math.max(0, Math.min(target - current, max)))) {
      actions.push({ kind: 'hire', id: candidate.id, comp: candidate.expectedComp });
      roster.push({ id: candidate.id, role, managerId: 'player' });
    }
  }
  const scale = strategy === 'scale';
  if (targetQuarter <= 17) hire('AE', scale ? 16 : 17, scale ? 2 : 1);
  const reps = roster.filter(({ role }) => role === 'AE');
  hire('SE', Math.ceil(reps.length / 4), 1);
  hire('CSM', Math.min(scale ? 8 : 9, Math.ceil(state.arr / 500_000_000)), 2);
  hire('Enablement', Math.ceil(reps.length / 6), 1);
  if (scale) {
    hire('SDR', 3, 1);
    hire('Marketing', 3, 1);
    hire('RevOps', 2, 1);
  } else {
    hire('SDR', 1, 1);
    hire('FDE', Math.min(3, Math.ceil(state.arr / 1_000_000_000)), 1);
  }
  hire('FrontlineManager', Math.ceil(reps.length / 6), 1);
  const managers = roster.filter(({ role }) => role === 'FrontlineManager');
  const reports = (managerId: Employee['managerId']) => roster.filter((person) => person.managerId === managerId).length;
  for (const rep of reps.filter(({ managerId }) => managerId === 'player')) {
    const manager = managers.find(({ id }) => reports(id) < 6);
    if (!manager) break;
    actions.push({ kind: 'report', id: rep.id, managerId: manager.id });
    rep.managerId = manager.id;
  }
  if (plan.eventChoice?.optionId === 'respond' && !forecast(state, plan, config)) {
    plan.eventChoice = { ...plan.eventChoice, optionId: 'decline' };
  }
  return plan;
}

export function runReference(seed: number, strategy: Strategy, through = assumptions.horizon, config: Assumptions = assumptions) {
  let state = referenceGame(seed, strategy, config);
  while (state.phase === 'playing' && state.completedQuarter < through) {
    const plan = referencePlan(state, strategy, config);
    const next = advanceQuarter(state, plan, config);
    if ('error' in next) throw new Error(`${strategy} seed ${seed}, Q${plan.targetQuarter}: ${next.error}`);
    state = next.state;
  }
  return state;
}
