import { assumptions } from './assumptions';
import type { GameState } from './game';

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

export function dashboardHistory(state: GameState, config = assumptions) {
  const opening = {
    quarter: 0, arr: config.openingArr, cash: config.openingCash,
    growth: null, growthYear: null, newBookings: null, expansion: null, churn: null,
    nrr: null, burn: null, runway: null, coverage: null, attainment: null,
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
    const hasTrailingHistory = recent.length === Math.min(quarter, 4) && first.quarter === Math.max(1, quarter - 3);
    const annualizedNrr = hasTrailingHistory && recent.every((period) => period.nrr !== null)
      ? recent.reduce((product, period) => product * (period.nrr ?? 1), 1) ** (4 / recent.length)
      : 1;
    const change = endArr - first.openingArr;
    const burnMultiple = hasTrailingHistory && change > 0
      ? recent.reduce((sum, period) => sum + period.netBurn, 0) / change : 4;
    const revenue = endArr / 4;
    const operatingMargin = revenue > 0 ? (revenue - result.outflows) / revenue : null;
    const ruleOf40 = projectedAnnual === null || operatingMargin === null ? 0 : projectedAnnual + operatingMargin;
    const multiple = clamp(5 + 4 * clamp(ruleOf40, -1, 1)
      + 2 * (clamp(annualizedNrr, 0.5, 1.5) - 1) - 0.75 * clamp(burnMultiple, 0, 4), 2, 15);
    return {
      quarter, arr: endArr, cash: endCash, growth: result.growth, growthYear,
      newBookings, expansion: null, churn: null, nrr: result.nrr, burn: netBurn,
      runway: netBurn > 0 ? Math.max(0, endCash) / netBurn : null,
      coverage: pipelineCoverage, attainment, headcount: config.headcount, valuation: Math.round(endArr * multiple),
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
