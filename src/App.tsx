import { useRef, useState } from 'react';
import { Alert, Badge, Button, Container, Group, Paper, Switch, Text, Title } from '@mantine/core';
import { assumptions } from './engine/assumptions';
import { categories, focusLabel, pricingModels } from './engine/company';
import type { Company } from './engine/company';
import { dashboardHistory } from './engine/dashboard';
import { advanceQuarter, boardGoals, createGame, forecast } from './engine/game';
import type { Forecast, Phase, QuarterResult } from './engine/game';
import type { PersonnelAction } from './engine/people';
import { territoryRegion } from './engine/people';
import type { Region } from './engine/regions';
import { Customers } from './features/Customers';
import { DashboardHistory, DashboardMetrics } from './features/Dashboard';
import { Expansion } from './features/Expansion';
import { dollars, percent } from './features/format';
import { Qbr } from './features/Qbr';
import { Personnel } from './features/Personnel';
import { Organization } from './features/Organization';
import { Setup } from './features/Setup';
import { commitSave, loadSave, makeSave, readSaveBackup, serializeSave } from './persistence/save';
import type { LoadedSave, SaveEnvelope } from './persistence/save';

const wholeUsd = new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 0,
});
const count = (value: number) => value.toFixed(1);
const turnLabel = (quarter: number) => `Year ${Math.ceil(quarter / 4)} · Q${(quarter - 1) % 4 + 1}`;

