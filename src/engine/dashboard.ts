import { assumptions } from './assumptions';
import type { GameState } from './game';
import { retentionMovements } from './finance';

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function dashboardHistory(state: GameState, config = assumptions) {
  const opening = {
    quarter: 0, arr: config.openingArr, cash: config.openingCash,
    growth: null, growthYear: null, newBookings: null, expansion: null, contraction: null, churn: null,
    nrr: null, grr: null, burn: null, runway: null, coverage: null, attainment: null,
    headcount: config.headcount, valuation: config.openingArr * 5,
  };
  return [opening, ...state.history.map((result, index) => {
    const { quarter, endArr, endCash, newBookings, netBurn, pipelineCoverage, attainment } = result;
    const priorYearQuarter = quarter - 4;
    const earlier = priorYearQuarter === 0 ? opening.arr
      : state.history.find((prior) => prior.quarter === priorYearQuarter)?.endArr
        ?? state.history.find((prior) => prior.quarter === priorYearQuarter + 1)?.openingArr;
    const growthYear = earlier ? endArr / earlier - 1 : null;
    const projectedAnnual = quarter < 4 ? (endArr / opening.arr) ** (4 / quarter) - 1 : growthYear;
    const recent = state.history.slice(Math.max(0, index - 3), index + 1);
    const first = recent[0];
    const retention = recent.flatMap((period) => period.nrr !== null ? [period.nrr] : []);
    const annualizedNrr = retention.length
      ? retention.reduce((product, nrr) => product * nrr, 1) ** (4 / retention.length)
      : 1;
    const change = endArr - first.openingArr;
    const burnMultiple = change > 0
      ? recent.reduce((sum, period) => sum + period.netBurn, 0) / change : 4;
    const revenue = endArr / 4;
    const operatingMargin = revenue > 0 ? (revenue - result.outflows) / revenue : null;
    const ruleOf40 = projectedAnnual === null || operatingMargin === null ? 0 : projectedAnnual + operatingMargin;
    const multiple = clamp(5 + 4 * clamp(ruleOf40, -1, 1)
      + 2 * (clamp(annualizedNrr, 0.5, 1.5) - 1) - 0.75 * clamp(burnMultiple, 0, 4), 2, 15);
    return {
      quarter, arr: endArr, cash: endCash, growth: result.growth, growthYear,
      newBookings, ...(result.review ? retentionMovements(result.ledger) : { expansion: null, contraction: null, churn: null }),
      nrr: result.review ? result.nrr : null, grr: result.review ? result.grr : null, burn: netBurn,
      runway: netBurn > 0 ? Math.max(0, endCash) / netBurn : null,
      coverage: pipelineCoverage, attainment, headcount: result.personnel?.headcount ?? config.headcount, valuation: Math.round(endArr * multiple),
    };
  })];
}

export type HistoryRow = ReturnType<typeof dashboardHistory>[number];

export function dashboardChartData(rows: HistoryRow[]) {
  const byQuarter = new Map(rows.map((row) => [row.quarter, row]));
  return Array.from({ length: (rows.at(-1)?.quarter ?? 0) + 1 }, (_, quarter) => {
    const row = byQuarter.get(quarter);
    return { quarter, arr: row?.arr ?? null, cash: row?.cash ?? null };
  });
}
