# Product requirements

**Status:** Proposal for Derek's approval. The brief's starting conditions and platform are fixed; numeric tuning and product choices marked as proposals are not.

## Vision and audience

Play the CRO of a venture-backed AI software company. Combine the staffing and team dynamics of a sports management game with the financial trade-offs of an executive simulator. The target player is a revenue practitioner or strategy-game fan: they should recognize the business choices without needing to build a spreadsheet.

The game should reward building a repeatable sales and retention engine, not just hiring more reps. A player should be able to explain why a quarter missed and change a decision next turn. Different seeds, company choices and strategies should make repeat runs worth playing.

## Starting position and endgame

- $5M ARR, $20M available cash, 3 enterprise AEs, 1 sales engineer and 1 customer success manager.
- North America is the initial market. The player is both CRO and frontline sales manager, with finite time for coaching and deal support.
- Five fiscal years, 20 turns of one quarter each. No real-time progression.
- Proposed outcome rules: survive all 20 quarters and end Q20 at or above $100M ARR to win; earn a milestone badge for reaching $100M early, but keep playing. Close any quarter at cash ≤ $0 after any approved financing and the run ends immediately. Finish below target with positive cash and receive a missed-target result, not a bankruptcy result.
- Profitability, growth, retention, talent and board confidence shape the path and postgame scorecard, not additional hard win conditions by default. Board pressure should constrain options without abruptly ending a solvent run.

## Player loop

1. Review the latest quarter, upcoming opportunities, staffing, customer risks, finances and any pending event.
2. Draft operating decisions, inspect a forecast range against the current plan and resolve the event if present. The preview does not reveal hidden draws or consume the run's randomness.
3. Confirm advance. The engine resolves one quarter, persists the result and opens the quarterly business review (QBR).
4. Compare actuals with plan and prior quarters; investigate drivers and make the next quarter's choices. After the last turn, review the final scorecard or start a fresh run.

## Functional requirements

| Area | MVP requirements |
|---|---|
| Company creation | Name the company, choose an AI software category and pricing model, and pick a geographic, vertical or customer-segment sales focus. Explain trade-offs before starting. Choices affect assumptions and available plans; they do not change the prescribed opening ARR, cash or headcount. A geographic choice sets focus or expansion direction, not an overseas opening hub. |
| Executive dashboard | Show ARR, ARR growth, new bookings, expansion, contraction, churn, NRR, cash, burn, runway, pipeline coverage, quota attainment, headcount and estimated valuation. Label units, dates, gross vs. net and forecast vs. actual. Provide historical charts and quarter-over-quarter comparisons. |
| Recruiting and personnel | Generate fictional candidates for AEs, SDRs, sales engineers, frontline managers, regional VPs, enablement, marketing, RevOps, customer success and forward-deployed engineering. Show unique attributes, experience, location, pay expectations, visible potential and qualitative variability. Hire, fire, promote, adjust compensation and reassign territories, with cost, ramp and coverage implications visible before commit. |
| Organization | Show a dynamic org chart rooted at the player, with reporting lines and regional context. Changes to management span, coaching, morale and coverage must affect simulated outcomes. Show overloaded managers and explain the penalty; prevent invalid reporting loops. |
| Global expansion | Distinguish North America, EMEA and APAC through TAM, competition, talent costs and regulatory friction. Open regional hubs, define assignments and compare opportunities against setup cost and lead time. No offshore sales before a hub is operational. |
| Revenue and customers | Model ramped sales capacity, pipeline, deal cycle, win rates, deal size, leadership, enablement, technical coverage, adoption and market conditions. Track new ARR, expansion, contraction and churn independently. Keep bookings, recurring run-rate and actual cash collection separate. Show a customer view with adoption and renewal risks. |
| Strategic events | Offer consequential decisions about competitive threats, employee attrition, major deals, customer escalations, fundraising, product releases and board pressure. Show material trade-offs, not guaranteed outcomes; document immediate and delayed effects in the QBR. |
| Quarter and game progression | Validate plans, forecast, advance once and produce a QBR with actuals versus plan, missed targets and quantified decision effects where attributable. Keep history and terminal scorecards available after reload. Allow restart without erasing an active run unintentionally. |

## Experience and scope

- Desktop-first executive dashboard with compact tables, clear metric hierarchy and historical context; the org and recruiting views should feel like a sports management game. Avoid decorative charts that hide the business driver.
- Support mobile browsers: prioritized KPI cards, contained table scrolling or alternate card views, and no hover-only controls. Use semantic controls, keyboard navigation, visible focus, readable contrast and text summaries for charts.
- Browser-only and offline after assets are loaded; local browser persistence, fictional data, no authentication, external APIs or paid services.
- Non-goals: multiplayer, cloud sync, licensed people or companies, full accounting or cap-table software, and day-by-day CRM management. No implication that the assumptions are forecasts for a real business.
- The MVP is complete only when a player can make meaningful choices, advance to an outcome and replay; a static dashboard is not sufficient. Feature delivery and gates are in [Milestones](MILESTONES.md).
