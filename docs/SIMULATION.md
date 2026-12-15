# Simulation formulas and assumptions

Proposed starting rules, not industry benchmarks. Tune against seeded playthroughs before shipping. Use USD cents in state; dollar figures below are display units. Rates are fractions in arithmetic; `pp` means percentage points. `clamp(x, a, b)` bounds a value to the closed interval.

## Opening book and markets

- Open with $20M cash, $5M ARR split among 20 fictional NA enterprise accounts at $250k ARR each, and five renewals scheduled in each of Q1–Q4. Pre-game invoices have already been collected and are reflected in opening cash; do not post them as in-game cash or bookings. Opening adoption is 0.70. Open one NA hub with an enterprise territory; the CRO manages three fully ramped AEs, one SE and one CSM at 0.75 morale. Start with 15 $250k enterprise deals eligible in Q1 and 12 eligible in Q2, spread equally across the three AEs, so the two-quarter generation lag does not leave an empty second turn. Opening setup is free.

| Region | Serviceable TAM (ARR) | Competition | Regulatory drag | Pay multiplier | Benefits load | Hub setup / quarterly | Launch delay |
|---|---:|---:|---:|---:|---:|---:|---:|
| North America | $220M | 0.45 | 0.00 | 1.00 | 22% | $0 / $0 | 0 quarters |
| EMEA | $145M | 0.55 | 0.06 | 0.95 | 29% | $850k / $180k | 1 quarter |
| APAC | $105M | 0.50 | 0.09 | 0.85 | 25% | $650k / $140k | 2 quarters |

One hub per region. Pay setup on commitment and recurring cost from operational quarter. A planned opening in Qq with delay d is operational in q + d. Do not generate or close deals outside operational hubs. Multiply pipeline by remaining share of regional TAM, `clamp(1 − activeRegionalARR / TAM, 0, 1)`; reject a new deal if its ARR exceeds remaining TAM at resolution, counting other deals already won that quarter. The acquisition cap does not undo existing contracts or prevent renewal expansion. Regulatory drag reduces regional win probability and adoption improvement. Use a seeded regional quarterly demand shock (uniform −10% to +10%) for generation and win rates.

| Segment | Median deal ARR | Eligibility lag | Base win rate | Qualified opportunities per fully ramped AE/qtr |
|---|---:|---:|---:|---:|
| Mid-market | $100k | 1 quarter | 36% | 10 |
| Enterprise | $250k | 2 quarters | 30% | 5 |
| Strategic | $600k | 3 quarters | 23% | 3 |

Deal ARR = segment median × pricing factor × seeded triangular multiplier (0.75 min, 1.00 mode, 1.25 max). Pricing choices: seat-based (1.00, same-quarter collections), committed usage (1.15, one-quarter collection lag) and platform subscription (1.10, same-quarter collections). Count contracted recurring minimums only, not variable overages or services. Use the selected terms for contracts signed during play, not the already-collected opening invoices.

Categories offer alternative advantages: agent platform +8% pipeline, vertical copilot +0.025 adoption per quarter, AI governance +0.02 win probability. Matching the chosen focus (geographic region, industry vertical, or customer segment) multiplies new pipeline intensity by 1.15; other deals use 0.90. Territories without a vertical restriction get a seeded balanced mix of financial services, healthcare and technology prospects; apply the focus multiplier to each available vertical's share before drawing counts. Category and focus never modify the opening balances.

## Staffing and sales math

| Role | NA base/year | NA target variable/year |
|---|---:|---:|
| AE | $180k | $180k |
| SDR | $75k | $35k |
| SE | $190k | $40k |
| Frontline manager | $220k | $120k |
| Regional VP | $260k | $180k |
| Enablement | $145k | $15k |
| Marketing | $150k | $25k |
| RevOps | $155k | $15k |
| CSM | $135k | $25k |
| Forward-deployed engineer (FDE) | $205k | $20k |

