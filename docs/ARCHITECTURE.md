# Application architecture and data model

## Proposed stack

| Concern | Choice |
|---|---|
| Client | React, strict TypeScript and Vite. Static browser build; no runtime backend. |
| Components | Mantine for accessible form, dialog, layout and responsive primitives. Use theme tokens and purpose-built KPI and org views for the executive/sports management look. |
| Charts | Recharts for responsive React charts; accompanying metric tables or text summaries provide a nonvisual equivalent. |
| Runtime state | React reducer and context for the committed run and draft actions. Pure selectors derive dashboard values; local component state holds transient UI. No second copy of engine state or separate state library initially. |
| Tests | Vitest for engine, selectors and saves; React Testing Library for behavior and accessibility; Playwright for browser turns, reloads and responsive smoke coverage. |

```text
src/
  engine/       # state, action validation, RNG, quarter resolver, finance, reports
  content/      # versioned assumptions, fictional catalogs, event templates
  persistence/  # save decoder, migrations, storage adapter
  app/          # reducer, providers, navigation
  features/     # setup, dashboard, people, markets, pipeline, planning, QBR
  ui/           # shared components, theme, charts
tests/e2e/      # browser flows; unit tests colocated with their modules
```

## Boundaries and turn flow

- Engine takes plain data and returns plain data. No React, browser storage, dates, network, or ambient randomness. Inject versioned assumptions; reject invalid plans before drawing. `createGame(setup, seed, assumptions)`, `validatePlan(state, plan, assumptions)`, `forecast(state, plan, assumptions)` and `advanceQuarter(state, plan, assumptions)` are the proposed entry points. `advanceQuarter` returns either validation issues or the next state with a QBR, never a partially mutated input.
- RNG: versioned, nonzero 32-bit xorshift32 streams derived from the master seed and stable tags (market, pipeline, deals, customers, people, recruiting, events). Convert each unsigned draw to a uniform value by dividing by 2³²; specify the seed mixer, zero fallback, draws and iteration order as tested behavior in M1. Iterate by stable ID and assign IDs from counters, not wall clock. Replays are equivalent for identical seed, ruleset and submitted plans. Forecast uses expected values and fixed low/high scenarios, not the actual stream.
- The reducer associates each plan with its game and target quarter, rejects stale or duplicate submissions and disallows advancement after a terminal state. QBR facts come from the resolver, not browser-side guesses; scenario comparisons are model estimates, not evidence of causality.
- Persist one committed save in `localStorage` under a stable key, with schema and ruleset versions kept separate. Serialize the entire next state and last plan, then write once. If saving fails, keep the prior save and make the unsaved state and retry/revert choices explicit; disable further advancement until resolved. On load, parse, migrate one schema version at a time and validate fields, relationships and accounting invariants before hydrating. Preserve unsupported or corrupt raw saves; let players export or explicitly replace them. Expose JSON export/import, and guard against stale writes from a second tab using game ID and revision (MVP supports a single writer). Do not promise that private browsing or cleared storage will retain saves.
- Ruleset and RNG versions must remain loadable for existing saves, or the client must report incompatibility; schema migration alone must not silently rebalance a run. Catalogs are bundled fictional data, not services.

## Proposed TypeScript contracts

Documentation only. IDs are stable opaque strings within one run. Currency is USD cents, rates are fractions, and periods are fiscal quarters `1–20` (`0` is opening history). Round money at ledger posting; use signed deltas in ledgers, nonnegative gross magnitudes in KPIs. Normalized records are keyed by ID; org and dashboard views are derived.

