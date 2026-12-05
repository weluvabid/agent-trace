/** Canonical sample observations shared by the local and Groq agent runtimes. */
export interface ScenarioObservation {
  readonly period: string;
  readonly visitors: number;
  readonly conversions: number;
  readonly accounts: number;
  readonly eligibleAccounts: number;
}

export const SCENARIO_DATASET_ID = 'agenttrace-business-scenario-v1';

export const scenarioObservations: readonly ScenarioObservation[] = [
  {
    period: '2026-09-07',
    visitors: 12_480,
    conversions: 462,
    accounts: 1_240,
    eligibleAccounts: 1_018,
  },
  {
    period: '2026-09-14',
    visitors: 13_105,
    conversions: 491,
    accounts: 1_268,
    eligibleAccounts: 1_041,
  },
  {
    period: '2026-09-21',
    visitors: 12_890,
    conversions: 475,
    accounts: 1_291,
    eligibleAccounts: 1_058,
  },
  {
    period: '2026-09-28',
    visitors: 13_640,
    conversions: 526,
    accounts: 1_315,
    eligibleAccounts: 1_083,
  },
  {
    period: '2026-10-05',
    visitors: 14_120,
    conversions: 548,
    accounts: 1_342,
    eligibleAccounts: 1_105,
  },
  {
    period: '2026-10-12',
    visitors: 13_875,
    conversions: 519,
    accounts: 1_366,
    eligibleAccounts: 1_121,
  },
  {
    period: '2026-10-19',
    visitors: 14_560,
    conversions: 571,
    accounts: 1_391,
    eligibleAccounts: 1_146,
  },
  {
    period: '2026-10-26',
    visitors: 14_230,
    conversions: 552,
    accounts: 1_418,
    eligibleAccounts: 1_165,
  },
  {
    period: '2026-11-02',
    visitors: 15_010,
    conversions: 593,
    accounts: 1_447,
    eligibleAccounts: 1_189,
  },
  {
    period: '2026-11-09',
    visitors: 14_780,
    conversions: 579,
    accounts: 1_473,
    eligibleAccounts: 1_212,
  },
  {
    period: '2026-11-16',
    visitors: 15_420,
    conversions: 612,
    accounts: 1_501,
    eligibleAccounts: 1_236,
  },
  {
    period: '2026-11-23',
    visitors: 15_190,
    conversions: 601,
    accounts: 1_528,
    eligibleAccounts: 1_258,
  },
] as const;

export type ScenarioMetric = 'conversion_rate' | 'account_eligibility';

export interface ScenarioMetricResult {
  readonly metric: ScenarioMetric;
  readonly value: number;
  readonly unit: 'percent';
  readonly numerator: number;
  readonly denominator: number;
  readonly sampleSize: number;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly dataset: string;
  readonly definition: string;
}

export function calculateScenarioMetric(metric: ScenarioMetric): ScenarioMetricResult {
  if (metric !== 'conversion_rate' && metric !== 'account_eligibility') {
    throw new Error(`Unsupported scenario metric: ${String(metric)}.`);
  }

  if (scenarioObservations.length === 0) {
    throw new Error('The scenario dataset contains no observations.');
  }

  const totals = scenarioObservations.reduce(
    (aggregate, observation) => {
      aggregate.visitors += observation.visitors;
      aggregate.conversions += observation.conversions;
      aggregate.accounts += observation.accounts;
      aggregate.eligibleAccounts += observation.eligibleAccounts;

      return aggregate;
    },
    { visitors: 0, conversions: 0, accounts: 0, eligibleAccounts: 0 },
  );

  const numerator = metric === 'conversion_rate' ? totals.conversions : totals.eligibleAccounts;
  const denominator = metric === 'conversion_rate' ? totals.visitors : totals.accounts;

  if (denominator <= 0) {
    throw new Error(`Cannot calculate ${metric}: the denominator must be greater than zero.`);
  }

  return {
    metric,
    value: Number(((numerator / denominator) * 100).toFixed(2)),
    unit: 'percent',
    numerator,
    denominator,
    sampleSize: scenarioObservations.length,
    periodStart: scenarioObservations[0].period,
    periodEnd: scenarioObservations[scenarioObservations.length - 1].period,
    dataset: SCENARIO_DATASET_ID,
    definition:
      metric === 'conversion_rate'
        ? 'Total conversions divided by total visitors across the scenario period.'
        : 'Eligible accounts divided by total accounts across the scenario period.',
  };
}