- AE ramp since role start: 25%, 50%, 75%, then 100% each quarter. Other roles' contribution ramps 50%, 75%, then 100%. Opening staff have completed ramp. Promotion resets role ramp; transfer does not, but apply a one-turn 0.85 pipeline multiplier for a territory change. A manager/VP without reports has no coaching contribution to AEs.
- AE quarterly quota = $1.5M × 0.25 × ramp (vacant or unassigned roles carry no quota). Quota is a target, not a close cap. Attainment = new ARR credited to eligible assigned AEs / their summed ramp-adjusted quotas. Draw individual deals, not an independent attainment multiplier: the resulting per-AE attainment distribution has variance from deal wins, values, experience and a mean-one uniform rep-quarter shock `1 + U(−variability, +variability)` (variability 0.05–0.25). Calibrate median fully ramped attainment around 85–105% under neutral mature conditions rather than fixing it every quarter.
- Pipeline draw per assigned AE: segment qualified-opportunity baseline × ramp × regional demand × category × focus × TAM share × transfer factor × support multiplier. Support = `1 + min(0.50, 0.15 × SDR + 0.10 × Marketing + 0.08 × RevOps)`, where each support sum is ramped execution (0 to 1 per person) in the AE's region. Floor expected count, then add one with the fractional probability. Assign a stable ID and eligible quarter at creation. Every eligible opportunity is resolved once in its eligibility quarter; stages are derived display labels as age increases, not extra bookings. Reassign an unowned opportunity to the least-loaded eligible AE in its territory, breaking ties by stable ID, or discard it if none exists. Transfers and role changes relinquish prior-territory opportunities.
- Pipeline coverage = open, eligible-to-close pipeline value at start of resolution / same quarter's ramp-adjusted AE quota. Count after personnel resolution and prior to deal outcomes. No quota → N/A, not infinity.
- CRO coaching skill 0.65 and span 5 direct reports; dedicated managers skill from profile and span 7; VPs span 6. Age-adjust staff managers' coaching by ramp. `coach = managerSkill × min(1, span / max(1, directReports))`; for AEs under a manager who reports to a VP, use 80% manager coach + 20% VP coach. The player retains oversight of remaining direct reports.
- `technical = clamp((rampedSE + 0.5 × rampedFDE) × 4 / max(1, assignedAEs), 0, 1)` per region (weight staff by technical skill normalized to 0.75). `enablement = clamp(rampedEnablementExecution / max(1, assignedAEs / 6), 0, 1)`. Count people in their assigned territory's region for coverage, falling back to their work location for non-AEs not assigned to a territory. The same person cannot cover multiple regions.
- Deal win probability = clamp to [0.05, 0.80] of `baseWin × repShock + 0.12 × (selling − 0.60) + 0.10 × (coach − 0.65) + 0.10 × (morale − 0.75) + 0.08 × (technical − 1) + 0.05 × enablement − 0.12 × (competition − 0.45) − regulatoryDrag + 0.20 × demandShock + categoryWin + activeEventModifier`. Sample one Bernoulli draw per eligible deal. Opening roster selling is 0.60 and SE technical skill 0.75; baseline probability is 30% for enterprise at neutral shock.

## Customers, contracts and cash

