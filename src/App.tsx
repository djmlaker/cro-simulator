import { useReducer } from 'react';
import { Badge, Button, Container, Group, Paper, Switch, Text, Title } from '@mantine/core';
import { assumptions, demoSeed } from './engine/assumptions';
import { advanceQuarter, createGame, forecast } from './engine/game';
import type { Forecast, GameState, Phase, QuarterPlan, QuarterResult } from './engine/game';

const compactUsd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2,
});
const wholeUsd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0,
});
const dollars = (cents: number) => compactUsd.format(cents / 100);
const percent = (fraction: number) => `${(fraction * 100).toFixed(1)}%`;
const count = (value: number) => value.toFixed(1);
const turnLabel = (quarter: number) => `Year ${Math.ceil(quarter / 4)} · Q${(quarter - 1) % 4 + 1}`;

interface Session {
  game: GameState;
  boost: boolean;
  error: string | null;
}
type Action = { type: 'boost'; value: boolean } | { type: 'advance'; plan: QuarterPlan };

function reducer(state: Session, action: Action): Session {
  if (action.type === 'boost') return { ...state, boost: action.value };
  const next = advanceQuarter(state.game, action.plan);
  return 'error' in next ? { ...state, error: next.error } : { game: next.state, boost: false, error: null };
}

function Stat({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <Paper component="div" className="stat surface" withBorder>
      <dt>{label}</dt>
      <dd>
        {value}
        <Text component="span" size="sm" fw={400} c="var(--muted)" display="block">{detail}</Text>
      </dd>
    </Paper>
  );
}

function ForecastComparison({ baseline, paid, boost }: { baseline: Forecast; paid: Forecast; boost: boolean }) {
  const selected = boost ? paid : baseline;
  return (
    <section aria-labelledby="forecast-title" className="forecast">
      <Title id="forecast-title" order={3}>Compare forecast scenarios</Title>
      <table>
        <thead>
          <tr>
            <th scope="col">Base case</th>
            <th scope="col" className={!boost ? 'selected' : undefined}>No spend</th>
            <th scope="col" className={boost ? 'selected' : undefined}>Fund boost</th>
          </tr>
        </thead>
        <tbody>
          <tr><th scope="row">Campaign cost</th><td>—</td><td>{wholeUsd.format(paid.campaignCost / 100)}</td></tr>
          <tr><th scope="row">New opportunities</th><td>{count(baseline.base.generated)}</td><td>{count(paid.base.generated)}</td></tr>
          <tr><th scope="row">Closing cash</th><td>{dollars(baseline.base.endCash)}</td><td>{dollars(paid.base.endCash)}</td></tr>
        </tbody>
      </table>
      <Text size="sm" c="var(--muted)" className="forecast-note">
        Selected plan: {boost ? 'fund boost' : 'no spend'}. Current-quarter new ARR scenario: {dollars(selected.low.newArr)}–{dollars(selected.high.newArr)}.
        {' '}The boost changes future pipeline, not current-quarter wins.
      </Text>
    </section>
  );
}

function QuarterClose({ result }: { result: QuarterResult | null }) {
  return (
    <Paper component="section" withBorder className="surface close" aria-labelledby="close-title">
      <Text className="eyebrow">ACTUALS</Text>
      <Title id="close-title" order={2}>{result ? `Quarter ${result.quarter} results` : 'Quarter results'}</Title>
      {result ? (
        <>
          <dl className="actuals">
            <div><dt>Deals won</dt><dd>{result.closedWon} of {result.eligibleDeals}</dd></div>
            <div><dt>New ARR</dt><dd>{dollars(result.newArr)}</dd></div>
            <div><dt>Signed bookings</dt><dd>{dollars(result.bookings)}</dd></div>
            <div><dt>Cash collected</dt><dd>{dollars(result.collections)}</dd></div>
            <div><dt>Net burn</dt><dd>{dollars(result.netBurn)}</dd></div>
            <div><dt>Campaign cost</dt><dd>{dollars(result.campaignCost)}</dd></div>
            <div><dt>Quota attainment</dt><dd>{percent(result.attainment)}</dd></div>
            <div><dt>Pipeline coverage</dt><dd>{result.pipelineCoverage.toFixed(2)}×</dd></div>
          </dl>
          <Text className="close-note" size="sm">
            {result.generated} new opportunities generated
            {result.generatedEligibleQuarter <= assumptions.horizon ? ` for Quarter ${result.generatedEligibleQuarter}.` : ' after the run’s horizon.'}
          </Text>
        </>
      ) : <Text c="var(--muted)" className="empty">Results appear after you advance your first quarter.</Text>}
    </Paper>
  );
}

