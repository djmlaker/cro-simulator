import { lazy, Suspense } from 'react';
import { Paper, Text, Title } from '@mantine/core';
import { dashboardChartData } from '../engine/dashboard';
import type { HistoryRow } from '../engine/dashboard';
import { dollars, historyGapNote, percent, period } from './format';

const Timelines = lazy(() => import('./Timelines'));

const multiple = (value: number) => `${value.toFixed(2)}×`;
const runway = (value: number) => `${value.toFixed(1)} qtrs`;
const text = (value: number) => String(value);

const kpis = [
  { key: 'arr', name: 'Annual recurring revenue', short: 'ARR', format: dollars, detail: 'Target: $100M by Quarter 20' },
  { key: 'cash', name: 'Cash on hand', short: 'Cash', format: dollars, detail: 'Close above $0 to stay in play' },
  { key: 'headcount', name: 'Sales organization', short: 'Headcount', format: text, detail: 'Employees at quarter close' },
  { key: 'growth', name: 'ARR growth (QoQ)', short: 'ARR growth', format: percent, detail: 'Versus previous quarter' },
  { key: 'newBookings', name: 'New bookings', short: 'New bookings', format: dollars, detail: 'New-logo contracts signed' },
  { key: 'nrr', name: 'Net revenue retention', short: 'NRR', format: percent, detail: 'Quarterly · opening customers only' },
  { key: 'grr', name: 'Gross revenue retention', short: 'GRR', format: percent, detail: 'Quarterly · excludes expansion' },
  { key: 'burn', name: 'Net burn', short: 'Net burn', format: dollars, detail: 'Negative means cash generation' },
  { key: 'runway', name: 'Cash runway', short: 'Runway', format: runway, detail: 'At latest quarterly burn' },
  { key: 'valuation', name: 'Estimated valuation', short: 'Valuation', format: dollars, detail: 'Indicative enterprise value' },
  { key: 'coverage', name: 'Pipeline coverage', short: 'Pipeline coverage', format: multiple, detail: 'Eligible pipeline ÷ quota' },
  { key: 'attainment', name: 'Quota attainment', short: 'Quota attainment', format: percent, detail: 'New ARR ÷ AE quota' },
  { key: 'expansion', name: 'Expansion', short: 'Expansion', format: dollars, detail: 'ARR added on renewal' },
  { key: 'contraction', name: 'Contraction', short: 'Contraction', format: dollars, detail: 'ARR lost to downsells' },
  { key: 'churn', name: 'Churn', short: 'Churn', format: dollars, detail: 'ARR lost to non-renewals' },
] as const;
type Kpi = typeof kpis[number];

function metric(row: HistoryRow, kpi: Kpi) {
  const value = row[kpi.key];
  return value === null ? '—' : kpi.format(value);
}

function Stat({ row, kpi }: { row: HistoryRow; kpi: Kpi }) {
  const detail = kpi.key === 'runway' && row.burn !== null && row.burn <= 0
    ? row.burn === 0 ? 'No net cash burn' : 'Cash-generating quarter'
    : kpi.key === 'growth' && row.growthYear !== null ? `YoY: ${percent(row.growthYear)}` : kpi.detail;
  return (
    <Paper component="div" className="stat surface" withBorder>
      <dt>{kpi.name}</dt>
      <dd>{metric(row, kpi)}<Text component="span" size="sm" fw={400} c="var(--muted)" display="block">{detail}</Text></dd>
    </Paper>
  );
}

export function DashboardMetrics({ row, primary = false }: { row: HistoryRow; primary?: boolean }) {
  return <dl className={primary ? 'stats' : 'stats dashboard-stats'}>
    {(primary ? kpis.slice(0, 3) : kpis.slice(3)).map((kpi) => <Stat key={kpi.key} row={row} kpi={kpi} />)}
  </dl>;
}

export function DashboardHistory({ rows }: { rows: HistoryRow[] }) {
  const data = dashboardChartData(rows);
  const gapNote = historyGapNote(rows);
  return (
    <Paper component="section" withBorder className="surface history" aria-labelledby="history-title">
      <Text className="eyebrow">PERFORMANCE</Text>
      <Title order={2} id="history-title">Quarterly history</Title>
      {gapNote && <Text c="var(--muted)" size="sm">{gapNote}</Text>}
      <Suspense fallback={<Text c="var(--muted)" mih={242}>Loading history charts…</Text>}>
        <Timelines data={data} />
      </Suspense>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Scrollable quarterly comparison">
        <table className="comparison">
          <caption>Quarterly comparison</caption>
          <thead><tr><th scope="col">Period</th>{kpis.map((kpi) => <th key={kpi.key} scope="col">{kpi.short}</th>)}</tr></thead>
          <tbody>{rows.map((row) => (
            <tr key={row.quarter}><th scope="row">{period(row.quarter)}</th>
              {kpis.map((kpi) => <td key={kpi.key}>{metric(row, kpi)}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <Text c="var(--muted)" size="sm">Scroll the table for more metrics. A dash means unavailable for the period or not modeled yet.</Text>
    </Paper>
  );
}
