import { useState } from 'react';
import { Button, Group, NativeSelect, Paper, Text, TextInput, Title } from '@mantine/core';
import { categories, defaultDraft, pricingModels, regions, segments, validateSetup, verticals } from '../engine/company';
import type { Company, SetupDraft } from '../engine/company';

const focusOptions = {
  geographic: Object.entries(regions).map(([value, label]) => ({ value, label })),
  vertical: Object.entries(verticals).map(([value, label]) => ({ value, label })),
  segment: Object.entries(segments).map(([value, { label }]) => ({ value, label })),
};
type FocusKind = keyof typeof focusOptions;
const descriptions: Record<Company['category'], string> = {
  'agent-platform': 'Qualify 8% more opportunities.',
  'vertical-copilot': 'Adds 2.5 percentage points to existing customer adoption each quarter.',
  'ai-governance': 'Gain 2 percentage points of win probability.',
};
const billing: Record<Company['pricing'], string> = {
  seat: 'Baseline deal size; collect in the signing quarter.',
  'usage-commit': '15% larger new deals; collect one quarter after signing.',
  platform: '10% larger new deals; collect in the signing quarter.',
};

export function Setup({ onStart, onCancel, blocked }: {
  onStart: (company: Company, seed: number) => void;
  onCancel?: () => void;
  blocked: boolean;
}) {
  const [draft, setDraft] = useState<SetupDraft>(defaultDraft);
  const [error, setError] = useState('');
  const update = (field: keyof SetupDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setError('');
  };
  const focusKind = draft.focusKind as FocusKind;
  const focusHint = focusKind === 'geographic' && draft.focusValue !== 'NA'
    ? 'Your opening pipeline is in North America. EMEA unlocks after Q1 and APAC after Q2.'
    : focusKind === 'segment' ? 'Sets the segment for newly qualified deals. The opening team and pipeline stay enterprise.'
      : 'Matching markets get more pipeline; you still start in North America.';

  return (
    <>
      <div className="intro">
        <Text className="eyebrow">COMPANY CREATION</Text>
        <Title order={1}>The race to $100M ARR</Title>
        <Text c="var(--muted)">Set your strategy. Then run a venture-backed AI company for 20 quarters.</Text>
      </div>
      <div className="workspace-grid setup-grid">
        <Paper component="section" withBorder className="surface plan" aria-labelledby="setup-title">
          <Title id="setup-title" order={2} tabIndex={-1}>Create your company</Title>
          <form className="setup-form" noValidate onSubmit={(event) => {
            event.preventDefault();
            const result = validateSetup(draft);
            if ('error' in result) setError(result.error);
            else { setError(''); onStart(result.company, result.seed); }
          }}>
            <TextInput label="Company name" placeholder="e.g. Northstar AI" required maxLength={60}
              value={draft.name} onChange={(event) => update('name', event.currentTarget.value)} />
            <div className="setup-fields">
              <NativeSelect label="AI category" value={draft.category} onChange={(event) => update('category', event.currentTarget.value)}
                data={Object.entries(categories).map(([value, { label }]) => ({ value, label }))} />
              <NativeSelect label="Pricing model" value={draft.pricing} onChange={(event) => update('pricing', event.currentTarget.value)}
                data={Object.entries(pricingModels).map(([value, { label }]) => ({ value, label }))} />
              <NativeSelect label="Focus type" value={focusKind} onChange={(event) => {
                const kind = event.currentTarget.value as FocusKind;
                setDraft((current) => ({ ...current, focusKind: kind, focusValue: focusOptions[kind][0].value }));
              }} data={[{ value: 'segment', label: 'Customer segment' }, { value: 'vertical', label: 'Industry vertical' },
                { value: 'geographic', label: 'Geography' }]} />
              <NativeSelect label="Sales focus" value={draft.focusValue} data={focusOptions[focusKind]}
                onChange={(event) => update('focusValue', event.currentTarget.value)} />
            </div>
            <TextInput label="Run seed" inputMode="numeric" value={draft.seed}
              description="Use the same seed and decisions to replay. Standard difficulty."
              onChange={(event) => update('seed', event.currentTarget.value)} />
            {error && <Text role="alert" size="sm" c="red.3">{error}</Text>}
            <Group>
              <Button type="submit" disabled={blocked}>Start run</Button>
              {onCancel && <Button type="button" variant="subtle" color="gray" onClick={onCancel}>Back to dashboard</Button>}
            </Group>
          </form>
        </Paper>
        <Paper component="aside" withBorder className="surface close">
          <Text className="eyebrow">YOUR OPENING POSITION</Text>
          <Title order={2}>Same start, different strategy</Title>
          <dl className="actuals">
            <div><dt>Starting ARR</dt><dd>$5M</dd></div>
            <div><dt>Available cash</dt><dd>$20M</dd></div>
            <div><dt>Market</dt><dd>North America</dd></div>
            <div><dt>Starting team</dt><dd>3 AEs · 1 SE · 1 CSM</dd></div>
          </dl>
          <div className="choice-summary" aria-live="polite">
            <Text fw={700} size="sm">How these choices affect your run</Text>
            <Text size="sm" c="var(--muted)">{descriptions[draft.category as Company['category']]}</Text>
            <Text size="sm" c="var(--muted)">{billing[draft.pricing as Company['pricing']]}</Text>
            <Text size="sm" c="var(--muted)">{focusHint}</Text>
          </div>
          <section className="quick-start" aria-labelledby="quick-start-title">
            <Title id="quick-start-title" order={3} size="h4">How to play</Title>
            <ol>
              <li>Compare event responses and their impact on ARR and cash. Pick a response if an event is pending.</li>
              <li>Queue hires or reporting changes, then check the updated forecast. New hires need time to ramp.</li>
              <li>Advance and read the quarterly business review to see what drove the result.</li>
            </ol>
            <Text size="sm">Win by closing Q20 with at least $100M ARR and positive cash. If cash hits zero at a quarter close, the run ends.</Text>
          </section>
        </Paper>
      </div>
    </>
  );
}
