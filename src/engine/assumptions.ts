const dollars = (amount: number) => amount * 100;

export const assumptions = {
  version: 'm8-economy-v1',
  horizon: 20,
  targetArr: dollars(100_000_000),
  openingArr: dollars(5_000_000),
  openingCash: dollars(20_000_000),
  reps: 3,
  headcount: 5,
  dealArr: dollars(250_000),
  dealSizeHalfRange: 0.25,
  annualQuota: dollars(1_500_000),
  cycle: 2,
  termQuarters: 4,
  openingPipelinePerRep: [5, 4],
  baseWin: 0.30,
  repVariability: 0.15,
  demandHalfRange: 0.10,
  demandWinCoefficient: 0.20,
  qualifiedPerRep: 5,
  categoryPipelineMultiplier: 1.08,
  focusPipelineMultiplier: 1.15,
  tamArr: dollars(220_000_000),
  campaignCost: dollars(250_000),
  campaignPipelineMultiplier: 1.30,
  annualPayrollBase: dollars(865_000),
  annualAeVariable: dollars(180_000),
  annualSupportVariable: dollars(65_000),
  benefitLoad: 0.22,
  deliveryRate: 0.62,
  acquisitionRate: 0.65,
  coreCost: dollars(2_000_000),
  growthTarget: 0.10,
  burnTarget: dollars(2_000_000),
};

export type Assumptions = typeof assumptions & { strategicEvents?: boolean };

export const demoSeed = 2025;
