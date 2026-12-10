import type { CFRatingChange } from '../api/types';
import { effectiveDifficulty, meanTagOffset, solveProbability } from './melo';
import { clamp } from './normalize';
import {
  DEFAULT_MELO_PARAMS,
  type CatalogProblem,
  type ConsistencySignals,
  type CoreResultRecord,
  type DailyPlan,
  type MEloParams,
  type QuestSlot,
  type SkillModel,
  type SolvedEntry,
  type UserSettings,
} from './types';

// Mulberry32 deterministic PRNG for reproducible daily plans
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng: () => number, mean: number, std: number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return mean + z * std;
}

export function computeAdaptivePCore(
  recentCoreResults: CoreResultRecord[],
  baseTarget = 0.7
): number {
  if (recentCoreResults.length < 5) return clamp(baseTarget, 0.55, 0.8);
  const last10 = recentCoreResults.slice(-10);
  const solvedCount = last10.filter((r) => r.solved).length;
  const rate = solvedCount / last10.length;
  let next = baseTarget;
  if (rate < 0.55) next += 0.05;
  else if (rate > 0.8) next -= 0.05;
  return clamp(next, 0.55, 0.8);
}

export function computeContestPrepFocusTags(
  catalog: CatalogProblem[],
  targetDivision: UserSettings['targetDivision']
): Set<string> {
  const [minR, maxR] =
    targetDivision === 'div3'
      ? [800, 1200]
      : targetDivision === 'div2'
        ? [800, 1500]
        : [1500, 2200];

  // Take problems from the most recent contests in the catalog
  const recentThreshold = Math.max(
    0,
    catalog.reduce((mx, p) => Math.max(mx, p.contestId), 0) - 120
  );
  const tagCounts = new Map<string, number>();

  for (const p of catalog) {
    if (p.contestId < recentThreshold) continue;
    if (p.rating < minR || p.rating > maxR) continue;
    for (const t of p.tags) {
      tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
    }
  }

  const sorted = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([t]) => t);

  if (sorted.length > 0) return new Set(sorted);
  return new Set(['implementation', 'math', 'greedy', 'constructive algorithms', 'dp']);
}

export function collectMissedCoreResults(
  previousPlan: DailyPlan | null,
  todayStr: string,
  solved: Map<string, SolvedEntry>,
  manualCompletedKeys: string[],
  existingResults: CoreResultRecord[]
): CoreResultRecord[] {
  if (!previousPlan || previousPlan.dateStr === todayStr) return [];
  const manualSet = new Set(manualCompletedKeys);
  const existingSet = new Set(
    existingResults.map((r) => `${r.dateStr}:${r.key}`)
  );

  const misses: CoreResultRecord[] = [];
  for (const slot of previousPlan.slots) {
    if (slot.slotType !== 'core') continue;
    const id = `${previousPlan.dateStr}:${slot.problem.key}`;
    if (existingSet.has(id)) continue;
    const isSolved =
      solved.has(slot.problem.key) || manualSet.has(slot.problem.key);
    if (!isSolved) {
      misses.push({
        dateStr: previousPlan.dateStr,
        key: slot.problem.key,
        solved: false,
        pEstimated: slot.pEstimated,
        completedAt: Date.now(),
      });
    }
  }
  return misses;
}

function buildReason(
  problem: CatalogProblem,
  model: SkillModel,
  pEst: number,
  slotType: 'core' | 'stretch'
): string {
  const pct = Math.round(pEst * 100);
  if (problem.tags.length > 0) {
    // Find weakest or most uncertain tag on this problem
    let focusTag = problem.tags[0];
    let lowestDelta = Infinity;
    for (const t of problem.tags) {
      const d = model.delta[t] ?? 0;
      if (d < lowestDelta) {
        lowestDelta = d;
        focusTag = t;
      }
    }
    const nT = model.nT[focusTag] ?? 0;
    if (nT === 0) {
      return `Untouched tag "${focusTag}" — calibrating your skill; solve chance ≈ ${pct}%.`;
    }
    if (lowestDelta <= -60) {
      return `You're ${Math.abs(Math.round(lowestDelta))} pts below your level in ${focusTag}; solve chance ≈ ${pct}%.`;
    }
    if (slotType === 'stretch') {
      return `Stretch challenge in ${problem.tags.slice(0, 2).join(' + ')}; solve chance ≈ ${pct}%.`;
    }
    return `Balanced practice in ${problem.tags.slice(0, 2).join(' + ')}; solve chance ≈ ${pct}%.`;
  }
  return `Rating ${problem.rating} ${slotType} quest; solve chance ≈ ${pct}%.`;
}

