# CRO Simulator — The Race to $100M ARR

A browser strategy game about running the revenue organization of a venture-backed AI software company. Grow from $5M to $100M ARR over five years without running out of cash.

**Status: M2 — Setup, dashboard and saves.** Name your company, choose an AI category, pricing and sales focus, and play a 20-quarter run from the fixed North American opening. The dashboard compares results over time; your current run saves to this browser. Export a JSON backup or import it into another browser.

The run still uses flat renewals; customer adoption, expansion and churn arrive in M3. Foreign hubs are not available yet, so choosing EMEA or APAC reduces the initial North American pipeline fit. A migrated M1 state retains its latest available result, but earlier quarter-by-quarter history cannot be recovered.

## Run locally

Use Node.js 24.

```sh
npm ci
npm run dev
```

Open the Vite URL (normally http://localhost:5173). To verify the slice:

```sh
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Playwright saves desktop/mobile screenshots and an M2 browser recording under `test-results/`.

## Approved plan

- [Product requirements](docs/PRD.md)
- [Application architecture and data model](docs/ARCHITECTURE.md)
- [Simulation formulas and assumptions](docs/SIMULATION.md)
- [Milestones and acceptance criteria](docs/MILESTONES.md)
- [Decisions for Derek](docs/OPEN_QUESTIONS.md)
