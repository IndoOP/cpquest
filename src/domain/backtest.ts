import {
  effectiveDifficulty,
  kStep,
  meanTagOffset,
  solveProbability,
} from './melo';
import { clamp } from './normalize';
import {
  DEFAULT_MELO_PARAMS,
  type MEloParams,
  type ProblemOutcome,
} from './types';

export interface CalibrationBin {
  label: string;
  count: number;
  meanPredicted: number;
  meanActual: number;
}

export interface BacktestModelResult {
  name: string;
  logLoss: number;
  brier: number;
  count: number;
  calibration: CalibrationBin[];
  afterBreakLogLoss?: number;
  afterBreakCount?: number;
  afterBreakMeanPred?: number;
  afterBreakMeanActual?: number;
}

export interface BacktestReport {
  totalTestOutcomes: number;
  cutoffTimestamp: number;
  baselineA: BacktestModelResult; // Contest rating only
  baselineB: BacktestModelResult; // Global Elo only
  fullMElo: BacktestModelResult; // Global + tags (gamma = params.gamma)
  fullMEloNoPop: BacktestModelResult; // Global + tags (gamma = 0)
  recommendTags: boolean;
  recommendPopShift: boolean;
}

function binaryLogLoss(y: number, p: number): number {
  const pc = clamp(p, 1e-6, 1 - 1e-6);
  // Weighted/soft outcome s in [0, 1]
  return -(y * Math.log(pc) + (1 - y) * Math.log(1 - pc));
}

function buildCalibrationBins(
  preds: { p: number; y: number }[]
): CalibrationBin[] {
  const bins: { label: string; min: number; max: number; items: { p: number; y: number }[] }[] = [
    { label: '0-25%', min: 0, max: 0.25, items: [] },
    { label: '25-50%', min: 0.25, max: 0.5, items: [] },
    { label: '50-75%', min: 0.5, max: 0.75, items: [] },
    { label: '75-100%', min: 0.75, max: 1.01, items: [] },
  ];
  for (const item of preds) {
    const bin = bins.find((b) => item.p >= b.min && item.p < b.max) ?? bins[3];
    bin.items.push(item);
  }
  return bins.map((b) => {
    const count = b.items.length;
    if (count === 0) {
      return { label: b.label, count: 0, meanPredicted: 0, meanActual: 0 };
    }
    const meanPredicted = b.items.reduce((s, x) => s + x.p, 0) / count;
    const meanActual = b.items.reduce((s, x) => s + x.y, 0) / count;
    return { label: b.label, count, meanPredicted, meanActual };
  });
}