export interface PlanInput {
  dateStr: string;
  seed: number;
  catalog: CatalogProblem[];
  solved: Map<string, SolvedEntry>;
  recentlySuggestedKeys: Set<string>;
  model: SkillModel;
  consistency: ConsistencySignals;
  settings: UserSettings;
  pCoreBase: number;
  comebackDaysRemaining: number;
  params?: MEloParams;
}

export function generateDailyPlan(input: PlanInput): DailyPlan {
  const {
    dateStr,
    seed,
    catalog,
    solved,
    recentlySuggestedKeys,
    model,
    consistency,
    settings,
    pCoreBase,
    comebackDaysRemaining,
    params = DEFAULT_MELO_PARAMS,
  } = input;

  const rng = createRng(seed);
  const blacklist = new Set(settings.tagBlacklist);

  // 1. Consistency adjustments (brand-new users with no history are NOT in comeback mode)
  const comebackActive =
    consistency.hasHistory &&
    (consistency.gapDays >= 7 || comebackDaysRemaining > 0);
  const patchyActive =
    consistency.hasHistory && !comebackActive && consistency.active7 <= 2;

  const comebackBonus = comebackActive ? 0.1 : 0;
  const patchyBonus = patchyActive ? 0.05 : 0;
  const prepBase = settings.contestPrepMode ? Math.max(pCoreBase, 0.75) : pCoreBase;

  const pCoreEffective = clamp(
    prepBase + Math.max(comebackBonus, patchyBonus),
    0.55,
    0.85
  );
  const pStretchTarget = clamp(
    pCoreEffective - (comebackActive ? 0.2 : 0.3),
    0.25,
    0.7
  );

  // 2. Daily problem count
  let count: number;
  if (settings.dailyCountOverride !== null) {
    count = clamp(settings.dailyCountOverride, 1, 3);
  } else if (!consistency.hasHistory) {
    count = 2; // Brand-new users start with 2 quests
  } else if (consistency.activeRate < 0.4) {
    count = 1;
  } else if (consistency.activeRate < 0.7) {
    count = 2;
  } else {
    count = 3;
  }

  const slotTypes: ('core' | 'stretch')[] =
    count === 1 ? ['core'] : count === 2 ? ['core', 'stretch'] : ['core', 'core', 'stretch'];

  // 3. Filter candidates
  const candidates = catalog.filter((p) => {
    if (solved.has(p.key)) return false;
    if (recentlySuggestedKeys.has(p.key)) return false;
    if (p.tags.some((t) => blacklist.has(t))) return false;
    return true;
  });

  // 4. Sample tag skills once for this plan
  const sampledDelta: Record<string, number> = {};
  for (const tag of Object.keys(model.delta)) {
    const mean = model.delta[tag] ?? 0;
    const sigma = model.sigmaT[tag] ?? params.sigma0;
    const nT = model.nT[tag] ?? 0;
    const draw = sampleNormal(rng, mean, sigma);
    // For tags with n_t < 3, never sample above the mean
    sampledDelta[tag] = nT < 3 ? Math.min(draw, mean) : draw;
  }

  const focusTags = computeContestPrepFocusTags(catalog, settings.targetDivision);
  const chosenTags = new Set<string>();
  const chosenContests = new Set<number>();
  const chosenKeys = new Set<string>();
  const slots: QuestSlot[] = [];

  for (const slotType of slotTypes) {
    const pTarget = slotType === 'core' ? pCoreEffective : pStretchTarget;
    let bestProblem: CatalogProblem | null = null;
    let bestScore = -Infinity;
    let bestPEst = pTarget;

    for (const p of candidates) {
      if (chosenKeys.has(p.key)) continue;

      const dEff = effectiveDifficulty(p.rating, p.popZ, params.gamma);
      const thetaSampled = model.thetaFinal + meanTagOffset(p.tags, sampledDelta);
      const pSampled = solveProbability(thetaSampled, dEff);

      const thetaMean = model.thetaFinal + meanTagOffset(p.tags, model.delta);
      const pMean = solveProbability(thetaMean, dEff);

      const diff = pSampled - pTarget;
      const fit = Math.exp(-(diff * diff) / (2 * 0.1 * 0.1));

      let learn = 0;
      if (p.tags.length > 0) {
        let sum = 0;
        for (const t of p.tags) {
          const d = model.delta[t] ?? 0;
          const s = model.sigmaT[t] ?? params.sigma0;
          sum += clamp((-d + s) / 200, 0, 1.5);
        }
        learn = sum / p.tags.length;
      }

      const pop = clamp(p.popZ, -2, 2) / 4 + 0.5;
      const focus =
        settings.contestPrepMode && p.tags.some((t) => focusTags.has(t)) ? 1 : 0;

      // MMR-style diversity penalty
      let penalty = 0;
      for (const t of p.tags) {
        if (chosenTags.has(t)) penalty += 1.0;
      }
      if (chosenContests.has(p.contestId)) penalty += 1.0;

      const score = 3 * fit + 2 * learn + 0.5 * pop + (settings.contestPrepMode ? 0.5 * focus : 0) - penalty;
      if (score > bestScore) {
        bestScore = score;
        bestProblem = p;
        bestPEst = pMean;
      }
    }

    if (bestProblem) {
      chosenKeys.add(bestProblem.key);
      chosenContests.add(bestProblem.contestId);
      for (const t of bestProblem.tags) chosenTags.add(t);

      slots.push({
        slotType,
        problem: bestProblem,
        pTarget,
        pEstimated: bestPEst,
        reason: buildReason(bestProblem, model, bestPEst, slotType),
      });
    }
  }

  return {
    dateStr,
    seed,
    pCoreBase,
    pCoreEffective,
    comebackActive,
    patchyActive,
    slots,
    generatedAt: Date.now(),
    rerollsUsed: 0,
  };
}