function ForecastComparison({ baseline, paid, boost }: { baseline: Forecast; paid: Forecast; boost: boolean }) {
  const selected = boost ? paid : baseline;
  const range = selected.low.newArr === selected.high.newArr
    ? dollars(selected.low.newArr) : `${dollars(selected.low.newArr)}–${dollars(selected.high.newArr)}`;
  return (
    <section aria-labelledby="forecast-title" className="forecast">
      <Title id="forecast-title" order={3}>Compare forecast scenarios</Title>
      <table aria-label="Forecast scenarios">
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
          <tr><th scope="row">Closing ARR</th><td>{dollars(baseline.base.endArr)}</td><td>{dollars(paid.base.endArr)}</td></tr>
          <tr><th scope="row">Closing cash</th><td>{dollars(baseline.base.endCash)}</td><td>{dollars(paid.base.endCash)}</td></tr>
        </tbody>
      </table>
      <Text size="sm" c="var(--muted)" className="forecast-note">
        Selected plan: {boost ? 'fund boost' : 'no spend'}. Current-quarter new ARR scenario: {range}.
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
            <div><dt>Quota attainment</dt><dd>{result.attainment === null ? '—' : percent(result.attainment)}</dd></div>
            <div><dt>Pipeline coverage</dt><dd>{result.pipelineCoverage === null ? '—' : `${result.pipelineCoverage.toFixed(2)}×`}</dd></div>
          </dl>
          <Text className="close-note" size="sm">
            {result.generated} new opportunities generated
            {Object.keys(result.personnel?.generatedByQuarter ?? {}).length > 1
              ? ` across Quarters ${Object.keys(result.personnel!.generatedByQuarter).join(', ')}.`
              : result.generatedEligibleQuarter <= assumptions.horizon ? ` for Quarter ${Object.keys(result.personnel?.generatedByQuarter ?? {})[0] ?? result.generatedEligibleQuarter}.` : ' after the run’s horizon.'}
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
  const [loaded, setLoaded] = useState<LoadedSave>(() => loadSave(browserStorage));
  const [setup, setSetup] = useState(false);
  const [boost, setBoost] = useState(false);
  const [actions, setActions] = useState<PersonnelAction[]>([]);
  const [openHubs, setOpenHubs] = useState<Region[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState<{ save: SaveEnvelope; message: string; conflict: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const imported = useRef(0);
  const save = loaded.kind === 'ready' ? loaded.save : null;
  const saveNotice = notice || (loaded.kind === 'ready' ? loaded.migrationNotice : undefined);
  const game = save?.state;
  const quarter = (game?.completedQuarter ?? 0) + 1;
  const plan = game ? { gameId: game.gameId, targetQuarter: quarter, boostPipeline: boost, actions, openHubs } : null;
  const baseline = game && plan && forecast(game, { ...plan, boostPipeline: false });
  const paid = game && plan && forecast(game, { ...plan, boostPipeline: true });
  const rows = game ? dashboardHistory(game) : null;
  const showSetup = setup || !game;

  function persist(next: SaveEnvelope) {
    setError('');
    setNotice('');
    const result = commitSave(browserStorage, loaded.raw, next);
    if ('error' in result) {
      setPending({ save: next, message: result.error, conflict: result.conflict });
      return false;
    }
    setLoaded({ kind: 'ready', raw: result.raw, save: next });
    setPending(null);
    setBoost(false);
    setActions([]);
    setOpenHubs([]);
    setSetup(false);
    return true;
  }

  function start(company: Company, seed: number) {
    if (loaded.raw !== null && !window.confirm('Replace the current browser save with this new run?')) return;
    const id = Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16).padStart(8, '0')).join('');
    persist(makeSave(createGame(seed, assumptions, company, id), (save?.revision ?? 0) + 1));
  }

  function advance() {
    if (!game || !plan || !save || pending) return;
    const next = advanceQuarter(game, plan);
    if ('error' in next) setError(next.error);
    else persist(makeSave(next.state, save.revision + 1));
  }

  async function importSave(file: File) {
    const request = ++imported.current;
    const incoming = await readSaveBackup(file);
    if (request !== imported.current) return;
    if ('error' in incoming) {
      setError(incoming.error);
      return;
    }
    if (loaded.raw !== null && !window.confirm('Replace the current browser save with the imported run?')) return;
    if (persist(makeSave(incoming.save.state, (save?.revision ?? 0) + 1))) {
      setNotice(incoming.migrationNotice ? `Run imported. ${incoming.migrationNotice}` : 'Run imported.');
    }
  }

  return (
    <>
      <header className="top">
        <Container size="lg" className="top-inner">
          <Text fw={800} className="brand">CRO<span>SIM</span></Text>
          <Group gap="xs" className="save-actions">
            {game && <Badge variant="outline" color="gray">Seed {game.rng.masterSeed}</Badge>}
            {loaded.raw !== null && <Button size="compact-sm" variant="subtle" color="gray" onClick={() => {
              downloadSave(save ? serializeSave(save) : loaded.raw, save ? 'cro-simulator-save.json' : 'cro-simulator-recovery.json');
            }}>Export save</Button>}
            <Button size="compact-sm" variant="subtle" color="gray" disabled={!!pending}
              onClick={() => fileInput.current?.click()}>Import save</Button>
            {game && !showSetup && <Button size="compact-sm" variant="default" disabled={!!pending}
              onClick={() => setSetup(true)}>New run</Button>}
          </Group>
          <input ref={fileInput} type="file" accept=".json,application/json" aria-label="Save file" hidden onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void importSave(file);
          }} />
        </Container>
      </header>
      <Container component="main" size="lg" className="workspace">
        {loaded.kind === 'invalid' || loaded.kind === 'unavailable' ? (
          <Alert className="save-message" color="orange" title={loaded.kind === 'invalid' ? 'Existing save could not be loaded' : 'Save unavailable'}>
            {loaded.message} {loaded.kind === 'invalid' && 'Export it for recovery, import a valid file, or explicitly replace it with a new run.'}
          </Alert>
        ) : null}
        {error && <Alert className="save-message" role="alert" color="red">{error}</Alert>}
        {saveNotice && <Text className="save-message" role="status" c="teal.3">{saveNotice}</Text>}
        {pending && (
          <Alert className="save-message" color="orange" title="Changes not saved">
            <Text size="sm">{pending.message}</Text>
            <Group mt="xs" gap="xs">
              {pending.conflict
                ? <Button size="xs" onClick={() => window.location.reload()}>Reload saved run</Button>
                : <Button size="xs" onClick={() => persist(pending.save)}>Retry save</Button>}
              <Button size="xs" variant="default" onClick={() => { setPending(null); setBoost(false); setActions([]); setOpenHubs([]); }}>Discard unsaved changes</Button>
            </Group>
          </Alert>
        )}
        {showSetup || !game || !rows ? <Setup onStart={start} onCancel={game ? () => setSetup(false) : undefined} blocked={!!pending} /> : (
        <>
        <div className="intro">
          <Text className="eyebrow">REVENUE OPERATIONS / NORTH AMERICA</Text>
          <Title order={1}>{game.company.name}</Title>
          <Text c="var(--muted)">
            {categories[game.company.category].label} · {pricingModels[game.company.pricing].label} · {focusLabel(game.company.focus)} focus
          </Text>
        </div>

        <DashboardMetrics row={rows[rows.length - 1]} primary />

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
                <Text size="sm" c="var(--muted)" mt="sm">
                  Board targets: close at or above {dollars(boardGoals(game.arr).arr)} ARR, burn no more than {dollars(boardGoals(game.arr).burn)}, and retain at least {percent(boardGoals(game.arr).retention)} net revenue.
                </Text>
                <div className="decision">
                  <Switch
                    label="Fund pipeline boost"
                    description={paid.generatedEligibleQuarter <= assumptions.horizon
                      ? `Pay now to qualify more opportunities for Quarter ${paid.generatedEligibleQuarter}.`
                      : 'New opportunities would mature after this run ends.'}
                    checked={boost}
                    disabled={!!pending}
                    onChange={(event) => setBoost(event.currentTarget.checked)}
                  />
                </div>
                <ForecastComparison baseline={baseline} paid={paid} boost={boost} />
                <Text size="sm" mb="sm"><a href="#expansion-title">Global expansion</a> · <a href="#personnel-title">Recruiting and personnel</a> · <a href="#org-title">Organization and leadership</a> · {actions.length + openHubs.length} queued</Text>
                <Button color="teal" disabled={!!pending} onClick={advance}>Advance quarter</Button>
              </>
            ) : game.phase !== 'playing' && <Text className="outcome" role="status">{outcomes[game.phase]}</Text>}
          </Paper>
          <QuarterClose result={game.lastResult} />
        </div>
        <section className="metrics-section" aria-labelledby="metrics-title">
          <Text className="eyebrow">EXECUTIVE DASHBOARD</Text>
          <Title order={2} id="metrics-title">Operating metrics</Title>
          <DashboardMetrics row={rows[rows.length - 1]} />
        </section>
        <Expansion game={game} openings={openHubs} blocked={!!pending} projection={(boost ? paid : baseline) ?? null}
          onOpenings={(next) => {
            setActions(actions.filter((action) => action.kind !== 'assign'
              || !openHubs.includes(territoryRegion(action.territory)) || next.includes(territoryRegion(action.territory))));
            setOpenHubs(next);
          }} />
        <Personnel key={`${game.gameId}:${quarter}`} game={game} actions={actions} openings={openHubs}
          projection={(boost ? paid : baseline) ?? null} onActions={setActions} blocked={!!pending} />
        <Organization key={`${game.gameId}:${quarter}:org`} game={game} plan={plan!} blocked={!!pending} onActions={setActions} />
        <div className="workspace-grid review-grid" key={game.gameId}>
          <Customers game={game} />
          <Qbr history={game.history} />
        </div>
        <DashboardHistory rows={rows} />
        <Text component="footer" size="xs" c="var(--muted)" className="footnote">
          One run saves to this browser; export a backup before clearing site data.
        </Text>
        </>
        )}
      </Container>
    </>
  );
}

const browserStorage = {
  getItem: (key: string) => window.localStorage.getItem(key),
  setItem: (key: string, value: string) => window.localStorage.setItem(key, value),
};

function downloadSave(raw: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
