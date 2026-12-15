import { useState } from 'react';
import { Button, Group, NativeSelect, Paper, Text, Title } from '@mantine/core';
import { regions } from '../engine/company';
import { departingEmployeeId } from '../engine/events';
import { forecast } from '../engine/game';
import type { GameState, QuarterPlan } from '../engine/game';
import { organization, ramp, repairReporting, reportingError } from '../engine/organization';
import type { ManagerId } from '../engine/organization';
import { personnelEffects, preparePersonnel, roles } from '../engine/people';
import type { Employee, PersonnelAction } from '../engine/people';
import { prepareHubs } from '../engine/regions';
import { dollars, percent, period } from './format';

export function Organization({ game, plan, blocked, onActions }: {
  game: GameState; plan: QuarterPlan; blocked: boolean; onActions: (actions: PersonnelAction[]) => void;
}) {
  const [selectedId, select] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const actions = plan.actions ?? [];
  const playing = game.phase === 'playing';
  const quarter = playing ? plan.targetQuarter : game.completedQuarter;
  const expansion = prepareHubs(game.hubs, plan.openHubs ?? [], quarter);
  const hubs = 'error' in expansion ? game.hubs : expansion.hubs;
  const prepared = preparePersonnel(game.employees, game.candidates, actions, quarter, hubs);
  const preparedEmployees = 'error' in prepared ? game.employees : prepared.employees;
  const departing = departingEmployeeId(game.pendingEvent, plan.eventChoice);
  const employees = departing === null ? preparedEmployees
    : repairReporting(preparedEmployees.filter(({ id }) => id !== departing)).employees;
  const roster = new Map(employees.map((employee) => [employee.id, employee]));
  const org = organization(employees, quarter);
  const cro = org.leaders.get('player')!;
  const overloaded = [...org.leaders.values()].filter(({ overload }) => overload > 0).length;
  const rampingLeader = employees.some((employee) => org.leaders.has(employee.id) && ramp(employee, quarter) < 1);
  const coverage = personnelEffects(employees, quarter, game.arr);
  const original = actions.filter(({ kind }) => kind !== 'report');
  const comparison = playing ? forecast(game, { ...plan, actions: original }) : null;
  const projection = playing ? forecast(game, plan) : null;
  const selected = roster.get(selectedId ?? -1);

  function submit(employee: Employee, managerId: ManagerId) {
    const error = reportingError(employee, managerId, roster);
    if (error) { setMessage(error); return; }
    const next: PersonnelAction[] = [...actions.filter((action) => !(action.kind === 'report' && action.id === employee.id)),
      { kind: 'report', id: employee.id, managerId }];
    const validation = preparePersonnel(game.employees, game.candidates, next, quarter, hubs);
    if ('error' in validation) setMessage(validation.error);
    else { setMessage(''); onActions(next); }
  }

  function renderReports(managerId: ManagerId) {
    const leader = org.leaders.get(managerId);
    if (!leader?.children.length) return null;
    return <ul className="org-branches">{leader.children.map((employee) => {
      const team = org.leaders.get(employee.id);
      return <li key={employee.id}>
        <div className="org-node">
          <div><strong>{employee.name}</strong><Text size="xs" c="var(--muted)">{roles[employee.role][0]} · {percent(employee.morale)} morale</Text></div>
          {playing && !blocked && <Button size="compact-xs" variant="subtle" color="teal" aria-label={`Edit reporting for ${employee.name}`}
            aria-pressed={selected?.id === employee.id} onClick={() => { select(employee.id); setMessage(''); }}>Edit reporting</Button>}
          {team && <Text size="xs" c={team.overload ? 'orange.3' : 'var(--muted)'}>
            {team.children.length} / {team.span} direct reports · {percent(team.coaching)} coaching{team.overload > 0 ? ' · Over capacity' : ''}
          </Text>}
          {selected?.id === employee.id && playing && <ReportingEditor key={employee.managerId} employee={employee} roster={roster}
            blocked={blocked} onQueue={(managerId) => submit(employee, managerId)} />}
        </div>
        {renderReports(employee.id)}
      </li>;
    })}</ul>;
  }

  return <Paper component="section" withBorder className="surface history org-section" aria-labelledby="org-title">
    <Text className="eyebrow">ORGANIZATION · NORTH AMERICA</Text>
    <Title order={2} id="org-title">Organization and leadership</Title>
    <div className="workspace-grid review-grid">
      <section aria-labelledby="reporting-title">
        <Title order={3} id="reporting-title">{playing ? 'Planned reporting tree' : 'Final reporting tree'}</Title>
        <div className="org-node">
          <strong>You · Chief revenue officer</strong>
          <Text size="sm" c={cro.overload ? 'orange.3' : 'var(--muted)'}>
            {cro.children.length} / {cro.span} direct reports · {percent(cro.coaching)} coaching{cro.overload > 0 ? ' · Over capacity' : ''}
          </Text>
        </div>
        {renderReports('player')}
        {message && <Text role="alert" c="orange.3">{message}</Text>}
      </section>
      <section aria-labelledby="leadership-forecast-title">
        <Title order={3} id="leadership-forecast-title">{playing ? `${period(quarter)} leadership forecast` : 'Leadership coverage'}</Title>
        {comparison && projection && <>
          <Text size="sm" c="var(--muted)">Compares the same staffing and pipeline plan with and without your queued reporting edits.</Text>
          <table className="org-forecast">
            <thead><tr><th scope="col">Base case</th><th scope="col">Before edits</th><th scope="col">Planned</th></tr></thead>
            <tbody>
              <tr><th scope="row">CRO direct reports</th><td>{comparison.croReports} / {cro.span}</td><td>{projection.croReports} / {cro.span}</td></tr>
              <tr><th scope="row">Average effective AE coaching</th><td>{rate(comparison.aeCoaching)}</td><td>{rate(projection.aeCoaching)}</td></tr>
              <tr><th scope="row">Eligible deal win odds</th><td>{rate(comparison.base.winProbability)}</td><td>{rate(projection.base.winProbability)}</td></tr>
              <tr><th scope="row">New ARR</th><td>{dollars(comparison.base.newArr)}</td><td>{dollars(projection.base.newArr)}</td></tr>
            </tbody>
          </table>
          {rampingLeader && <Text size="sm" c="var(--muted)">A new leader is still ramping. Delegation can free up CRO capacity while lowering AE coaching and deal win odds in the near term.</Text>}
        </>}
        {projection && projection.regions.length > 1
          ? <dl className="actuals">{projection.regions.map((region) => <div key={region.region}>
            <dt>{regions[region.region]} technical / enablement / customer success</dt>
            <dd>{percent(region.technical)} / {percent(region.enablement)} / {percent(region.csm)}</dd>
          </div>)}<div><dt>Leaders over capacity</dt><dd>{overloaded}</dd></div></dl>
          : <dl className="actuals">
          <div><dt>Technical coverage</dt><dd>{percent(coverage.technical)}</dd></div>
          <div><dt>Enablement</dt><dd>{percent(coverage.enablement)}</dd></div>
          <div><dt>Customer success coverage</dt><dd>{percent(coverage.csm)}</dd></div>
          <div><dt>Leaders over capacity</dt><dd>{overloaded}</dd></div>
        </dl>}
        <Text size="sm" mt="sm" c="var(--muted)">
          {overloaded ? 'Delegate to a leader with spare capacity. Overloaded spans reduce coaching and morale.'
            : 'Spans are within capacity. Compare coaching before changing who reports to whom.'}
          {' '}New leaders ramp into their coaching impact. AEs under a frontline manager and VP receive 80% manager and 20% VP coaching.
        </Text>
        {(projection ? projection.regions.some((row) => row.quota > 0 && row.technical < 1) : coverage.aEs.length > 0 && coverage.technical < 1) && <Text size="sm" mt="xs" c="var(--muted)">Consider more sales engineering or forward-deployed support to improve technical coverage and win odds.</Text>}
        {(projection ? projection.regions.some((row) => row.quota > 0 && row.enablement < 1) : coverage.aEs.length > 0 && coverage.enablement < 1) && <Text size="sm" mt="xs" c="var(--muted)">Enablement hires can raise win odds as they ramp.</Text>}
        {game.arr > 0 && coverage.csm < 1 && <Text size="sm" mt="xs" c="var(--muted)">Add customer success capacity to support adoption and renewals.</Text>}
      </section>
    </div>
  </Paper>;
}

const rate = (value: number | null) => value === null ? '—' : percent(value);

function ReportingEditor({ employee, roster, blocked, onQueue }: {
  employee: Employee; roster: ReadonlyMap<number, Employee>; blocked: boolean; onQueue: (managerId: ManagerId) => void;
}) {
  const [manager, setManager] = useState(employee.managerId);
  const options = [{ value: 'player', label: 'You · Chief revenue officer' },
    ...[...roster.values()].filter(({ id }) => !reportingError(employee, id, roster))
      .map(({ id, name, role }) => ({ value: String(id), label: `${name} · ${roles[role][0]}` }))];
  const selectedManager = options.some(({ value }) => value === String(manager)) ? manager : employee.managerId;
  return <Group align="end" className="org-editor">
    <NativeSelect label={`Reports to · ${employee.name}`} value={selectedManager} data={options} disabled={blocked}
      onChange={(event) => setManager(event.currentTarget.value === 'player' ? 'player' : Number(event.currentTarget.value))} />
    <Button variant="light" color="teal" disabled={blocked || selectedManager === employee.managerId} onClick={() => onQueue(selectedManager)}>Queue reporting change</Button>
  </Group>;
}
