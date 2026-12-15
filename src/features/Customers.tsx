import { useState } from 'react';
import { NativeSelect, Paper, Text, Title } from '@mantine/core';
import { regions } from '../engine/company';
import { assignCustomerSuccess, customerName } from '../engine/customers';
import type { GameState, Opportunity } from '../engine/game';
import { coverageRegion } from '../engine/people';
import { DealDetail } from './DealDetail';
import { dollars, percent, period } from './format';

export function Customers({ game }: { game: GameState }) {
  const [selected, setSelected] = useState('');
  const account = game.customers.find(({ id }) => id === selected) ?? game.customers[0];
  const quarter = game.completedQuarter + 1;
  const owners = new Map(game.employees.map(({ id, name }) => [id, name]));
  const success = assignCustomerSuccess(game.customers, game.employees.filter(({ role }) => role === 'CSM')
    .map((employee) => ({ id: employee.id, region: coverageRegion(employee) })));
  const pipeline = game.phase === 'playing' ? game.opportunities.map((deal) => ({ ...deal, ownerName: owners.get(deal.rep) })) : [];
  const deals = pipeline.filter((deal) => deal.eligibleQuarter === quarter);
  const futureDeals = pipeline.filter((deal) => deal.eligibleQuarter > quarter);
  const active = game.customers.filter(({ dueQuarter }) => dueQuarter !== null);
  const lastRenewal = account && game.history.flatMap(({ review, quarter }) =>
    (review?.renewals ?? []).filter(({ accountId }) => accountId === account.id).map((renewal) => ({ ...renewal, quarter }))).at(-1);
  return (
    <Paper component="section" withBorder className="surface history" aria-labelledby="customers-title">
      <Text className="eyebrow">CUSTOMER SUCCESS</Text>
      <Title order={2} id="customers-title">Customer portfolio</Title>
      <Text c="var(--muted)" size="sm">{active.length} active accounts · {active.filter(({ dueQuarter }) => dueQuarter === quarter).length} due in {period(quarter)}</Text>
      {account && <>
        <NativeSelect label="Inspect account" value={account.id} onChange={(event) => setSelected(event.currentTarget.value)}
          data={game.customers.map(({ id, dueQuarter }) => ({
            value: id, label: customerName(id) + (dueQuarter === null ? ' (churned)' : ''),
          }))} />
        <dl className="actuals">
          <div><dt>Contract ARR</dt><dd>{dollars(account.arr)}</dd></div>
          <div><dt>Market</dt><dd>{regions[account.region ?? 'NA']}</dd></div>
          <div><dt>Customer success owner</dt><dd>{owners.get(success.get(account.id) ?? -1) ?? 'Unassigned'}</dd></div>
          <div><dt>Product adoption</dt><dd>{percent(account.adoption)}</dd></div>
          <div><dt>Next renewal</dt><dd>{account.dueQuarter === null ? 'Churned' : period(account.dueQuarter)}</dd></div>
          <div><dt>Last renewal</dt><dd>{lastRenewal ? `${lastRenewal.outcome} in ${period(lastRenewal.quarter)}` : 'None on record'}</dd></div>
        </dl>
        {account.id.startsWith('migrated-') && <Text size="sm" c="var(--muted)">This account was reconstructed from legacy renewal totals; earlier account-level activity was not recorded.</Text>}
      </>}
      <details>
        <summary>{deals.length} named deals eligible {game.phase === 'playing' ? `in ${period(quarter)}` : 'in the next turn'}</summary>
        {deals.length > 0 && <DealTable deals={deals} quarter={quarter} label="Eligible deals" />}
      </details>
      {futureDeals.length > 0 && <details>
        <summary>{futureDeals.length} named deals in future quarters</summary>
        <DealTable deals={futureDeals} quarter={quarter} label="Future deals" />
      </details>}
      <Text size="sm" c="var(--muted)">Open invoices: {game.pendingCollections.length} · {dollars(game.pendingCollections.reduce((sum, invoice) => sum + invoice.cents, 0))}</Text>
    </Paper>
  );
}

function DealTable({ deals, quarter, label }: { deals: Opportunity[]; quarter: number; label: string }) {
  return <div className="table-scroll" tabIndex={0} role="region" aria-label={label}>
    <table className="comparison">
      <thead><tr><th scope="col">Prospect</th><th scope="col">Owner</th><th scope="col">Base ARR</th></tr></thead>
      <tbody>{deals.map((deal) => (
        <tr key={deal.id}><th scope="row"><DealDetail deal={deal} quarter={quarter} /></th>
          <td>{deal.ownerName ?? `AE ${deal.rep + 1}`}</td><td>{dollars(deal.estimatedArr)}</td></tr>
      ))}</tbody>
    </table>
  </div>;
}