export interface UpsolveItem {
  contestId: number;
  contestName: string;
  contestTimeSeconds: number;
  problem: CatalogProblem;
  pEstimated: number;
}

export function buildUpsolveQueue(
  ratingChanges: CFRatingChange[],
  catalog: CatalogProblem[],
  solved: Map<string, SolvedEntry>,
  model: SkillModel,
  params: MEloParams = DEFAULT_MELO_PARAMS
): UpsolveItem[] {
  const contestMap = new Map<number, CFRatingChange>();
  for (const rc of ratingChanges) {
    contestMap.set(rc.contestId, rc);
  }

  const items: UpsolveItem[] = [];
  for (const p of catalog) {
    const rc = contestMap.get(p.contestId);
    if (!rc) continue;
    if (solved.has(p.key)) continue;

    const dEff = effectiveDifficulty(p.rating, p.popZ, params.gamma);
    const thetaEff = model.thetaFinal + meanTagOffset(p.tags, model.delta);
    const pEstimated = solveProbability(thetaEff, dEff);

    items.push({
      contestId: p.contestId,
      contestName: rc.contestName,
      contestTimeSeconds: rc.ratingUpdateTimeSeconds,
      problem: p,
      pEstimated,
    });
  }

  // Newest contest first, then problem index ascending
  items.sort(
    (a, b) =>
      b.contestTimeSeconds - a.contestTimeSeconds ||
      a.problem.index.localeCompare(b.problem.index)
  );
  return items;
}

export function generateMiniContest(
  catalog: CatalogProblem[],
  solved: Map<string, SolvedEntry>,
  model: SkillModel,
  seed: number,
  params: MEloParams = DEFAULT_MELO_PARAMS
): QuestSlot[] {
  const targets = [0.82, 0.68, 0.48];
  const rng = createRng(seed);
  const chosenKeys = new Set<string>();
  const chosenContests = new Set<number>();
  const candidates = catalog.filter((p) => !solved.has(p.key));
  const result: QuestSlot[] = [];

  for (let i = 0; i < targets.length; i++) {
    const pTarget = targets[i];
    let best: CatalogProblem | null = null;
    let bestScore = -Infinity;
    let bestP = pTarget;

    for (const p of candidates) {
      if (chosenKeys.has(p.key) || chosenContests.has(p.contestId)) continue;
      const dEff = effectiveDifficulty(p.rating, p.popZ, params.gamma);
      const thetaEff = model.thetaFinal + meanTagOffset(p.tags, model.delta);
      const pEst = solveProbability(thetaEff, dEff);
      const diff = pEst - pTarget;
      const fit = Math.exp(-(diff * diff) / (2 * 0.08 * 0.08));
      const noise = rng() * 0.05;
      const score = fit + noise;
      if (score > bestScore) {
        bestScore = score;
        best = p;
        bestP = pEst;
      }
    }

    if (best) {
      chosenKeys.add(best.key);
      chosenContests.add(best.contestId);
      result.push({
        slotType: i < 2 ? 'core' : 'stretch',
        problem: best,
        pTarget,
        pEstimated: bestP,
        reason: `Mini-contest ${String.fromCharCode(65 + i)} • solve chance ≈ ${Math.round(bestP * 100)}%`,
      });
    }
  }

  return result;
}
