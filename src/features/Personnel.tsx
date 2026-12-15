import { useState } from 'react';
import { Button, NativeSelect, NumberInput, Paper, Text, Title } from '@mantine/core';
import type { Forecast, GameState } from '../engine/game';
import { benchmark, preparePersonnel, promotion, ramp, roles, territories, territoryRegion, workRegion } from '../engine/people';
import type { Compensation, Employee, PersonnelAction, Profile, Territory } from '../engine/people';
import { prepareHubs } from '../engine/regions';
import type { Hub, Region } from '../engine/regions';
import { dollars, percent, period } from './format';

type Props = {
  game: GameState; actions: PersonnelAction[]; projection: Forecast | null;
  openings: Region[];
  onActions: (actions: PersonnelAction[]) => void; blocked: boolean;
};

export function Personnel({ game, actions, projection, openings, onActions, blocked }: Props) {
  const quarter = game.completedQuarter + 1;
  const [candidateId, setCandidate] = useState(game.candidates[0]?.id ?? -1);
  const [employeeId, setEmployee] = useState(game.employees[0]?.id ?? -1);
  const [message, setMessage] = useState('');
  const candidate = game.candidates.find(({ id }) => id === candidateId);
  const employee = game.employees.find(({ id }) => id === employeeId);
  const ready = game.phase === 'playing' && !blocked;
  const expansion = prepareHubs(game.hubs, openings, quarter);
  const hubs = 'error' in expansion ? game.hubs : expansion.hubs;
  const prepared = preparePersonnel(game.employees, game.candidates, actions, quarter, hubs);
  const nextRoster = 'error' in prepared ? game.employees : prepared.employees;

  function change(next: PersonnelAction[]) {
    const validation = preparePersonnel(game.employees, game.candidates, next, quarter, hubs);
    if ('error' in validation) setMessage(validation.error);
    else { setMessage(''); onActions(next); }
  }

  return <section className="personnel-section" aria-labelledby="personnel-title">
    <Text className="eyebrow">PEOPLE OPERATIONS</Text>
    <Title order={2} id="personnel-title">Recruiting and personnel</Title>
    <div className="workspace-grid review-grid">
      <Paper component="section" withBorder className="surface history" aria-labelledby="market-title">
        <Title order={2} id="market-title">Recruiting marketplace</Title>
        <Text size="sm" c="var(--muted)">{game.candidates.length ? `Offers expire after ${period(quarter)}. Hire at 90% or more of expected total compensation.` : 'No candidates available.'}</Text>
        {candidate && <>
          <NativeSelect label="Inspect candidate" value={candidate.id} onChange={(event) => setCandidate(Number(event.currentTarget.value))}
            data={game.candidates.map((person) => ({ value: String(person.id), label: `${roles[person.role][0]} · ${person.name}${person.region ? ` · ${person.region}` : ''}` }))} />
          <ProfileDetail person={candidate} />
          <Text size="sm">Expected annual compensation: {dollars(candidate.expectedComp.baseAnnual + candidate.expectedComp.variableAnnual)} OTE</Text>
          <CompEditor key={candidate.id} initial={candidate.expectedComp} disabled={!ready || actions.some(({ kind, id }) => kind === 'hire' && id === candidate.id)}
            label="Queue hire" onSave={(comp) => change([...actions, { kind: 'hire', id: candidate.id, comp }])} />
        </>}
      </Paper>
      <Paper component="section" withBorder className="surface history" aria-labelledby="roster-title">
        <Title order={2} id="roster-title">Current roster</Title>
        <Text size="sm" c="var(--muted)">{game.employees.length} employees · {game.employees.filter(({ role }) => role === 'AE').length} AEs</Text>
        {employee && <>
          <NativeSelect label="Inspect employee" value={employee.id} onChange={(event) => setEmployee(Number(event.currentTarget.value))}
            data={game.employees.map((person) => ({ value: String(person.id), label: `${roles[person.role][0]} · ${person.name}` }))} />
          <dl className="actuals">
            <div><dt>{game.phase === 'playing' ? `${period(quarter)} role ramp` : 'Final role ramp'}</dt><dd>{percent(ramp(employee, game.phase === 'playing' ? quarter : game.completedQuarter))}</dd></div>
            <div><dt>Morale</dt><dd>{percent(employee.morale)}</dd></div>
            <div><dt>Annual base</dt><dd>{dollars(employee.comp.baseAnnual)}</dd></div>
            <div><dt>Annual target variable</dt><dd>{dollars(employee.comp.variableAnnual)}</dd></div>
          </dl>
          <Text size="sm" c="var(--muted)">{employee.location} · {employee.territory ? territories[employee.territory] : 'Unassigned'}</Text>
          {ready && <EmployeeEditor key={employee.id} employee={employee} hubs={hubs}
            onQueue={(action) => change([...actions, action])} />}
        </>}
      </Paper>
    </div>
    {game.phase === 'playing' && <Paper component="section" withBorder className="surface history" aria-labelledby="staffing-title">
      <Title order={2} id="staffing-title">Staffing plan · {period(quarter)}</Title>
      {message && <Text role="alert" c="orange.3">{message}</Text>}
      {projection && <dl className="actuals">
        <div><dt>Starting headcount</dt><dd>{projection.headcount}</dd></div>
        <div><dt>Quarterly base payroll</dt><dd>{dollars(projection.basePayroll)}</dd></div>
        <div><dt>One-time severance</dt><dd>{dollars(projection.severance)}</dd></div>
        <div><dt>Projected closing cash</dt><dd>{dollars(projection.base.endCash)}</dd></div>
      </dl>}
      {actions.length ? <ul className="staffing-actions">{actions.map((action, index) => {
        const person = [...game.employees, ...game.candidates].find(({ id }) => id === action.id);
        const labels = { hire: 'Hire', fire: 'Fire', comp: 'Adjust pay', promote: 'Promote', assign: 'Reassign', report: 'Change reporting' };
        return <li key={`${action.kind}:${action.id}`}>
          <span>{labels[action.kind]} · {person?.name}{action.kind === 'assign' ? ` → ${action.territory ? territories[action.territory] : 'Unassigned'}` : ''}
            {action.kind === 'report' ? ` → ${action.managerId === 'player' ? 'CRO' : [...game.employees, ...game.candidates].find(({ id }) => id === action.managerId)?.name}` : ''}
            {'comp' in action ? ` · ${dollars(action.comp.baseAnnual + action.comp.variableAnnual)} OTE` : ''}</span>
          <Button variant="subtle" size="compact-xs" disabled={blocked} onClick={() => change(actions.filter((_, item) => item !== index))}
            aria-label={`Remove ${labels[action.kind].toLowerCase()} for ${person?.name}`}>Remove</Button>
        </li>;
      })}</ul> : <Text size="sm" c="var(--muted)">No personnel changes queued. Changes apply when you advance the quarter.</Text>}
      {!!actions.length && <details><summary>Projected roster and ramp</summary>
        <ul>{nextRoster.map((person) => <li key={person.id}>{person.name} · {roles[person.role][0]} · {percent(ramp(person, quarter))} ramp</li>)}</ul>
      </details>}
    </Paper>}
  </section>;
}