```ts
type Id = string;
type Cents = number;
type Rate = number;
type Quarter = number;
type Role = 'AE' | 'SDR' | 'SE' | 'FrontlineManager' | 'RegionalVP'
  | 'Enablement' | 'Marketing' | 'RevOps' | 'CSM' | 'FDE';
type RegionId = 'NA' | 'EMEA' | 'APAC';
type Segment = 'midmarket' | 'enterprise' | 'strategic';
type Category = 'agent-platform' | 'vertical-copilot' | 'ai-governance';
type Pricing = 'seat' | 'usage-commit' | 'platform';
type Vertical = 'financial-services' | 'healthcare' | 'technology';
type Focus = { kind: 'geographic'; region: RegionId }
  | { kind: 'vertical'; vertical: Vertical }
  | { kind: 'segment'; segment: Segment };
type Phase = 'playing' | 'won' | 'missed-target' | 'bankrupt';

interface Company {
  name: string; category: Category; pricing: Pricing; focus: Focus;
  activeInitiatives: Initiative[];
}
interface Attributes {
  selling: Rate; technical: Rate; coaching: Rate; execution: Rate;
  domain: Rate; resilience: Rate; potential: Rate; variability: Rate;
}
interface Compensation { baseAnnual: Cents; variableAnnual: Cents }
interface PersonProfile {
  id: Id; name: string; role: Role; region: RegionId; location: string;
  experienceYears: number; attributes: Attributes;
}
interface Candidate extends PersonProfile {
  expectedComp: Compensation; availableThrough: Quarter;
}
interface Employee extends PersonProfile {
  comp: Compensation; hiredQuarter: Quarter; roleStartQuarter: Quarter;
  managerId: Id | 'player'; territoryId: Id | null; morale: Rate;
}
interface OrgNode {
  id: Id | 'player'; reportsTo: Id | 'player' | null; childIds: Id[];
  effectiveSpan: number; coaching: Rate;
}
interface Region {
  id: RegionId; name: string; tamArr: Cents; competition: Rate;
  regulatoryDrag: Rate; benefitLoad: Rate; payMultiplier: number;
  hubSetup: Cents; quarterlyHubCost: Cents; launchDelay: number;
}
interface Hub { id: Id; region: RegionId; opensQuarter: Quarter }
interface Territory { id: Id; hubId: Id; segment: Segment; vertical?: Vertical }

interface Account {
  id: Id; name: string; region: RegionId; segment: Segment; vertical: Vertical;
  firstActiveQuarter: Quarter; adoption: Rate; ownerId: Id | null;
}
interface ContractTerm {
  id: Id; accountId: Id; annualRecurring: Cents;
  startsQuarter: Quarter; endsBeforeQuarter: Quarter;
  salesMotion: 'new' | 'renewal'; bookedQuarter: Quarter | null;
}
interface Opportunity {
  id: Id; prospectName: string; ownerId: Id; territoryId: Id;
  vertical: Vertical; estimatedArr: Cents; createdQuarter: Quarter; eligibleQuarter: Quarter;
  stage: 'qualified' | 'evaluation' | 'commercial';
}
interface Deal {
  id: Id; opportunityId: Id; ownerId: Id; quarter: Quarter;
  result: 'won' | 'lost'; contractTermId?: Id; probability: Rate;
}
interface Invoice {
  id: Id; termId: Id; issuedQuarter: Quarter; dueQuarter: Quarter;
  amount: Cents; collectedQuarter: Quarter | null;
}
type ArrMovement = 'new' | 'expansion' | 'contraction' | 'churn';
type FinanceEntry =
  | { id: Id; quarter: Quarter; ledger: 'booking'; termId: Id; signedCents: Cents }
  | { id: Id; quarter: Quarter; ledger: 'arr'; accountId: Id;
      movement: ArrMovement; signedCents: Cents }
  | { id: Id; quarter: Quarter; ledger: 'cash'; signedCents: Cents;
      source: 'collection' | 'payroll' | 'commission' | 'severance' | 'delivery'
        | 'core' | 'hub' | 'initiative' | 'event' | 'financing';
      referenceId: Id };

type EventKind = 'competition' | 'attrition' | 'major-deal' | 'escalation'
  | 'fundraising' | 'product' | 'board';
interface StrategicEvent {
  id: Id; kind: EventKind; templateId: Id; targetQuarter: Quarter;
  subjectId: Id | null; options: EventOption[];
}
interface EventOption {
  id: Id; label: string; description: string; unsignedCashCost: Cents;
  effects: Effect[];
}
type Effect =
  | { kind: 'modifier'; metric: 'win' | 'pipeline' | 'adoption' | 'morale' | 'board';
      delta: Rate; targetId: Id | null; quarters: number; delay: number }
  | { kind: 'deal-price'; opportunityId: Id; multiplier: number }
  | { kind: 'capital'; amount: Cents }
  | { kind: 'departure'; employeeId: Id };
interface Initiative {
  id: Id; effect: Extract<Effect, { kind: 'modifier' }>;
  startsQuarter: Quarter; endsBeforeQuarter: Quarter;
}
type Action =
  | { kind: 'hire'; candidateId: Id; comp: Compensation; managerId: Id | 'player';
      territoryId: Id | null }
  | { kind: 'fire'; employeeId: Id }
  | { kind: 'promote'; employeeId: Id; role: Role; comp: Compensation }
  | { kind: 'comp'; employeeId: Id; comp: Compensation }
  | { kind: 'assign'; employeeId: Id; managerId: Id | 'player'; territoryId: Id | null }
  | { kind: 'open-hub'; region: RegionId }
  | { kind: 'add-territory'; hubId: Id; segment: Segment; vertical?: Vertical };
interface QuarterPlan {
  gameId: Id; targetQuarter: Quarter; actions: Action[];
  eventChoice: { eventId: Id; optionId: Id } | null;
}
interface Metrics {
  arr: Cents; arrGrowthQuarter: Rate | null; arrGrowthYear: Rate | null;
  newBookings: Cents; totalBookings: Cents; newArr: Cents; expansion: Cents;
  contraction: Cents; churn: Cents; nrr: Rate | null; grr: Rate | null;
  cash: Cents; netBurn: Cents; runwayQuarters: number | null;
  pipelineCoverage: number | null; quotaAttainment: Rate | null;
  headcount: number; valuation: Cents; operatingMargin: Rate | null;
  boardConfidence: number;
}
interface Driver {
  key: string; summary: string; metric?: keyof Metrics;
  estimatedDelta?: number; references: Id[];
}
interface Forecast { low: Metrics; base: Metrics; high: Metrics }
interface BoardTargets { endArr: Cents; maxNetBurn: Cents }
interface QuarterHistory {
  quarter: Quarter; metrics: Metrics; plan: QuarterPlan | null;
  forecast: Forecast | null; boardTargets: BoardTargets | null;
  qbrDrivers: Driver[]; ledgerEntryIds: Id[]; dealIds: Id[];
}
interface RngState {
  algorithm: 'xorshift32-v1'; masterSeed: number;
  streams: Record<'market' | 'pipeline' | 'deals' | 'customers'
    | 'people' | 'recruiting' | 'events', number>;
}
interface Assumptions {
  version: string; horizon: Quarter; targetArr: Cents;
  opening: { arr: Cents; cash: Cents; region: RegionId; roster: Role[] };
  regions: Record<RegionId, Region>;
  roles: Record<Role, { comp: Compensation; ramp: Rate[]; quotaAnnual: Cents }>;
  segments: Record<Segment, {
    dealArr: Cents; cycle: Quarter; win: Rate; qualifiedPerFullyRampedAe: number;
  }>;
  pricing: Record<Pricing, { dealFactor: number; collectionLag: Quarter }>;
  categoryEffects: Record<Category, { pipeline: Rate; adoption: Rate; win: Rate }>;
  focus: { matchPipelineMultiplier: number; nonmatchPipelineMultiplier: number };
  modifiers: Record<string, { coefficient: number; min: number; max: number }>;
  renewal: { termQuarters: number; baseChurn: Rate; baseDownsell: Rate;
    baseExpansion: Rate; downsellFraction: Rate; expansionFraction: Rate };
  costs: { coreQuarterly: Cents; deliveryRate: Rate; severanceBaseRate: Rate };
  board: { openingConfidence: number; arrGrowthTarget: Rate; burnCap: Cents;
    financeConfidenceFloor: number; financingAmounts: Cents[]; financingCooldown: Quarter };
  eventWeights: Record<EventKind, number>;
}
interface GameState {
  gameId: Id; company: Company; completedQuarter: Quarter; phase: Phase;
  rng: RngState; nextId: number; boardConfidence: number;
  lastFinancedQuarter: Quarter | null; lastFinancingAmount: Cents | null;
  earlyTargetQuarter: Quarter | null; employees: Record<Id, Employee>;
  candidates: Record<Id, Candidate>; hubs: Record<Id, Hub>;
  territories: Record<Id, Territory>; accounts: Record<Id, Account>;
  terms: Record<Id, ContractTerm>; opportunities: Record<Id, Opportunity>;
  deals: Record<Id, Deal>; invoices: Record<Id, Invoice>;
  ledger: FinanceEntry[]; history: QuarterHistory[]; pendingEvent: StrategicEvent | null;
}
interface SaveEnvelope {
  schemaVersion: number; rulesetVersion: string; revision: number; state: GameState;
}
```

Ledger and active terms reconcile to quarter snapshots. An invoice can be collected once; one booking per signed term, none for opening contracts. End ARR equals annualized value of terms active at quarter close; returns and cash movement do not change it. Board, valuation and runway are model outputs, not authoritative financial statements. See [Simulation](SIMULATION.md) for rules and units.
