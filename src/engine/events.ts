import type { GameState } from './game';

const weights = { competition: 16, attrition: 12, 'major-deal': 16, escalation: 16, fundraising: 12, product: 16, board: 12 };
export type EventKind = keyof typeof weights;
export const isEventKind = (value: unknown): value is EventKind => typeof value === 'string' && Object.hasOwn(weights, value);
export const eventId = (quarter: number, kind: EventKind) => `${quarter}:${kind}`;

export type StrategicEvent = { quarter: number } & (
  { kind: 'competition' | 'product' | 'board' } | { kind: 'attrition' | 'major-deal'; subject: number }
  | { kind: 'escalation'; subject: string } | { kind: 'fundraising'; amount: number }
);
export type EventChoice = { eventId: string; optionId: 'respond' | 'decline' };

export function departingEmployeeId(event: StrategicEvent | null | undefined, choice?: EventChoice) {
  return event?.kind === 'attrition' && choice?.optionId === 'decline' && choice.eventId === eventId(event.quarter, event.kind)
    ? event.subject : null;
}

export const eventCopy = {
  competition: ['Competitive threat', 'Fund competitive response', 'Hold position',
    '+4 pp deal win odds this quarter and next.', 'No cost or change to win odds.', 30_000_000],
  attrition: ['Retention risk', 'Pay retention bonus', 'Accept departure',
    '+15 pp morale for the targeted employee this quarter; normal attrition still applies.', 'The employee leaves before sales resolution with no severance.', 10_000_000],
  'major-deal': ['Major deal at risk', 'Offer 10% discount', 'Hold price',
    '10% less contract value for this deal; +12 pp win odds this quarter.', 'Keep the existing price and win odds.', 0],
  escalation: ['Customer escalation', 'Mobilize escalation team', 'Keep standard support',
    '+12 pp adoption for the targeted account this quarter, before any renewal.', 'No cost or extra adoption.', 15_000_000],
  fundraising: ['Financing offer', 'Accept financing', 'Decline financing',
    'Post financing cash at close, not bookings or ARR. Starts a six-turn cooldown.', 'No cash raised; no cooldown begins.', 0],
  product: ['Product release', 'Accelerate release', 'Defer release',
    '+10% pipeline for two quarters starting next quarter.', 'No cost or pipeline change.', 50_000_000],
  board: ['Board pressure', 'Accept austerity', 'Decline austerity',
    '+5 board confidence at close; 10% less pipeline next quarter.', 'No pipeline restriction; lose 5 board confidence at close.', 0],
} satisfies Record<EventKind, readonly [string, string, string, string, string, number]>;

export type Initiative = { kind: 'competition' | 'product' | 'board'; from: number; until: number };
export interface EventOutcome {
  event: StrategicEvent; option: EventChoice['optionId']; targetName?: string;
}

export const confidenceOf = (state: GameState) => state.lastResult?.review?.confidence ?? 65;
const lastFundedQuarter = (state: GameState) => state.history.filter((row) => (row.financing ?? 0) > 0).at(-1)?.quarter;

export function initiativeFor(kind: EventKind, quarter: number): Initiative | null {
  switch (kind) {
    case 'competition': return { kind, from: quarter, until: quarter + 2 };
    case 'product': return { kind, from: quarter + 1, until: quarter + 3 };
    case 'board': return { kind, from: quarter + 1, until: quarter + 2 };
    default: return null;
  }
}

export function offerAmount(confidence: number, quarter: number, lastFunded: number | undefined) {
  return quarter < 2 || confidence < 35 || (lastFunded !== undefined && quarter - lastFunded < 6)
    ? 0 : confidence >= 65 ? 2_500_000_000 : 1_500_000_000;
}

export function selectEvent(state: GameState, draw: () => number, horizon: number): StrategicEvent | null {
  if (state.phase !== 'playing') return null;
  const quarter = state.completedQuarter + 1;
  const confidence = confidenceOf(state);
  const burn = state.lastResult?.netBurn ?? 0;
  const amount = offerAmount(confidence, quarter, lastFundedQuarter(state));
  const fundraising = amount ? { kind: 'fundraising' as const, quarter, amount } : null;
  if (burn > 0 && state.cash / burn < 3) return fundraising ?? { kind: 'board', quarter };
  if (confidence < 45) return { kind: 'board', quarter };
  if (draw() >= 0.7) return null;
  const eligible: StrategicEvent[] = [{ kind: 'competition', quarter }];
  const employee = [...state.employees].sort((a, b) => a.morale - b.morale || a.id - b.id)[0];
  if (employee) eligible.push({ kind: 'attrition', quarter, subject: employee.id });
  const deal = state.opportunities.filter(({ eligibleQuarter }) => eligibleQuarter === quarter)
    .sort((a, b) => b.estimatedArr - a.estimatedArr || a.id - b.id)[0];
  if (deal) eligible.push({ kind: 'major-deal', quarter, subject: deal.id });
  const account = state.customers.filter(({ dueQuarter }) => dueQuarter !== null)
    .sort((a, b) => a.adoption - b.adoption || a.id.localeCompare(b.id))[0];
  if (account) eligible.push({ kind: 'escalation', quarter, subject: account.id });
  if (fundraising) eligible.push(fundraising);
  if (quarter < horizon) eligible.push({ kind: 'product', quarter });
  eligible.push({ kind: 'board', quarter });
  let roll = draw() * eligible.reduce((sum, event) => sum + weights[event.kind], 0);
  return eligible.find(({ kind }) => (roll -= weights[kind]) < 0) ?? eligible[eligible.length - 1];
}

export function resolveEvent(state: GameState, quarter: number, choice?: EventChoice) {
  const event = state.pendingEvent;
  if (event && event.quarter !== quarter) return { error: 'This event does not match the current quarter.' } as const;
  if (choice !== undefined && (!choice || !event || choice.eventId !== eventId(quarter, event.kind)
    || (choice.optionId !== 'respond' && choice.optionId !== 'decline'))) return { error: 'Choose a valid response to this quarter’s event.' } as const;
  const option = choice?.optionId;
  const respond = option === 'respond';
  if (respond && event?.kind === 'fundraising' && event.amount !== offerAmount(confidenceOf(state), quarter,
    lastFundedQuarter(state))) return { error: 'This financing offer is no longer eligible.' } as const;
  const initiatives = state.initiatives.filter(({ until }) => until > quarter);
  const initiative = respond && event && initiativeFor(event.kind, quarter);
  if (initiative) initiatives.push(initiative);
  const active = (kind: Initiative['kind']) => initiatives.filter((effect) => effect.kind === kind && effect.from <= quarter).length;
  return {
    outcome: event && option ? { event, option } satisfies EventOutcome : null,
    initiatives,
    eventCost: respond && event ? eventCopy[event.kind][5] : 0,
    financing: respond && event?.kind === 'fundraising' ? event.amount : 0,
    board: event?.kind === 'board' && option ? (respond ? 5 : -5) : 0,
    win: 0.04 * active('competition'),
    pipeline: Math.max(0, 1 + 0.10 * (active('product') - active('board'))),
    major: respond && event?.kind === 'major-deal' ? event.subject : null,
    escalation: respond && event?.kind === 'escalation' ? event.subject : null,
    retain: respond && event?.kind === 'attrition' ? event.subject : null,
    departure: departingEmployeeId(event, choice),
  };
}