- New customers activate and book in their close quarter. New accounts start at 0.65 adoption; existing accounts update once per quarter, before their renewal check. Adoption delta = `0.04 × (CS coverage − 0.75) + 0.02 × FDE coverage + categoryAdoption − 0.25 × regulatoryDrag + eventModifier + U(−0.03, 0.03)`, bounded to a final adoption of [0, 1]. Route accounts to CSMs in-region by lowest assigned ARR (stable tie-break); CS coverage = `min(1, rampedCSMs × $5M / openingRegionalARR)`, and FDE coverage = `min(1, rampedFDEs × $10M / openingRegionalARR)`; no existing accounts means no coverage calculation that quarter. An account with no assigned CSM has zero CS coverage.
- Terms last four quarters; a term beginning in Q2 is active through Q5 and renews in Q6. In the renewal quarter, make one categorical draw: churn `clamp(0.06 + 0.25 × (0.70 − adoption), 0.01, 0.25)`, then downsell `clamp(0.09 + 0.20 × (0.70 − adoption), 0.03, 0.22)`, then expansion `clamp(0.20 + 0.30 × (adoption − 0.70), 0.05, 0.40)`, otherwise flat. Churn ends the contract, downsell changes ARR by −10%, expansion by +20%. No off-cycle ARR updates in MVP. Each non-churn outcome signs a replacement term; do not count the whole replacement as new ARR.
- `endARR = startARR + newARR + expansion − contraction − churn`. NRR = `(startARR + expansion − contraction − churn) / startARR`; GRR excludes expansion. These quarterly metrics use the opening book, including accounts not due for renewal, and exclude new logos. Use N/A for a zero denominator.
- Bookings are signed recurring contract value: with one-year terms, record full recurring value once for every new and renewal signature, including a flat renewal; new bookings are new-logo signatures only. New bookings equal new ARR under same-quarter activation but are distinct ledgers. Issue one annual invoice per signed term; collect it once when due, including same-quarter invoices when lag = 0. Simplification: full collection on the due quarter, no credits or bad debt. Cash is not booked when an ARR or bookings entry posts. Opening book has no collectible invoice.
- Payroll per quarter = sum of stored annual base ÷ 4 × (1 + regional benefit load). Regionalize catalog and opening compensation **once**; stored employee and candidate compensation already reflects location and negotiations. Reassigning territory does not automatically change compensation or work location. AE commission = new ARR credited × individual annual variable / $1.5M, uncapped and benefit-loaded, paid in the close quarter. Non-AE bonus = annual target variable ÷ 4 × clamp(quarter ARR growth / board growth target, 0, 1), benefit-loaded. Fire at quarter start for one month's base with benefit load instead of normal payroll; end-of-quarter attrition is already paid. Pay full recurring base for new hires regardless of ramp. Player compensation is included in core cost.
- Recognized recurring revenue proxy = end ARR / 4 (contract changes effective at quarter boundary for the proxy). Delivery costs = 62% of recognized recurring revenue (was 15% in M7), representing ongoing hosting, inference and service costs. New-customer acquisition costs = 65% of new-logo ARR (was zero in M7), paid at close regardless of invoice timing, representing customer-specific acquisition and onboarding costs beyond payroll. Round each cost to cents. Acquisition does not apply to renewals or expansion and does not change bookings or ARR. Both rates are configurable in `src/engine/assumptions.ts`. Core expense remains $2M/quarter for product, G&A and the player. Add payroll, incentives, severance, hub and event costs. Operating profit proxy = recognized recurring revenue − operating costs; margin = profit / recognized recurring revenue, or N/A at zero revenue. See [balance results and save compatibility](BALANCE.md).
- Cash bridge: `endCash = openingCash + collections + financing − operatingCashOutflows`. Net burn = outflows − collections (negative is cash generation); runway in quarters = `max(0, endCash) / netBurn` when burn is positive, otherwise N/A with a cash-generating label.
- ARR growth = end ARR / prior period ARR − 1. Use trailing four quarters for YoY; before Q4, valuation uses annualized growth from opening ARR, labeled as an estimate. Rule of 40 proxy = YoY (or annualized estimate) + operating margin. Prior-year NRR for valuation is the product of up to four available quarterly NRRs, annualized if fewer than four. Trailing burn multiple = total net burn / net new ARR over up to four quarters; use N/A if net new ARR ≤ 0. Proposed EV = end ARR × `clamp(5 + 4 × clamp(RuleOf40, −1, 1) + 2 × (clamp(annualizedNRR, 0.5, 1.5) − 1) − 0.75 × clamp(burnMultiple, 0, 4), 2, 15)`; use a neutral 0 for unavailable Rule-of-40, 1 for unavailable NRR and 4 for unavailable burn multiple after Q0. At Q0 show a 5× indicative baseline. This is estimated enterprise value, not share price.

## People, events and board

- Post-quarter morale delta = `0.08 × (attainment − 1) + 0.06 × (coach − 0.65) − 0.05 × max(0, directReports / span − 1) + 0.12 × (compRatio − 1) + eventMorale`. Use regional team attainment for non-AEs, 1 if unavailable; clamp attainment to [0, 2], comp ratio to [0.5, 1.5], and final morale to [0, 1]. Then attrition probability = `clamp(0.02 + 0.20 × (0.65 − morale) + 0.10 × (1 − compRatio) + 0.04 × (0.5 − resilience), 0.005, 0.35)`. Reparent reports to the CRO on departures unless reassigned in a later plan; flag coverage gaps in the QBR.
- Refresh the marketplace at start and each close. Proposed pool per refresh: 3 AEs, 2 each SDR/SE/CSM, 1 of each other role in NA, plus one per role per operational foreign region. Add a short list for prelaunch hubs once committed. Generate experience (1–20 years), fictional name/location, prior domain, and role-weighted attributes from independent seeded draws. Relevant skills use triangular [0.35, 0.60, 0.95]; other attributes [0.15, 0.50, 0.85], potential [0.25, 0.60, 0.95], variability uniform [0.05, 0.25]. Potential raises relevant attributes by `0.02 × potential × coach` per quarter after full ramp. Pay expectation = regional benchmark × `(0.85 + 0.025 × experienceYears)` × U(0.95, 1.05); candidate expires after the upcoming turn. Hiring below 90% of expected total compensation is invalid; initial morale is 0.75. Comp ratio for morale uses local role benchmark.
- Before planning, surface at most one primary strategic event. With probability 70%, draw one eligible template with relative weights competition 16, attrition 12, major deal 16, escalation 16, fundraising 12, product 16, board 12; renormalize after filtering targets (e.g., major deal needs eligible pipeline). At board confidence < 45 or runway < 3, surface board pressure or an eligible fundraising offer rather than a routine event. Example choices: fund competitive response ($300k, +0.04 win for two quarters), pay retention bonus ($100k, +0.15 morale once) or accept departure, price a major deal more competitively (−10% term value, +0.12 win), mobilize escalation team ($150k, +0.12 account adoption), accelerate a product release ($500k, +10% pipeline starting next quarter for two quarters) or defer, and accept board austerity (+5 confidence, −10% pipeline next quarter) or risk −5 confidence. Show cost, target, duration and affected lever before commit. No viable target means the event is absent or replaced before planning, not a silent effect.
- Board starts at 65/100. Targets are published before plan: end ARR ≥ 1.10 × opening ARR and burn ≤ $2M; each achieved target adds 4, each miss subtracts 6. Add 3 if quarterly NRR ≥ 1, subtract 3 if below 0.97. Apply event effects and clamp [0, 100]. Below 45, prioritize board intervention offers; below 35, new fundraises are unavailable. Board sentiment does not directly bankrupt the firm.
- Financing default: accept or decline a qualifying fictional offer, $15M at confidence 35–64 or $25M at ≥ 65. No more than once every six turns; first offer eligible Q2. If no offers are eligible, board pressure substitutes during low runway. Accepted funding posts once as financing cash before terminal checks. Show financing history; ownership and dilution remain out of the modeled score.

