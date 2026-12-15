import { Badge, Paper, Text, Title } from '@mantine/core';
import { assumptions } from '../engine/assumptions';
import type { HistoryRow } from '../engine/dashboard';
import type { GameState, Phase } from '../engine/game';
import { dollars, percent, period } from './format';

const outcomes: Record<Exclude<Phase, 'playing'>, { title: string; detail: string; color: string }> = {
  won: { title: 'Target reached', detail: 'You finished Q20 at or above $100M ARR with positive cash.', color: 'teal' },
  'missed-target': { title: 'Target missed', detail: 'You stayed solvent through Q20 but finished below $100M ARR.', color: 'yellow' },
  bankrupt: { title: 'Run ended in bankruptcy', detail: 'Cash reached zero or less after any approved financing posted.', color: 'red' },
};

export function FinalScorecard({ game, row }: { game: GameState; row: HistoryRow }) {
  if (game.phase === 'playing') return null;
  const outcome = outcomes[game.phase];
  const last = game.lastResult;
  const revenue = row.arr / 4;
  const margin = last && revenue > 0 ? (revenue - last.outflows) / revenue : null;
  const trailing = game.history.slice(-4).filter(({ review, nrr }) => review && nrr !== null);
  const nrr = trailing.length === 4 ? trailing.reduce((product, result) => product * result.nrr!, 1) : null;
  const financings = game.history.flatMap(({ financing }) => financing ? [financing] : []);
  const gap = row.arr - assumptions.targetArr;
  const rate = (value: number | null) => value === null ? '—' : percent(value);
  return <Paper component="section" withBorder className="surface history final-scorecard" aria-labelledby="scorecard-title">
    <Text className="eyebrow">CAREER REVIEW · {period(game.completedQuarter)} / Q{assumptions.horizon}</Text>
    <Title id="scorecard-title" order={2} tabIndex={-1}>Final scorecard</Title>
    <Badge color={outcome.color} variant="light" mt="xs">{outcome.title}</Badge>
    <Text size="sm" mt="xs">{outcome.detail}</Text>
    <dl className="actuals">
      <div><dt>ARR vs. {dollars(assumptions.targetArr)} target</dt><dd>{dollars(row.arr)} · {dollars(Math.abs(gap))} {gap < 0 ? 'short' : gap > 0 ? 'above' : 'gap'}</dd></div>
      <div><dt>Closing cash</dt><dd>{dollars(row.cash)}</dd></div>
      <div><dt>Year-over-year ARR growth</dt><dd>{rate(row.growthYear)}</dd></div>
      <div><dt>Four-quarter NRR</dt><dd>{rate(nrr)}</dd></div>
      <div><dt>Closing operating margin</dt><dd>{rate(margin)}</dd></div>
      <div><dt>Operating runway</dt><dd>{row.cash <= 0 ? '0 quarters' : row.runway === null ? 'Cash generating' : `${row.runway.toFixed(1)} quarters`}</dd></div>
      <div><dt>Closing headcount</dt><dd>{last?.personnel?.headcount ?? '—'}</dd></div>
      <div><dt>Board confidence</dt><dd>{last?.review ? `${last.review.confidence} / 100` : '—'}</dd></div>
      <div><dt>Financing raised</dt><dd>{financings.length} {financings.length === 1 ? 'round' : 'rounds'} · {dollars(financings.reduce((sum, amount) => sum + amount, 0))}</dd></div>
    </dl>
    <Text size="sm" c="var(--muted)">Continue below to review your final quarter and operating history, or choose New run to start again.</Text>
  </Paper>;
}