function evaluateSequential(
  name: string,
  train: ProblemOutcome[],
  test: ProblemOutcome[],
  contestRating: number | undefined,
  params: MEloParams,
  mode: 'contest_only' | 'global_elo' | 'full_melo',
  popZByKey?: Map<string, number>
): BacktestModelResult {
  const isRated = contestRating !== undefined && contestRating > 0;
  let thetaG = isRated ? contestRating : 800;
  const delta: Record<string, number> = {};
  const nT: Record<string, number> = {};
  let nG = 0;

  const updateOne = (o: ProblemOutcome) => {
    if (mode === 'contest_only') return;
    const popZ = popZByKey?.get(o.key) ?? 0;
    const dEff = effectiveDifficulty(o.rating, popZ, params.gamma);
    const thetaEff =
      mode === 'full_melo' ? thetaG + meanTagOffset(o.tags, delta) : thetaG;
    const p = solveProbability(thetaEff, dEff);
    const err = o.s - p;

    const kg = kStep(nG, params.kG0, params.kGMin, params.tauG);
    thetaG += kg * err * o.w;
    nG++;

    if (mode === 'full_melo' && o.tags.length > 0) {
      const inv = 1 / o.tags.length;
      for (const t of o.tags) {
        const c = nT[t] ?? 0;
        const kt = kStep(c, params.kT0, params.kTMin, params.tauT);
        delta[t] = (delta[t] ?? 0) + kt * err * o.w * inv;
        nT[t] = c + 1;
      }
    }
  };

  for (const o of train) {
    updateOne(o);
  }

  let totalLoss = 0;
  let totalBrier = 0;
  const pairs: { p: number; y: number }[] = [];

  let breakLoss = 0;
  let breakCount = 0;
  let breakPredSum = 0;
  let breakActualSum = 0;

  let prevAttemptAt = train.length > 0 ? train[train.length - 1].firstAttemptAt : 0;

  for (const o of test) {
    const popZ = popZByKey?.get(o.key) ?? 0;
    const dEff =
      mode === 'contest_only'
        ? o.rating
        : effectiveDifficulty(o.rating, popZ, params.gamma);
    const thetaAnchor = isRated
      ? (nG * thetaG + params.n0 * contestRating) / (nG + params.n0)
      : thetaG;
    const thetaPred =
      mode === 'contest_only'
        ? isRated
          ? contestRating
          : 800
        : mode === 'full_melo'
          ? thetaAnchor + meanTagOffset(o.tags, delta)
          : thetaAnchor;

    const p = solveProbability(thetaPred, dEff);
    const y = o.s >= 0.5 ? 1 : 0;
    const ll = binaryLogLoss(o.s, p);
    totalLoss += ll;
    totalBrier += (o.s - p) * (o.s - p);
    pairs.push({ p, y });

    const gapDays = prevAttemptAt > 0 ? (o.firstAttemptAt - prevAttemptAt) / 86400 : 0;
    if (gapDays >= 7) {
      breakCount++;
      breakLoss += ll;
      breakPredSum += p;
      breakActualSum += y;
    }
    prevAttemptAt = o.firstAttemptAt;

    // Online update as we step through the test window
    updateOne(o);
  }

  const count = test.length || 1;
  return {
    name,
    logLoss: totalLoss / count,
    brier: totalBrier / count,
    count: test.length,
    calibration: buildCalibrationBins(pairs),
    afterBreakCount: breakCount,
    afterBreakLogLoss: breakCount > 0 ? breakLoss / breakCount : undefined,
    afterBreakMeanPred: breakCount > 0 ? breakPredSum / breakCount : undefined,
    afterBreakMeanActual: breakCount > 0 ? breakActualSum / breakCount : undefined,
  };
}

export function runBacktest(
  outcomes: ProblemOutcome[],
  contestRating: number | undefined,
  nowSeconds: number,
  params: MEloParams = DEFAULT_MELO_PARAMS,
  popZByKey?: Map<string, number>
): BacktestReport {
  const thirtyDaysAgo = nowSeconds - 30 * 86400;
  let train = outcomes.filter((o) => o.firstAttemptAt < thirtyDaysAgo);
  let test = outcomes.filter((o) => o.firstAttemptAt >= thirtyDaysAgo);

  // Fallback split (80/20) if user has fewer than 5 outcomes in the last 30 days
  if (test.length < 5 && outcomes.length >= 10) {
    const splitIdx = Math.floor(outcomes.length * 0.8);
    train = outcomes.slice(0, splitIdx);
    test = outcomes.slice(splitIdx);
  }

  const baselineA = evaluateSequential(
    'Baseline A (Contest Rating Only)',
    train,
    test,
    contestRating,
    params,
    'contest_only',
    popZByKey
  );
  const baselineB = evaluateSequential(
    'Baseline B (Global Elo Only)',
    train,
    test,
    contestRating,
    params,
    'global_elo',
    popZByKey
  );
  const fullMElo = evaluateSequential(
    `Full M-Elo (gamma=${params.gamma})`,
    train,
    test,
    contestRating,
    params,
    'full_melo',
    popZByKey
  );
  const fullMEloNoPop = evaluateSequential(
    'Full M-Elo (gamma=0)',
    train,
    test,
    contestRating,
    { ...params, gamma: 0 },
    'full_melo',
    popZByKey
  );

  return {
    totalTestOutcomes: test.length,
    cutoffTimestamp: thirtyDaysAgo,
    baselineA,
    baselineB,
    fullMElo,
    fullMEloNoPop,
    recommendTags: fullMElo.logLoss <= baselineB.logLoss,
    recommendPopShift: fullMElo.logLoss < fullMEloNoPop.logLoss,
  };
}
