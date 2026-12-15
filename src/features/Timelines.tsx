import { Title } from '@mantine/core';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { dashboardChartData } from '../engine/dashboard';
import { dollars, period } from './format';

type ChartData = ReturnType<typeof dashboardChartData>;

function Timeline({ data, metricKey, title, color }: {
  data: ChartData; metricKey: 'arr' | 'cash'; title: string; color: string;
}) {
  return (
    <section className="timeline" aria-label={title}>
      <Title order={3}>{title}</Title>
      <ResponsiveContainer width="100%" height={190} minWidth={0}>
        <LineChart data={data} margin={{ top: 14, right: 12, bottom: 0, left: 0 }} accessibilityLayer>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="quarter" tickFormatter={period} minTickGap={18} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickLine={false} />
          <YAxis tickFormatter={dollars} width={58} tick={{ fill: 'var(--muted)', fontSize: 12 }} tickLine={false} />
          <Tooltip formatter={(value) => typeof value === 'number' ? dollars(value) : '—'}
            labelFormatter={(value) => period(Number(value))}
            contentStyle={{ background: 'var(--shell)', borderColor: 'var(--border)' }} itemStyle={{ color }} />
          <Line dataKey={metricKey} name={title} stroke={color} strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </section>
  );
}

export default function Timelines({ data }: { data: ChartData }) {
  return (
    <div className="timelines">
      <Timeline data={data} metricKey="arr" title="ARR trend" color="#75e2b9" />
      <Timeline data={data} metricKey="cash" title="Cash trend" color="#8ebcf0" />
    </div>
  );
}
