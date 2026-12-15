import { useState } from 'react';
import { NativeSelect, Paper, Text, Title } from '@mantine/core';
import { regions } from '../engine/company';
import { customerName } from '../engine/customers';
import { eventCopy } from '../engine/events';
import { retentionMovements } from '../engine/finance';
import type { QuarterResult } from '../engine/game';
import { DealDetail } from './DealDetail';
import { dollars, percent, period } from './format';

const retention = (value: number | null) => value === null ? '—' : percent(value);
const amount = (cents: number) => `${cents < 0 ? '−' : ''}${dollars(Math.abs(cents))}`;
const formatEstimate = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });

export function Qbr({ history }: { history: QuarterResult[] }) {
  const [selected, setSelected] = useState('');
  const result = history.find(({ quarter }) => String(quarter) === selected) ?? history.at(-1);
  const funding = history.filter(({ financing }) => Boolean(financing));
  return (
    <Paper component="section" withBorder className="surface history" aria-labelledby="qbr-title">
      <Text className="eyebrow">BOARD REVIEW</Text>
      <Title order={2} id="qbr-title">Quarterly business review</Title>
      {result ? <>
        <NativeSelect label="Review quarter" value={selected} onChange={(event) => setSelected(event.currentTarget.value)}
          data={[{ value: '', label: `Latest · ${period(history.at(-1)!.quarter)}` },
            ...history.slice(0, -1).reverse().map(({ quarter }) => ({ value: String(quarter), label: period(quarter) }))]} />
        <Review result={result} openingConfidence={history.find(({ quarter }) => quarter === result.quarter - 1)?.review?.confidence ?? 65} />
        {funding.length > 0 && <Text size="sm" mt="sm">Financing history: {funding.map(({ quarter, financing }) =>
          `${period(quarter)} · ${dollars(financing!)}`).join('; ')}.</Text>}
      </> : <Text size="sm" c="var(--muted)">Close the first quarter to review actuals, the committed forecast, and board targets.</Text>}
    </Paper>
  );
}

