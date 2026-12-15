# CRO Simulator — The Race to $100M ARR

A browser strategy game about running the revenue organization of a venture-backed AI software company. Grow from $5M to $100M ARR over five years without running out of cash.

**Status: M4 — Recruiting and personnel.** Name your company, choose an AI category, pricing and sales focus, and play a 20-quarter run from the fixed North American opening. Recruit from the seeded talent market, manage compensation and territories, and preview quarterly payroll, severance and ramp before committing. Inspect named accounts and deals and review retention, staffing, and financial results in the QBR.

Your run saves to this browser; export a JSON backup to move it. Older saves preserve available financial history and outstanding collections and start personnel management with the opening roster; pre-M3 named accounts are reconstructed from renewal totals. Foreign hubs are not available yet, so choosing EMEA or APAC reduces the initial North American pipeline fit.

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

Playwright saves desktop/mobile screenshots and browser recordings under `test-results/`.

## Approved plan

- [Product requirements](docs/PRD.md)
- [Application architecture and data model](docs/ARCHITECTURE.md)
- [Simulation formulas and assumptions](docs/SIMULATION.md)
- [Milestones and acceptance criteria](docs/MILESTONES.md)
- [Decisions for Derek](docs/OPEN_QUESTIONS.md)
