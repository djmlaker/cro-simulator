# CRO Simulator — The Race to $100M ARR

A browser strategy game about running the revenue organization of a venture-backed AI software company. Grow from $5M to $100M ARR over five years without running out of cash.

**Status: M1 — Seeded quarter loop.** Play a fixed North American enterprise scenario (seed 2025). Compare the forecast with or without a paid pipeline boost, advance quarters and review the actuals. New pipeline takes two quarters to become eligible to close. M1 uses flat renewals and resets on reload.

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

Playwright saves desktop and mobile screenshots under `test-results/`.

## Approved plan

- [Product requirements](docs/PRD.md)
- [Application architecture and data model](docs/ARCHITECTURE.md)
- [Simulation formulas and assumptions](docs/SIMULATION.md)
- [Milestones and acceptance criteria](docs/MILESTONES.md)
- [Decisions for Derek](docs/OPEN_QUESTIONS.md)