const outcomes: Record<Exclude<Phase, 'playing'>, string> = {
  won: 'Target reached. You finished at $100M ARR or more.',
  'missed-target': 'Run complete. You stayed solvent but finished below $100M ARR.',
  bankrupt: 'Run ended. Cash reached zero or less.',
};

export function App() {
  const [session, dispatch] = useReducer(reducer, null,
    (): Session => ({ game: createGame(demoSeed), boost: false, error: null }),
  );
  const { game, boost, error } = session;
  const quarter = game.completedQuarter + 1;
  const plan = { gameId: game.gameId, targetQuarter: quarter, boostPipeline: boost };
  const baseline = forecast(game, { ...plan, boostPipeline: false });
  const paid = forecast(game, { ...plan, boostPipeline: true });

  return (
    <>
      <header className="top">
        <Container size="lg" className="top-inner">
          <Text fw={800} className="brand">CRO<span>SIM</span></Text>
          <Badge variant="outline" color="gray">Seed {game.rng.masterSeed}</Badge>
        </Container>
      </header>
      <Container component="main" size="lg" className="workspace">
        <div className="intro">
          <Text className="eyebrow">REVENUE OPERATIONS / NORTH AMERICA</Text>
          <Title order={1}>The race to $100M ARR</Title>
          <Text c="var(--muted)">Run an enterprise AI sales team. Grow recurring revenue and stay solvent through 20 quarters.</Text>
        </div>

        <dl className="stats">
          <Stat label="Annual recurring revenue" value={dollars(game.arr)} detail="Target: $100M by Quarter 20" />
          <Stat label="Cash on hand" value={dollars(game.cash)} detail="Close above $0 to stay in play" />
          <Stat label="Sales organization" value={String(assumptions.headcount)} detail="3 AEs · 1 SE · 1 CSM" />
        </dl>

        <div className="workspace-grid">
          <Paper component="section" withBorder className="surface plan" aria-labelledby="plan-title">
            <Group justify="space-between" align="flex-start">
              <div>
                <Text className="eyebrow">OPERATING PLAN</Text>
                <Title id="plan-title" order={2}>{game.phase === 'playing' ? `Quarter ${quarter} of ${assumptions.horizon}` : 'Final outcome'}</Title>
              </div>
              {game.phase === 'playing' && <Badge variant="light" color="teal">{turnLabel(quarter)}</Badge>}
            </Group>
            {baseline && paid && game.phase === 'playing' ? (
              <>
                <div className="decision">
                  <Switch
                    label="Fund pipeline boost"
                    description={paid.generatedEligibleQuarter <= assumptions.horizon
                      ? `Pay now to qualify more opportunities for Quarter ${paid.generatedEligibleQuarter}.`
                      : 'New opportunities would mature after this run ends.'}
                    checked={boost}
                    onChange={(event) => dispatch({ type: 'boost', value: event.currentTarget.checked })}
                  />
                </div>
                <ForecastComparison baseline={baseline} paid={paid} boost={boost} />
                <Button color="teal" onClick={() => dispatch({ type: 'advance', plan })}>Advance quarter</Button>
                {error && <Text role="alert" c="red">{error}</Text>}
              </>
            ) : game.phase !== 'playing' && <Text className="outcome" role="status">{outcomes[game.phase]}</Text>}
          </Paper>
          <QuarterClose result={game.lastResult} />
        </div>
        <Text component="footer" size="xs" c="var(--muted)" className="footnote">
          Milestone 1 · Fixed enterprise setup · Annual seat subscriptions and flat renewals · Run resets on reload
        </Text>
      </Container>
    </>
  );
}