function Review({ result, openingConfidence }: { result: QuarterResult; openingConfidence: number }) {
  const { review, quarter, ledger, event, financing, eventCost } = result;
  const { expansion, contraction, churn } = retentionMovements(ledger);
  const setup = result.regions?.reduce((sum, row) => sum + row.setup, 0) ?? 0;
  const upkeep = result.regions?.reduce((sum, row) => sum + row.upkeep, 0) ?? 0;
  const acquisition = -(ledger.find(({ ledger, source }) => ledger === 'cash' && source === 'acquisition')?.cents ?? 0);
  const bookRows: [string, number | null][] = [
    ['Opening ARR', result.openingArr], ['New ARR', result.newArr], ['Expansion', review ? expansion : null],
    ['Contraction', review ? -contraction : null], ['Churn', review ? -churn : null], ['Closing ARR', result.endArr],
    ['Opening cash', result.openingCash], ['Invoice collections', result.collections],
    ['Operating outflows', -(result.outflows - setup - upkeep - acquisition - (eventCost ?? 0))],
    ...(acquisition ? [['New-customer acquisition', -acquisition]] as [string, number][] : []),
    ...(result.regions ? [['Hub setup', -setup], ['Hub upkeep', -upkeep]] as [string, number][] : []),
    ...(eventCost ? [['Strategic event cost', -eventCost]] as [string, number][] : []),
    ...(financing !== undefined ? [['Financing cash', financing]] as [string, number][] : []),
    ['Closing cash', result.endCash],
  ];
  return <>
    {review ? <>
      <Text className="close-note" size="sm">
        {result.closedWon} of {result.eligibleDeals} eligible deals won, adding {dollars(result.newArr)} in new ARR.
        {' '}Renewals added {dollars(expansion)} from expansion and offset growth by {dollars(contraction + churn)} from contraction and churn.
        {' '}Signed bookings were {dollars(result.bookings)}; cash collected from due invoices was {dollars(result.collections)}.
      </Text>
      <Text size="sm">
        {event ? `${eventCopy[event.event.kind][0]}: ${eventCopy[event.event.kind][event.option === 'respond' ? 1 : 2]}${event.targetName ? ` · ${event.targetName}` : ''}. ${eventCopy[event.event.kind][event.option === 'respond' ? 3 : 4]}`
          : result.campaignCost > 0
          ? `Pipeline boost cost ${dollars(result.campaignCost)} this quarter. The committed forecast estimated ${formatEstimate.format(review.planForecast.base.generated - review.baselineGenerated)} additional future opportunities versus no spend; it did not change this quarter’s win odds.`
          : ''}
        {' '}The team generated {result.generated} opportunities
        {result.personnel && result.generated > 0
          ? `: ${Object.entries(result.personnel.generatedByQuarter).map(([turn, count]) => `${count} for ${period(Number(turn))}`).join(', ')}.`
          : result.generated > 0 ? ` for ${period(result.generatedEligibleQuarter)}.` : '.'}
      </Text>
      {financing !== undefined && <Text size="sm" mt="sm">
        Board response: confidence moved from {openingConfidence}/100 to {review.confidence}/100.
        {' '}ARR target {result.endArr >= review.goals.arr ? 'met (+4)' : 'missed (−6)'}; burn target {result.netBurn <= review.goals.burn ? 'met (+4)' : 'missed (−6)'}.
        {result.nrr !== null && (result.nrr >= 1 ? ' NRR earned +3.' : result.nrr < review.goals.retention ? ' NRR cost 3 points.' : '')}
        {event?.event.kind === 'board' && (event.option === 'respond' ? ' Austerity added 5 points.' : ' Declining austerity cost 5 points.')}
      </Text>}
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Forecast and board scorecard">
        <table className="comparison scorecard">
          <caption>{period(quarter)} scorecard · Board confidence {review.confidence}/100</caption>
          <thead><tr><th scope="col">Metric</th><th scope="col">Committed forecast</th><th scope="col">Actual</th><th scope="col">Board target</th></tr></thead>
          <tbody>
            <tr><th scope="row">Closing ARR</th><td>{dollars(review.planForecast.base.endArr)}</td><td>{dollars(result.endArr)}</td><Goal target={`≥ ${dollars(review.goals.arr)}`} met={result.endArr >= review.goals.arr} /></tr>
            <tr><th scope="row">Net burn</th><td>{amount(review.planForecast.base.netBurn)}</td><td>{amount(result.netBurn)}</td><Goal target={`≤ ${dollars(review.goals.burn)}`} met={result.netBurn <= review.goals.burn} /></tr>
            <tr><th scope="row">Closing cash</th><td>{dollars(review.planForecast.base.endCash)}</td><td>{dollars(result.endCash)}</td><td>—</td></tr>
            <tr><th scope="row">Quarterly NRR</th><td>{retention(review.planForecast.base.nrr)}</td><td>{retention(result.nrr)}</td><Goal target={`≥ ${percent(review.goals.retention)}`} met={result.nrr === null ? null : result.nrr >= review.goals.retention} /></tr>
            <tr><th scope="row">Quarterly GRR</th><td>—</td><td>{retention(result.grr)}</td><td>—</td></tr>
          </tbody>
        </table>
      </div>
    </> : <Text size="sm" c="var(--muted)">This legacy quarter has financial results but no account-level retention, committed forecast or board review.</Text>}
    {result.personnel && <Text size="sm" mt="sm">
      Personnel close: {result.personnel.headcount} employees.
      {result.personnel.hired.length > 0 && ` Hired: ${result.personnel.hired.join(', ')}.`}
      {result.personnel.fired.length > 0 && ` Dismissed: ${result.personnel.fired.join(', ')}.`}
      {result.personnel.departures.length > 0 && ` Voluntary departures: ${result.personnel.departures.join(', ')}.`}
      {' '}Quarter coverage: customer success {percent(result.personnel.csm)} · technical {percent(result.personnel.technical)}.
    </Text>}
    {result.leadership && <Text size="sm" mt="sm">
      Leadership: {result.leadership.croReports} / 5 CRO direct reports · {result.leadership.overloadedLeaders} leaders over capacity ·
      {' '}AE coaching {retention(result.leadership.aeCoaching)} · enablement {percent(result.leadership.enablement)}.
      {' '}{result.leadership.overloadedLeaders ? 'Overloaded spans reduced coaching and morale for affected reports.' : 'No leaders exceeded their span during the quarter.'}
      {result.leadership.reparented > 0 && ` Reporting repair moved ${result.leadership.reparented} reports to the CRO after leadership changes.`}
      {result.personnel && result.personnel.technical < 1 && ' Technical coverage fell short of the sales team’s needs.'}
    </Text>}
    <div className="table-scroll" tabIndex={0} role="region" aria-label="ARR and cash bridges">
      <table className="comparison">
        <caption>{period(quarter)} ARR and cash bridges</caption>
        <tbody>{bookRows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value === null ? '—' : amount(value)}</td></tr>)}</tbody>
      </table>
    </div>
    {result.regions && <details>
      <summary>Regional results</summary>
      <ul>{result.regions.map((row) => <li key={row.region}>
        {regions[row.region]} · {row.active ? 'Operational' : 'Prelaunch'} · {dollars(row.arr)} closing ARR ·
        {' '}{row.generated} qualified / {row.eligible} eligible deals · {dollars(row.setup)} setup / {dollars(row.upkeep)} upkeep
      </li>)}</ul>
    </details>}
    {review && <>
      <details>
        <summary>{review.renewals.length} renewal outcomes</summary>
        <ul>{review.renewals.map((entry) => <li key={entry.accountId}>
          {customerName(entry.accountId)} · {entry.outcome} · {dollars(entry.beforeArr)} → {dollars(entry.afterArr)}
        </li>)}</ul>
      </details>
      <details>
        <summary>{review.deals.length} named deal outcomes</summary>
        <ul>{review.deals.map((deal) => <li key={deal.id}>
          <DealDetail deal={deal} quarter={quarter} />
        </li>)}</ul>
      </details>
      <details>
        <summary>{review.issued.length} invoices issued · {review.paid.length} collected</summary>
        <ul>{[...review.issued.map((invoice) => ({ ...invoice, status: 'Issued' })),
          ...review.paid.map((invoice) => ({ ...invoice, status: 'Collected' }))].map((invoice) => <li key={`${invoice.status}:${invoice.accountId}:${invoice.signedQuarter}`}>
          {invoice.status} · {invoice.accountId ? customerName(invoice.accountId) : 'Migrated aggregate invoice'} · {dollars(invoice.cents)} · due {period(invoice.dueQuarter)}
        </li>)}</ul>
      </details>
    </>}
  </>;
}

function Goal({ target, met }: { target: string; met: boolean | null }) {
  return <td>{target}<br /><Text component="small" c={met === null ? 'var(--muted)' : met ? 'teal.3' : 'orange.3'}>
    {met === null ? 'N/A' : met ? 'Met' : 'Missed'}
  </Text></td>;
}
