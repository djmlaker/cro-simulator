import { regions } from '../engine/company';
import { customerName } from '../engine/customers';
import type { DealResult, Opportunity } from '../engine/game';
import { dollars, period } from './format';

export function DealDetail({ deal, quarter }: { deal: Opportunity | DealResult; quarter: number }) {
  const turnsUntilEligible = deal.eligibleQuarter - quarter;
  const stage = turnsUntilEligible > 1 ? 'Qualified' : turnsUntilEligible === 1 ? 'Evaluation' : 'Commercial';
  const outcome = 'won' in deal ? deal.won ? 'Won' : 'Not won' : 'Open';
  return <details className="deal-detail">
    <summary>{customerName(`deal-${deal.id}`)}{'won' in deal && ` · ${outcome}`}</summary>
    <dl>
      <div><dt>Stage</dt><dd>{stage}</dd></div>
      <div><dt>Outcome</dt><dd>{outcome}</dd></div>
      <div><dt>Owner</dt><dd>{deal.ownerName ?? `AE ${deal.rep + 1}`}</dd></div>
      <div><dt>Market</dt><dd>{regions[deal.region ?? 'NA']}</dd></div>
      <div><dt>{'won' in deal ? 'Resolved' : 'Eligible'}</dt><dd>{period(deal.eligibleQuarter)}</dd></div>
      <div><dt>{'won' in deal && deal.won ? 'Booked ARR' : 'Estimated ARR'}</dt>
        <dd>{dollars('won' in deal ? deal.pricedArr : deal.estimatedArr)}</dd></div>
    </dl>
  </details>;
}
