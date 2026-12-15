# Release balance: three reference careers

Run `CRO_BALANCE_REPORT=1 npm test -- src/engine/balance.test.ts` to replay the batch with the shipped rules. The exact, browser-legal quarterly actions are in `src/engine/balance.test-helper.ts`. Nothing is injected into the opening state: every career starts at $5M ARR and $20M cash in NA with three AEs, an SE and a CSM.

- **Scale (reference win, seed 2025):** Agent platform, platform subscription, Enterprise focus. Hire up to two AEs a quarter through Q17, targeting 16. Staff SE coverage, enablement, pipeline generation, managers and CSMs; delegate up to six AEs per manager. Favor growth responses and accept available financing. This reaches $141.69M ARR, but ends with 91.8% trailing NRR and a lower cash trough than Retain.
- **Retain (solvent miss, seed 2025):** Vertical copilot, seat subscription, Enterprise focus. Target five AEs, keep coverage and frontline coaching, and staff FDEs and CSMs with the existing book. Favor retention and customer escalation responses and accept available financing. This reaches $44.00M ARR with 102.6% trailing NRR. Its strength is preserving the book, not adding logos fast enough for the win condition.
- **Exit sales (bankruptcy, seed 222):** Default setup; dismiss the opening AEs in Q1 and decline every offer. This intentionally abandons acquisition, and the opening book cannot reliably cover fixed costs. Cash runs out in Q19. Some seeds finish just solvent instead.

The test chooses the highest-selling available candidate for each budgeted role, breaks ties by ID, and offers expected compensation. These are repeatable policies, not an exhaustive strategy search. The calibration retains the existing economy and save rules: paired runs already produced all three career paths, with the growth policy trading away retention and early liquidity to win. No balance modifier, special seed, or new difficulty mode was added.

| Seed | Policy | Result | Close | ARR ($M) | Cash ($M) | Four-quarter ARR growth | Four-quarter NRR | Final runway (quarters) |
|---:|---|---|---:|---:|---:|---:|---:|---:|
| 2025 | Scale | Win | 20 | 141.69 | 273.03 | 13.5% | 91.8% | Cash generating |
| 2025 | Retain | Miss | 20 | 44.00 | 90.74 | 23.5% | 102.6% | Cash generating |
| 2025 | Exit sales | Bankruptcy | 20 | 5.01 | −0.18 | −1.1% | 98.9% | 0.0 |
| 17 | Scale | Win | 20 | 137.22 | 275.54 | 23.6% | 95.4% | Cash generating |
| 17 | Retain | Miss | 20 | 47.16 | 104.10 | 23.2% | 102.8% | Cash generating |
| 17 | Exit sales | Bankruptcy | 20 | 4.44 | −0.20 | −5.1% | 94.9% | 0.0 |
| 83 | Scale | Win | 20 | 130.14 | 263.58 | 16.3% | 93.5% | Cash generating |
| 83 | Retain | Miss | 20 | 54.69 | 119.56 | 25.7% | 102.1% | Cash generating |
| 83 | Exit sales | Miss | 20 | 5.37 | 0.78 | −1.5% | 98.5% | 1.9 |
| 222 | Scale | Win | 20 | 133.87 | 256.95 | 26.6% | 95.4% | Cash generating |
| 222 | Retain | Miss | 20 | 47.96 | 100.93 | 28.4% | 103.3% | Cash generating |
| 222 | Exit sales | Bankruptcy | 19 | 5.28 | −0.06 | 5.3% | 105.3% | 0.0 |
| 390 | Scale | Win | 20 | 132.77 | 263.83 | 15.2% | 93.3% | Cash generating |
| 390 | Retain | Miss | 20 | 53.18 | 109.90 | 30.9% | 105.2% | Cash generating |
| 390 | Exit sales | Miss | 20 | 5.56 | 1.04 | 6.1% | 106.1% | 1.0 |
| 1000 | Scale | Win | 20 | 135.17 | 315.58 | 18.1% | 94.9% | Cash generating |
| 1000 | Retain | Miss | 20 | 48.52 | 153.08 | 24.0% | 102.8% | Cash generating |
| 1000 | Exit sales | Miss | 20 | 5.15 | 0.77 | 3.2% | 103.2% | 0.7 |

Growth uses the opening ARR of the trailing four quarters; NRR compounds those quarterly readings. Runway is closing cash divided by the last quarter's positive operating burn, floored at zero, with positive-cash/no-burn runs labeled cash generating.
