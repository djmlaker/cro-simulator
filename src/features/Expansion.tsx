import { Button, Paper, Text, Title } from '@mantine/core';
import { regions } from '../engine/company';
import type { Forecast, GameState } from '../engine/game';
import { regional, regionIds } from '../engine/regions';
import type { Region } from '../engine/regions';
import { dollars, percent, period } from './format';

export function Expansion({ game, openings, onOpenings, projection, blocked }: {
  game: GameState; openings: Region[]; onOpenings: (regions: Region[]) => void; projection: Forecast | null; blocked: boolean;
}) {
  const quarter = game.completedQuarter + 1;
  const playing = game.phase === 'playing';
  const latest = game.lastResult?.regions;
  return <section className="metrics-section" aria-labelledby="expansion-title">
    <Text className="eyebrow">MARKET STRATEGY</Text>
    <Title order={2} id="expansion-title">Global expansion</Title>
    <Text size="sm" mb="sm" c="var(--muted)">Commit a hub, then recruit locally or reassign an AE in Personnel. Prelaunch teams can ramp and draw payroll, but cannot generate or close deals.</Text>
    <div className="regional-grid">
      {regionIds.map((region) => {
        const terms = regional[region];
        const hub = game.hubs.find((entry) => entry.region === region);
        const queued = openings.includes(region);
        const ready = quarter > terms.unlock;
        const local = projection?.regions.find((row) => row.region === region);
        const last = latest?.find((row) => row.region === region);
        return <Paper key={region} component="section" p="md" withBorder className="surface" aria-labelledby={`market-${region}`}>
          <Title order={3} id={`market-${region}`}>{regions[region]}</Title>
          <Text size="sm" c="teal.3">
            {hub ? hub.opensQuarter <= (playing ? quarter : game.completedQuarter)
              ? 'Operational' : `Launching ${period(hub.opensQuarter)}`
              : queued ? `Queued · opens ${period(quarter + terms.delay)}`
              : ready ? 'Available to open' : `Unlocks after ${period(terms.unlock)}`}
          </Text>
          <dl className="actuals">
            <div><dt>Serviceable TAM</dt><dd>{dollars(terms.tam)}</dd></div>
            <div><dt>Competition / compliance drag</dt><dd>{percent(terms.competition)} / {percent(terms.drag)}</dd></div>
            <div><dt>Local pay / benefit load</dt><dd>{percent(terms.pay)} / {percent(terms.benefits)}</dd></div>
            <div><dt>Setup / operational quarter</dt><dd>{dollars(terms.setup)} / {dollars(terms.upkeep)}</dd></div>
            <div><dt>Launch delay</dt><dd>{terms.delay} {terms.delay === 1 ? 'quarter' : 'quarters'}</dd></div>
            {local && <div><dt>{period(quarter)} planned quota / technical coverage</dt><dd>{dollars(local.quota)} / {percent(local.technical)}</dd></div>}
          </dl>
          {playing && !hub && <Button variant="light" color="teal" disabled={blocked || !ready}
            onClick={() => onOpenings(queued ? openings.filter((entry) => entry !== region) : [...openings, region])}>
            {queued ? `Remove ${region} opening` : `Queue ${region} hub`}
          </Button>}
          {last && <div>
            <Title order={4} mt="sm">{period(game.completedQuarter)} regional results</Title>
            <Text size="sm" c="var(--muted)">{last.active ? 'Operational this quarter' : 'Prelaunch this quarter'}</Text>
            <dl className="actuals">
              <div><dt>Closing ARR / new ARR</dt><dd>{dollars(last.arr)} / {dollars(last.newArr)}</dd></div>
              <div><dt>Qualified / eligible deals</dt><dd>{last.generated} / {last.eligible}</dd></div>
              <div><dt>Technical / customer success</dt><dd>{percent(last.technical)} / {percent(last.csm)}</dd></div>
              <div><dt>Hub setup / upkeep paid</dt><dd>{dollars(last.setup)} / {dollars(last.upkeep)}</dd></div>
            </dl>
          </div>}
        </Paper>;
      })}
    </div>
    {projection && <Text size="sm" mt="sm">Planned hub cash charges: {dollars(projection.hubSetup)} setup + {dollars(projection.hubUpkeep)} upkeep (included in forecast).</Text>}
    {game.completedQuarter > 0 && !latest && <Text size="sm" mt="sm" c="var(--muted)">Previous quarters have no recorded regional breakdown.</Text>}
  </section>;
}
