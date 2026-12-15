import { useEffect, useRef, useState } from 'react';
import { Alert, Badge, Button, Container, Group, Paper, Text, Title } from '@mantine/core';
import { assumptions } from './engine/assumptions';
import { categories, focusLabel, pricingModels } from './engine/company';
import type { Company } from './engine/company';
import { dashboardHistory } from './engine/dashboard';
import { advanceQuarter, boardGoals, createGame, forecast } from './engine/game';
import type { Forecast, QuarterResult } from './engine/game';
import type { PersonnelAction } from './engine/people';
import { preparePersonnel, territoryRegion } from './engine/people';
import type { Region } from './engine/regions';
import { prepareHubs } from './engine/regions';
import { Customers } from './features/Customers';
import { DashboardHistory, DashboardMetrics } from './features/Dashboard';
import { Expansion } from './features/Expansion';
import { FinalScorecard } from './features/FinalScorecard';
import { confidenceOf, departingEmployeeId, eventCopy, eventId } from './engine/events';
import type { EventChoice } from './engine/events';
import { customerName } from './engine/customers';
import { dollars, percent, period } from './features/format';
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

function ForecastComparison({ options, selected }: { options: { label: string; preview: Forecast | null }[]; selected: Forecast | null }) {
  const metrics: [string, (preview: Forecast) => string][] = [
    ['Event cost', (preview) => wholeUsd.format(preview.eventCost / 100)],
    ['Financing cash', (preview) => dollars(preview.financing)],
    ['New opportunities', (preview) => count(preview.base.generated)],
    ['Average win odds', (preview) => preview.base.winProbability === null ? '—' : percent(preview.base.winProbability)],
    ['Closing ARR', (preview) => dollars(preview.base.endArr)],
    ['New-customer acquisition', (preview) => dollars(preview.base.acquisition)],
    ['Net burn', (preview) => dollars(preview.base.netBurn)],
    ['Closing cash', (preview) => dollars(preview.base.endCash)],
  ];
  const range = !selected ? null : selected.low.newArr === selected.high.newArr
    ? dollars(selected.low.newArr) : `${dollars(selected.low.newArr)}–${dollars(selected.high.newArr)}`;
  return (
    <section aria-labelledby="forecast-title" className="forecast">
      <Title id="forecast-title" order={3}>Compare forecast scenarios</Title>
      <table aria-label="Forecast scenarios">
        <thead>
          <tr>
            <th scope="col">Base case</th>
            {options.map(({ label, preview }) => <th key={label} scope="col" className={preview && selected === preview ? 'selected' : undefined}>{label}</th>)}
          </tr>
        </thead>
        <tbody>
          {metrics.map(([label, format]) => <tr key={label}><th scope="row">{label}</th>
            {options.map((option) => <td key={option.label}>{option.preview ? format(option.preview) : '—'}</td>)}
          </tr>)}
        </tbody>
      </table>
      <Text size="sm" c="var(--muted)" className="forecast-note">
        {range ? `Current-quarter new ARR scenario: ${range}.` : 'Choose an available response to see its new ARR scenario.'}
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
            <div><dt>{result.eventCost === undefined ? 'Campaign cost' : 'Event cost'}</dt><dd>{dollars(result.eventCost ?? result.campaignCost)}</dd></div>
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

export function App() {
  const [loaded, setLoaded] = useState<LoadedSave>(() => loadSave(browserStorage));
  const [setup, setSetup] = useState(false);
  const [response, setResponse] = useState<EventChoice['optionId']>();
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
  const event = game?.pendingEvent;
  const copy = event && eventCopy[event.kind];
  const choiceFor = (optionId: EventChoice['optionId']): EventChoice | undefined =>
    event ? { eventId: eventId(quarter, event.kind), optionId } : undefined;
  const choice = response && choiceFor(response);
  const departing = departingEmployeeId(event, choice);
  const effectiveActions = actionsForDeparture(actions, departing);
  const plan = game ? { gameId: game.gameId, targetQuarter: quarter, actions: effectiveActions, openHubs,
    ...(choice && { eventChoice: choice }) } : null;
  const preview = (optionId: EventChoice['optionId']) => {
    if (!game || !plan) return null;
    const eventChoice = choiceFor(optionId);
    return forecast(game, { ...plan, actions: actionsForDeparture(actions, departingEmployeeId(event, eventChoice)), eventChoice });
  };
  const decline = preview('decline');
  const respond = event ? preview('respond') : null;
  const selected = event ? response === 'respond' ? respond : response === 'decline' ? decline : null : decline;
  const needsResponse = Boolean(event && !response);
  const projection = needsResponse && game && plan ? forecast(game, plan) : selected;
  const target = event?.kind === 'attrition' ? game?.employees.find(({ id }) => id === event.subject)?.name
    : event?.kind === 'major-deal' ? customerName(`deal-${event.subject}`)
    : event?.kind === 'escalation' ? customerName(event.subject)
    : event?.kind === 'board' ? 'Board confidence and company-wide pipeline'
    : event?.kind === 'fundraising' ? 'Company cash'
    : event?.kind === 'competition' ? 'All eligible deals' : 'Company-wide pipeline';
  const funding = game?.history.filter(({ financing }) => Boolean(financing)) ?? [];
  const rows = game ? dashboardHistory(game) : null;
  const showSetup = setup || !game;
  const earlyTarget = game?.history.find(({ quarter, endArr }) => quarter < assumptions.horizon && endArr >= assumptions.targetArr);
  const view = showSetup ? 'setup' : `${game.gameId}:${game.completedQuarter}`;
  const priorView = useRef(view);
  const focusId = showSetup ? 'setup-title' : game.phase === 'playing' ? 'plan-title' : 'scorecard-title';
  useEffect(() => {
    if (priorView.current === view) return;
    priorView.current = view;
    document.getElementById(focusId)?.focus();
  }, [view, focusId]);

  function actionsForDeparture(queued: PersonnelAction[], departing: number | null) {
    return queued.filter((action) => !reportsToDeparting(action, departing));
  }

  function reportsToDeparting(action: PersonnelAction, employeeId: number | null) {
    return action.kind === 'report' && action.managerId === employeeId;
  }

  function updateActions(next: PersonnelAction[]): string | null {
    if (!game) return null;
    const updatedReports = new Set(next.filter((action) => action.kind === 'report').map(({ id }) => id));
    const unavailable = new Set([
      ...actions.filter((action) => action.kind === 'hire' && !next.includes(action)).map(({ id }) => id),
      ...next.filter((action) => action.kind === 'fire').map(({ id }) => id),
    ]);
    const draft = [
      ...actions.filter((action) => next.includes(action) || (reportsToDeparting(action, departing) && !updatedReports.has(action.id))),
      ...next.filter((action) => !actions.includes(action)),
    ].filter((action) => action.kind !== 'report' || (!unavailable.has(action.id)
      && (action.managerId === 'player' || !unavailable.has(action.managerId))));

    const expansion = prepareHubs(game.hubs, openHubs, quarter);
    const hubs = 'error' in expansion ? game.hubs : expansion.hubs;
    const validate = (queued: PersonnelAction[]) => preparePersonnel(game.employees, game.candidates, queued, quarter, hubs);
    const canceledPromotion = actions.some((action) => action.kind === 'promote' && !next.includes(action));
    const queued: PersonnelAction[] = [];
    for (const action of draft) {
      if (canceledPromotion && action.kind === 'report' && 'error' in validate([...queued, action])) continue;
      queued.push(action);
    }
    const result = validate(actionsForDeparture(queued, departing));
    if ('error' in result) return result.error;
    setActions(queued);
    return null;
  }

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
    setResponse(undefined);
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
    if (!game || !plan || !save || pending || needsResponse) return;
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
      <a className="skip-link" href="#main-content">Skip to main content</a>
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
      <Container component="main" id="main-content" tabIndex={-1} size="lg" className="workspace">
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
              <Button size="xs" variant="default" onClick={() => { setPending(null); setResponse(undefined); setActions([]); setOpenHubs([]); }}>Discard unsaved changes</Button>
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
          {earlyTarget && <Badge mt="xs" color="teal" variant="light">$100M ARR reached early · {period(earlyTarget.quarter)}</Badge>}
        </div>

        <DashboardMetrics row={rows[rows.length - 1]} primary />
        <FinalScorecard game={game} row={rows[rows.length - 1]} />

        <div className={game.phase === 'playing' ? 'workspace-grid' : undefined}>
          {game.phase === 'playing' && <Paper component="section" withBorder className="surface plan" aria-labelledby="plan-title">
            <Group justify="space-between" align="flex-start">
              <div>
                <Text className="eyebrow">OPERATING PLAN</Text>
                <Title id="plan-title" order={2} tabIndex={-1}>Quarter {quarter} of {assumptions.horizon}</Title>
              </div>
              <Badge variant="light" color="teal">{turnLabel(quarter)}</Badge>
            </Group>
            <Text size="sm" c="var(--muted)" mt="sm">
              Board confidence: {confidenceOf(game)}/100. Board targets: grow ARR by 10% to at least {dollars(boardGoals(game.arr).arr)} and burn no more than {dollars(boardGoals(game.arr).burn)}.
            </Text>
            {event && copy ? <fieldset className="decision" disabled={!!pending}>
              <legend>{copy[0]}{event.kind === 'fundraising' && ` · ${dollars(event.amount)}`}</legend>
              <Text size="sm">Target: {target}</Text>
              <div><label><input type="radio" name="event" checked={response === 'decline'} disabled={!decline}
                onChange={() => setResponse('decline')} /> {copy[2]}</label>
                <Text size="sm" c="var(--muted)">{copy[4]}{event.kind === 'attrition' && ' Queued reporting changes to this employee are ignored while this response is selected.'}</Text></div>
              <div><label><input type="radio" name="event" checked={response === 'respond'} disabled={!respond}
                onChange={() => setResponse('respond')} /> {copy[1]}{copy[5] > 0 && ` · ${dollars(copy[5])}`}</label>
                <Text size="sm" c="var(--muted)">{event.kind === 'board' && quarter === assumptions.horizon
                  ? '+5 board confidence at close. There is no next quarter for a pipeline penalty.'
                  : copy[3]}{!respond && ' Unavailable with the current plan.'}</Text></div>
            </fieldset> : <Text size="sm" my="sm">No strategic event this quarter.</Text>}
            {funding.length > 0 && <Text size="sm" my="sm">
              Last financing: {dollars(funding.at(-1)!.financing!)} in {period(funding.at(-1)!.quarter)}.
              {' '}{quarter - funding.at(-1)!.quarter < 6 ? 'Financing cooldown is active.' : 'Financing cooldown has ended.'}
            </Text>}
            <ForecastComparison options={copy ? [{ label: copy[2], preview: decline }, { label: copy[1], preview: respond }]
              : [{ label: 'Current plan', preview: decline }]} selected={selected} />
            <Text size="sm" mb="sm"><a href="#expansion-title">Global expansion</a> · <a href="#personnel-title">Recruiting and personnel</a> · <a href="#org-title">Organization and leadership</a> · {effectiveActions.length + openHubs.length} queued</Text>
            {needsResponse && <Text id="event-response-required" size="sm" mb="xs">Choose a response to the strategic event before advancing.</Text>}
            <Button color="teal" disabled={!!pending || !selected} aria-describedby={needsResponse ? 'event-response-required' : undefined}
              onClick={advance}>Advance quarter</Button>
          </Paper>}
          <QuarterClose result={game.lastResult} />
        </div>
        <section className="metrics-section" aria-labelledby="metrics-title">
          <Text className="eyebrow">EXECUTIVE DASHBOARD</Text>
          <Title order={2} id="metrics-title">Operating metrics</Title>
          <DashboardMetrics row={rows[rows.length - 1]} />
        </section>
        <Expansion game={game} openings={openHubs} blocked={!!pending} projection={projection}
          onOpenings={(next) => {
            setActions((queued) => queued.filter((action) => action.kind !== 'assign'
              || !openHubs.includes(territoryRegion(action.territory)) || next.includes(territoryRegion(action.territory))));
            setOpenHubs(next);
          }} />
        <Personnel key={`${game.gameId}:${quarter}`} game={game} actions={effectiveActions} openings={openHubs}
          projection={projection} onActions={updateActions} blocked={!!pending} />
        <Organization key={`${game.gameId}:${quarter}:org`} game={game} plan={plan!} blocked={!!pending} onActions={updateActions} />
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