function ProfileDetail({ person }: { person: Profile }) {
  const skill = roles[person.role][3];
  return <dl className="actuals">
    <div><dt>Location and experience</dt><dd>{person.location} · {person.experience} yrs</dd></div>
    <div><dt>Prior domain</dt><dd>{person.domain}</dd></div>
    <div><dt>Role skill · {skill}</dt><dd>{percent(person.attributes[skill])}</dd></div>
    <div><dt>Potential / variability</dt><dd>{percent(person.attributes.potential)} / {percent(person.attributes.variability)}</dd></div>
  </dl>;
}

function CompEditor({ initial, disabled, label, onSave }: { initial: Compensation; disabled?: boolean; label: string; onSave: (comp: Compensation) => void }) {
  const [base, setBase] = useState<number | string>(initial.baseAnnual / 100);
  const [variable, setVariable] = useState<number | string>(initial.variableAnnual / 100);
  return <>
    <div className="staffing-pay">
      <NumberInput label={`${label} annual base (USD)`} value={base} onChange={setBase} min={0.01} max={10_000_000} decimalScale={2} disabled={disabled} />
      <NumberInput label={`${label} annual variable (USD)`} value={variable} onChange={setVariable} min={0} max={10_000_000} decimalScale={2} disabled={disabled} />
    </div>
    <Button variant="light" color="teal" size="compact-sm" disabled={disabled || typeof base !== 'number' || typeof variable !== 'number'}
      onClick={() => onSave({ baseAnnual: Math.round(Number(base) * 100), variableAnnual: Math.round(Number(variable) * 100) })}>{label}</Button>
  </>;
}

function EmployeeEditor({ employee, hubs, onQueue }: { employee: Employee; hubs: Hub[]; onQueue: (action: PersonnelAction) => void }) {
  const [kind, setKind] = useState('comp');
  const [territory, setTerritory] = useState(employee.territory ?? '');
  const destination = promotion(employee.role);
  const offer = destination && benchmark(destination, workRegion(employee));
  const choices = (Object.keys(territories) as Territory[]).filter((entry) => hubs.some(({ region }) => region === territoryRegion(entry)));
  const destinationTerritory = choices.includes(territory as Territory) ? territory as Territory : null;
  const promotionComp = offer && {
    ...offer, baseAnnual: Math.max(offer.baseAnnual, employee.comp.baseAnnual + employee.comp.variableAnnual - offer.variableAnnual),
  };
  return <div className="staffing-editor">
    <NativeSelect label="Personnel action" value={kind} onChange={(event) => setKind(event.currentTarget.value)} data={[
      { value: 'comp', label: 'Adjust compensation' }, { value: 'fire', label: 'Fire' },
      ...(destination ? [{ value: 'promote', label: `Promote to ${roles[destination][0]}` }] : []),
      ...(employee.role === 'AE' ? [{ value: 'assign', label: 'Reassign territory' }] : []),
    ]} />
    {kind === 'comp' && <CompEditor initial={employee.comp} label="Queue pay change" onSave={(comp) => onQueue({ kind: 'comp', id: employee.id, comp })} />}
    {kind === 'promote' && promotionComp && <CompEditor initial={promotionComp} label="Queue promotion"
      onSave={(comp) => onQueue({ kind: 'promote', id: employee.id, comp })} />}
    {kind === 'fire' && <Button mt="xs" variant="light" color="orange" size="compact-sm" onClick={() => onQueue({ kind: 'fire', id: employee.id })}>Queue dismissal</Button>}
    {kind === 'assign' && <>
      <NativeSelect label="Destination territory" value={destinationTerritory ?? ''} onChange={(event) => setTerritory(event.currentTarget.value)}
        data={[...choices.map((value) => ({ value, label: territories[value] })), { value: '', label: 'Unassigned' }]} />
      <Button mt="xs" variant="light" color="teal" size="compact-sm" onClick={() => onQueue({ kind: 'assign', id: employee.id, territory: destinationTerritory })}>Queue reassignment</Button>
    </>}
  </div>;
}
