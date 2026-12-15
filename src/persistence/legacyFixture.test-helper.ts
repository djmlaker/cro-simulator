import { demoSeed } from '../engine/assumptions';
import { defaultCompany } from '../engine/company';
import { advanceQuarter, createGame } from '../engine/game';
import { createDraws } from '../engine/rng';

export function legacyFixture(quarter: number, pricing = defaultCompany.pricing) {
  let state = createGame(demoSeed, undefined, { ...defaultCompany, pricing }, `m1-na-v1:${demoSeed}`);
  while (state.completedQuarter < quarter) {
    const { state: rng, draw } = createDraws(state.rng);
    const turn = advanceQuarter(state, {
      gameId: state.gameId, targetQuarter: state.completedQuarter + 1, boostPipeline: false,
    }, undefined, { state: rng, draw: (stream) => stream === 'retention' ? 0.99 : draw(stream) });
    if ('error' in turn) throw new Error(turn.error);
    state = turn.state;
  }
  const { customers, history, pendingCollections, lastResult, rng, ...rest } = state;
  const flatHistory = history.map(({ review, ...result }) => {
    if (!review) throw new Error('Expected a resolved turn');
    return result;
  });
  const cohorts = new Map<number, number>();
  for (const { arr, dueQuarter } of customers) {
    if (dueQuarter !== null) cohorts.set(dueQuarter, (cohorts.get(dueQuarter) ?? 0) + arr);
  }
  const { retention, ...streams } = rng.streams;
  if (!retention) throw new Error('Expected the retention stream');
  return {
    ...rest, cohorts: Array.from(cohorts, ([dueQuarter, arr]) => ({ dueQuarter, arr })),
    history: flatHistory, lastResult: lastResult ? flatHistory.at(-1)! : null,
    rng: { ...rng, streams }, pendingCollections: pendingCollections.length
      ? [{ dueQuarter: quarter + 1, cents: pendingCollections.reduce((sum, invoice) => sum + invoice.cents, 0) }] : [],
  };
}