## Quarter resolution order

1. Validate game ID, target quarter, assignments, money fields and event choice. Capture opening balances and board targets and calculate the forecast before any draws.
2. Apply ordered personnel, territory and hub actions. Expire prior modifiers, resolve immediate event options (including committed funding and departures), activate due modifiers and operational hubs, and resolve coverage or ownership gaps.
3. Draw market shocks and rep variability; take the eligible opening pipeline and quota snapshot. Generate future pipeline. Resolve the eligible deals in stable ID order; activate won terms and record closed deals.
4. Update opening-account adoption and resolve due renewals. Produce bookings and signed ARR movement entries, issue invoices, collect overdue/due open invoices once, post operating costs, and post approved financing.
5. Compute the financial and revenue KPIs and update the board. Update morale, roll attrition and repair reporting/ownership; count closing headcount. Resolve terminal status from cash and Q20 ARR; set the early-target badge if appropriate.
6. Write the quarter snapshot and QBR, with plan comparisons, a reconciliation and key driver estimates. For nonterminal state, refresh candidates and select the next event (deterministically, with their own streams). Return the new state for the client to persist.

Forecast follows the same plan, timing and ledger definitions with expected conversion and renewal shares, estimated attrition and fixed low/high cases (demand ±10%, win rate ±5 pp, churn ±3 pp with clamping). Forecast cases are scenarios, not confidence intervals. Compare against a no-new-action baseline using the same forecast assumptions; distinguish known effects (e.g., hub setup cost) from estimated ones (e.g., rep capacity contributed).

## Worked Q1 (illustrative draw, not a promised seed)

No hires, firing, new hub or event; enterprise segment focus, seat pricing, agent platform. Begin with $5M ARR, $20M cash, 3 fully ramped AEs, 1 SE and 1 CSM. Each AE carries $375k quarterly quota; $3.75M eligible seeded pipeline / $1.125M quota = **3.33×** coverage. Resolve 3 of 15 deals won at $250k, the rest lost: **$750k new ARR**, 66.7% attainment. At neutral demand, newly qualified opportunities have an intensity of `5 × 1.08 × 1.15 × (1 − $5M / $220M) ≈ 6.07` per AE. Suppose each draws six; all 18 are eligible in Q3, none in Q1.

Of five $250k renewal contracts, two renew flat, one expands to $300k, one downsells to $225k, one churns. So new ARR $750k, expansion $50k, contraction $25k, churn $250k; **end ARR $5.525M**, growth 10.5%, NRR 95.5%, GRR 94.5%. Renewal bookings and collections are $1.025M; new bookings and collections are $750k. Total bookings = **$1.775M** and total cash collections = **$1.775M** (equal because of billing terms here, not by definition).

| Q1 cash bridge | Amount |
|---|---:|
| Opening cash | $20,000,000.00 |
| Collections | +$1,775,000.00 |
| Base payroll including 22% load | −$263,825.00 |
| AE commission including load (12% of $750k before load) | −$109,800.00 |
| SE/CSM bonus including load (100% of $65k annual target ÷ 4) | −$19,825.00 |
| Delivery (62% × $5.525M ÷ 4) | −$856,375.00 |
| New-customer acquisition (65% × $750k) | −$487,500.00 |
| Core operating costs | −$2,000,000.00 |
| **Closing cash** | **$18,037,675.00** |

Net burn = **$1,962,325.00**; runway ≈ **9.19 quarters** at that burn. Operating profit proxy = −$2,356,075.00 on $1,381,250 recognized revenue proxy. Board confidence = 65 + 4 + 4 − 3 = **70**. With no attrition in this example, close at five employees. The growth target was met ($5.5M), the burn ceiling was met, and retention fell below the board's 97% reference; the QBR identifies the $250k churn and $25k contraction as offsets to new sales.
