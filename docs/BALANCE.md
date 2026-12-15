# Release balance: three reference careers

Replay with `CRO_BALANCE_REPORT=1 npm test -- src/engine/balance.test.ts`. All 18 runs start at $5M ARR and $20M cash with the standard NA team and use the reproducible policies in `src/engine/balance.test-helper.ts`. The policies pick the highest-selling available candidate for each budgeted role, break ties by ID, and offer expected compensation. These are comparisons of specific playable policies, not an exhaustive search.

## Economy changes

| Configurable assumption | M7 → M8 | Why |
|---|---|---|
| `deliveryRate` | 15% → 62% of quarterly recognized recurring revenue | Reflect a high-cost AI service business with ongoing inference, hosting and delivery costs. The large installed base no longer turns collections into outsized cash reserves. |
| `acquisitionRate` | No charge → 65% of new-logo ARR | Model upfront customer-specific acquisition and onboarding beyond payroll. Faster bookings eat more cash before renewals can pay back the initial cost. Renewals and expansion carry no new-logo charge. |

These rates apply to all strategies and are tuning assumptions, not market benchmarks. No special rules apply to particular strategies or seeds. Opening cash, targets, pricing defaults, and financing terms are unchanged. See [the formulas and worked cash bridge](SIMULATION.md#customers-contracts-and-cash).

## Policies and reference careers

- **Scale — seed 1000, Q20 win:** Agent platform, platform subscription, Enterprise focus. Hire up to two AEs per quarter through Q17, targeting 16. Fund pipeline generation (up to three SDRs, three Marketing and two RevOps), plus SEs, enablement, managers and up to eight CSMs. Favor growth responses and accept financing. Cash fell to $0.66M in Q9; Q10's $15M financing kept cash positive. Final ARR was $123.97M with $43.92M cash after raising $55M across the run.
- **Retain — seed 2025, Q20 solvent miss:** Vertical copilot, Enterprise focus. Compared with the prior reference policy, change seat pricing to platform pricing (shared with Scale), raise the AE target from five to 17, and extend AE hiring from Q16 to Q17 so the disciplined policy can contend for the ARR goal. Hire at most one AE per quarter to pace cash commitments. Add one SDR rather than building the full pipeline team; use up to three FDEs (one per $10M opening ARR, rounded up) and up to nine CSMs (one per $5M opening ARR, rounded up) to protect adoption as the book grows. Favor escalation responses and accept financing. Finishes at $86.72M ARR and 102.4% NRR; the same policy wins on seed 390.
- **Exit sales — seed 222, Q13 bankruptcy:** Default setup. Dismiss all opening AEs in Q1 and decline every offer. The opening book cannot cover ongoing costs by itself.

## Paired results

| Policy | Wins | Solvent misses | Bankruptcies | Median closing ARR | Median closing cash | Median trailing NRR | Median minimum runway |
|---|---:|---:|---:|---:|---:|---:|---:|
| Scale | 3 | 0 | 3 | $91.26M | $17.47M | 96.38% | 0.09 quarters |
| Retain | 1 | 5 | 0 | $98.67M | $29.76M | 102.38% | 2.19 quarters |
| Exit sales | 0 | 0 | 6 | $5.06M | −$0.84M | 101.41% | 0.00 quarters |

Scale achieved the highest winning ARR but all three wins used outside funding and three runs failed before Q20. Its weakest board-confidence reading was 49/100, down from 65/100 at setup. Retain preserved more minimum runway and higher trailing NRR on every paired seed, won once, and finished within $2.2M of target on three other seeds. Positive-cash wins finished with $28.13M–$43.92M after raising $40M–$55M; closing cash is not cumulative operating profit.

| Policy | Seed | Result | Close | ARR ($M) | Cash ($M) | Trailing ARR growth | Trailing NRR | Min. runway (quarters) | Min. board confidence | Raised ($M) |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Scale | 2025 | Bankruptcy | 10 | 54.25 | −3.13 | 167.9% | 98.2% | 0.00 | 49 | 15 |
| Scale | 17 | Win | 20 | 139.49 | 37.49 | 24.7% | 94.5% | 2.34 | 57 | 40 |
| Scale | 83 | Win | 20 | 125.20 | 42.41 | 16.3% | 92.3% | 0.47 | 54 | 55 |
| Scale | 222 | Bankruptcy | 10 | 58.55 | −4.01 | 172.1% | 99.2% | 0.00 | 49 | 15 |
| Scale | 390 | Bankruptcy | 10 | 56.49 | −2.55 | 146.8% | 100.5% | 0.00 | 56 | 15 |
| Scale | 1000 | Win | 20 | 123.97 | 43.92 | 14.0% | 91.3% | 0.17 | 57 | 55 |
| Retain | 2025 | Miss | 20 | 86.72 | 31.38 | 44.4% | 102.4% | 1.14 | 51 | 50 |
| Retain | 17 | Miss | 20 | 99.45 | 38.66 | 36.9% | 102.3% | 2.67 | 66 | 50 |
| Retain | 83 | Miss | 20 | 97.89 | 13.47 | 37.6% | 101.5% | 3.74 | 66 | 25 |
| Retain | 222 | Miss | 20 | 94.54 | 27.84 | 34.2% | 102.0% | 1.71 | 58 | 40 |
| Retain | 390 | Win | 20 | 103.26 | 28.13 | 43.4% | 102.7% | 1.11 | 53 | 40 |
| Retain | 1000 | Miss | 20 | 99.50 | 64.26 | 44.4% | 103.4% | 4.58 | 62 | 75 |
| Exit sales | 2025 | Bankruptcy | 13 | 4.99 | −0.92 | −3.9% | 96.1% | 0.00 | 54 | 0 |
| Exit sales | 17 | Bankruptcy | 13 | 5.23 | −0.18 | −1.4% | 98.6% | 0.00 | 51 | 0 |
| Exit sales | 83 | Bankruptcy | 13 | 5.22 | −1.05 | 6.6% | 106.6% | 0.00 | 53 | 0 |
| Exit sales | 222 | Bankruptcy | 13 | 4.90 | −1.74 | 10.9% | 110.9% | 0.00 | 40 | 0 |
| Exit sales | 390 | Bankruptcy | 13 | 5.13 | −0.59 | 4.3% | 104.3% | 0.00 | 61 | 0 |
| Exit sales | 1000 | Bankruptcy | 13 | 4.96 | −0.76 | −4.2% | 95.8% | 0.00 | 63 | 0 |

Growth compares closing ARR with opening ARR four quarters earlier; NRR compounds those four quarterly observations. Minimum runway is the lowest quarter-close reading across each career: close cash divided by positive net operating burn, zero at bankruptcy, and unbounded when cash is positive and the quarter has no net burn. Medians include bankruptcy closes.

## Pre-M8 saves

M7 backups and local saves load without repricing completed quarters, changing RNG/event state, or rewriting cash. All active pre-M8 saves show a notice that the higher costs apply from the next quarter, alongside any earlier migration notice; review the forecast before advancing. Saves written after upgrade use `m8-economy-v1` and retain schema 7.
