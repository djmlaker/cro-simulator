# CRO Simulator — The Race to $100M ARR

A browser strategy game about running the revenue organization of a venture-backed AI software company. Grow from $5M to $100M ARR over five years without running out of cash.

**Status: M6 — Global expansion.** Compare North America, EMEA, and APAC; commit a hub, recruit locally, or reassign sellers before launch. Regional costs, market headroom, competition, compliance, and coverage feed the forecast and quarterly results. Existing saves retain their recorded history.

Your run saves to this browser; export a JSON backup to move it. M4 saves keep the current roster, with employees initially reporting to the CRO and no invented leadership history. Pre-M4 saves start with the opening roster; pre-M3 named accounts are reconstructed from renewal totals. Foreign hubs are not available yet, so choosing EMEA or APAC reduces the initial North American pipeline fit.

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
