import { clamp } from './normalize';
import {
  DEFAULT_MELO_PARAMS,
  type MEloParams,
  type ProblemOutcome,
  type QuestFeedbackRecord,
  type SkillModel,
  type TagStatus,
} from './types';

export const ALL_CF_TAGS = [
  'implementation',
  'math',
  'greedy',
  'dp',
  'data structures',
  'brute force',
  'constructive algorithms',
  'graphs',
  'sortings',
  'binary search',
  'dfs and similar',
  'trees',
  'strings',
  'number theory',
  'combinatorics',
  'two pointers',
  'bitmasks',
  'geometry',
  'shortest paths',
  'dsu',
  'divide and conquer',
  'probabilities',
  'games',
  'hashing',
  'flows',
  'interactive',
  'matrices',
  'fft',
  'ternary search',
  'meet-in-the-middle',
] as const;

export function solveProbability(theta: number, difficulty: number): number {
  return 1 / (1 + Math.pow(10, (difficulty - theta) / 400));
}

export function effectiveDifficulty(
  rating: number,
  popZ: number,
  gamma: number
): number {
  const shift = clamp(gamma * popZ, -75, 75);
  return rating - shift;
}

export function kStep(n: number, k0: number, kMin: number, tau: number): number {
  return kMin + (k0 - kMin) / (1 + n / tau);
}

export function meanTagOffset(
  tags: string[],
  delta: Record<string, number>
): number {
  if (tags.length === 0) return 0;
  let sum = 0;
  for (const t of tags) {
    sum += delta[t] ?? 0;
  }
  return sum / tags.length;
}

export function computeTagSigma(
  nT: number,
  lastAttemptAt: number | undefined,
  nowSeconds: number,
  params: MEloParams
): number {
  const baseVar = (params.sigma0 * params.sigma0) / (1 + nT);
  const daysSince =
    lastAttemptAt !== undefined
      ? Math.max(0, (nowSeconds - lastAttemptAt) / 86400)
      : 365; // untouched tags get 1 year of drift
  const driftVar = (daysSince / 365) * (params.sigmaDrift * params.sigmaDrift);
  return Math.sqrt(baseVar + driftVar);
}

export function replayHistory(
  outcomes: ProblemOutcome[],
  contestRating: number | undefined,
  nowSeconds: number,
  params: MEloParams = DEFAULT_MELO_PARAMS,
  options?: {
    popZByKey?: Map<string, number>;
    comebackBoostRecentN?: number;
    useTagOffsets?: boolean;
    speedByKey?: Map<string, number>;
    feedbackRecords?: QuestFeedbackRecord[];
  }
): SkillModel {
  const isRated = contestRating !== undefined && contestRating > 0;
  let thetaG = isRated ? contestRating : 700;
  const delta: Record<string, number> = {};
  const nT: Record<string, number> = {};
  const lastTagAttemptAt: Record<string, number> = {};
  let nG = 0;

  const useTags = options?.useTagOffsets ?? true;
  const boostRecentN = options?.comebackBoostRecentN ?? 0;
  const boostStartIdx = Math.max(0, outcomes.length - boostRecentN);

  for (let i = 0; i < outcomes.length; i++) {
    const o = outcomes[i];
    const popZ = options?.popZByKey?.get(o.key) ?? 0;
    const dEff = effectiveDifficulty(o.rating, popZ, params.gamma);
    const thetaEff = useTags ? thetaG + meanTagOffset(o.tags, delta) : thetaG;
    const p = solveProbability(thetaEff, dEff);

    // Speed signal from in-app quest timer
    const elapsed = options?.speedByKey?.get(o.key);
    let effectiveS = o.s;
    if (elapsed !== undefined && elapsed > 0 && o.s > 0) {
      if (elapsed > 2700) effectiveS = Math.max(0.4, o.s * 0.9);
      else if (elapsed <= 600) effectiveS = Math.min(1.0, o.s + 0.05);
    }

    const err = effectiveS - p;

    const kGMult = i >= boostStartIdx && boostRecentN > 0 ? 1.5 : 1.0;
    const kg = kStep(nG, params.kG0, params.kGMin, params.tauG) * kGMult;
    thetaG += kg * err * o.w;
    nG++;

    if (useTags && o.tags.length > 0) {
      const invTagCount = 1 / o.tags.length;
      for (const tag of o.tags) {
        const count = nT[tag] ?? 0;
        const kt = kStep(count, params.kT0, params.kTMin, params.tauT);
        delta[tag] = (delta[tag] ?? 0) + kt * err * o.w * invTagCount;
        nT[tag] = count + 1;
        lastTagAttemptAt[tag] = Math.max(
          lastTagAttemptAt[tag] ?? 0,
          o.lastAttemptAt
        );
      }
    }
  }

  // Apply explicit quest feedback nudges ("too_easy" / "too_hard")
  if (useTags && options?.feedbackRecords) {
    for (const fb of options.feedbackRecords) {
      if (fb.feedback === 'skip') continue;
      const sign = fb.feedback === 'too_easy' ? 1 : -1;
      thetaG += sign * 8;
      for (const tag of fb.tags) {
        delta[tag] = (delta[tag] ?? 0) + sign * 15;
      }
    }
  }

  const thetaFinal = isRated
    ? (nG * thetaG + params.n0 * contestRating) / (nG + params.n0)
    : thetaG;

  const displayLevel = Math.round(thetaFinal / 50) * 50;

  const allTags = new Set<string>([...ALL_CF_TAGS, ...Object.keys(nT)]);
  const sigmaT: Record<string, number> = {};
  for (const tag of allTags) {
    if (delta[tag] === undefined) delta[tag] = 0;
    if (nT[tag] === undefined) nT[tag] = 0;
    sigmaT[tag] = computeTagSigma(
      nT[tag],
      lastTagAttemptAt[tag],
      nowSeconds,
      params
    );
  }

  return {
    thetaG,
    thetaFinal,
    displayLevel,
    delta,
    nG,
    nT,
    sigmaT,
    lastTagAttemptAt,
  };
}

export function getTagStatus(
  deltaVal: number,
  nT: number
): TagStatus {
  if (nT === 0) return 'untouched';
  if (deltaVal <= -100) return 'weak';
  if (deltaVal >= 100) return 'strong';
  return 'neutral';
}

export interface ClassTitleInfo {
  title: string;
  color: string;
  minLevel: number;
}

const CLASS_TIERS: ClassTitleInfo[] = [
  { minLevel: 2400, title: 'Grandmaster', color: '#ff5d73' },
  { minLevel: 2100, title: 'Master', color: '#ffc857' },
  { minLevel: 1900, title: 'Candidate Master', color: '#b388ff' },
  { minLevel: 1600, title: 'Expert', color: '#4cc9f0' },
  { minLevel: 1400, title: 'Specialist', color: '#5dff8f' },
  { minLevel: 1200, title: 'Pupil', color: '#5dff8f' },
  { minLevel: 0, title: 'Apprentice', color: '#9398b8' },
];

export function classTitleForLevel(level: number): ClassTitleInfo {
  for (const tier of CLASS_TIERS) {
    if (level >= tier.minLevel) return tier;
  }
  return CLASS_TIERS[CLASS_TIERS.length - 1];
}
