import { assumptions, demoSeed } from '../engine/assumptions';
import { defaultCompany } from '../engine/company';
import { advanceQuarter, createGame } from '../engine/game';
import { createDraws } from '../engine/rng';

export const preBalanceCosts = { deliveryRate: 0.15, acquisitionRate: 0 };

export function legacyFixture(quarter: number, pricing = defaultCompany.pricing) {
  const config = { ...assumptions, ...preBalanceCosts, strategicEvents: false };
  let state = createGame(demoSeed, config, { ...defaultCompany, pricing }, `m1-na-v1:${demoSeed}`);
  while (state.completedQuarter < quarter) {
    const { state: rng, draw } = createDraws(state.rng);
    const turn = advanceQuarter(state, {
      gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline: false,
    }, config, { state: rng, draw: (stream) => stream === 'retention' || stream === 'people' ? 0.99 : draw(stream) });
    if ('error' in turn) throw new Error(turn.error);
    state = turn.state;
  }
  const { customers, history, pendingCollections, lastResult, rng, employees, candidates, ...rest } = state;
  if (!employees.length || !candidates.length) throw new Error('Expected an active run with an opening team');
  const flatHistory = history.map(({ review, personnel, leadership, ...result }) => {
    if (!review) throw new Error('Expected a resolved turn');
    if (!personnel) throw new Error('Expected a personnel result');
    if (!leadership) throw new Error('Expected a leadership result');
    return result;
  });
  const cohorts = new Map<number, number>();
  for (const { arr, dueQuarter } of customers) {
    if (dueQuarter !== null) cohorts.set(dueQuarter, (cohorts.get(dueQuarter) ?? 0) + arr);
  }
  const { market, pipeline, deals } = rng.streams;
  return {
    ...rest, cohorts: Array.from(cohorts, ([dueQuarter, arr]) => ({ dueQuarter, arr })),
    history: flatHistory, lastResult: lastResult ? flatHistory.at(-1)! : null,
    rng: { ...rng, streams: { market, pipeline, deals } }, pendingCollections: pendingCollections.length
      ? [{ dueQuarter: quarter + 1, cents: pendingCollections.reduce((sum, invoice) => sum + invoice.cents, 0) }] : [],
  };
}
