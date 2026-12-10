import { effectiveDifficulty, getTagStatus, meanTagOffset, solveProbability } from './melo';
import { formatDateInTz } from './normalize';
import {
  DEFAULT_MELO_PARAMS,
  type CatalogProblem,
  type ProblemOutcome,
  type SkillModel,
  type SolvedEntry,
  type TagStatus,
} from './types';

export interface RatingBucket {
  rating: number;
  count: number;
}

export function buildRatingHistogram(
  solved: Map<string, SolvedEntry>,
  bucketSize = 200
): RatingBucket[] {
  const counts = new Map<number, number>();
  for (const entry of solved.values()) {
    if (!entry.rating || entry.rating <= 0) continue;
    const b = Math.floor(entry.rating / bucketSize) * bucketSize;
    counts.set(b, (counts.get(b) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rating, count]) => ({ rating, count }));
}

export function buildAttemptedHistogram(
  attempted: Set<string>,
  catalog: CatalogProblem[],
  bucketSize = 200
): RatingBucket[] {
  const catalogMap = new Map(catalog.map((c) => [c.key, c]));
  const counts = new Map<number, number>();
  for (const key of attempted) {
    const item = catalogMap.get(key);
    if (!item || item.rating <= 0) continue;
    const b = Math.floor(item.rating / bucketSize) * bucketSize;
    counts.set(b, (counts.get(b) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([rating, count]) => ({ rating, count }));
}

export interface Div2ReadinessSlot {
  letter: string;
  avgRating: number;
  pEstimated: number;
  verdict: 'Likely' | 'Toss-up' | 'Stretch';
}

export function buildDiv2Readiness(
  catalog: CatalogProblem[],
  contestNames: Map<number, string>,
  model: SkillModel
): Div2ReadinessSlot[] {
  const div2Problems = catalog
    .filter((p) => {
      const name = (contestNames.get(p.contestId) ?? '').toLowerCase();
      return name.includes('div. 2') || name.includes('div.2');
    })
    .sort((a, b) => b.contestId - a.contestId);

  // Use the most recent ~30 Div. 2 contests
  const recentContests = new Set<number>();
  for (const p of div2Problems) {
    recentContests.add(p.contestId);
    if (recentContests.size >= 30) break;
  }

  const letters = ['A', 'B', 'C', 'D', 'E', 'F'];
  const result: Div2ReadinessSlot[] = [];

  for (const letter of letters) {
    const group = div2Problems.filter(
      (p) => recentContests.has(p.contestId) && p.index.charAt(0).toUpperCase() === letter
    );
    if (group.length === 0) continue;

    let ratingSum = 0;
    let pSum = 0;
    for (const p of group) {
      ratingSum += p.rating;
      const dEff = effectiveDifficulty(p.rating, p.popZ, DEFAULT_MELO_PARAMS.gamma);
      const thetaEff = model.thetaFinal + meanTagOffset(p.tags, model.delta);
      pSum += solveProbability(thetaEff, dEff);
    }

    const avgRating = Math.round(ratingSum / group.length);
    const pEstimated = pSum / group.length;
    const verdict: Div2ReadinessSlot['verdict'] =
      pEstimated >= 0.65 ? 'Likely' : pEstimated >= 0.4 ? 'Toss-up' : 'Stretch';

    result.push({ letter, avgRating, pEstimated, verdict });
  }

  return result;
}

export interface RevisitItem {
  key: string;
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tags: string[];
  wrongBeforeAC: number;
  daysAgo: number;
}

export function buildRevisitQueue(
  outcomes: ProblemOutcome[],
  nowSeconds: number,
  minDaysAgo = 14
): RevisitItem[] {
  const items: RevisitItem[] = [];
  for (const o of outcomes) {
    if (o.solvedAt === undefined || o.wrongBeforeAC < 2) continue;
    const daysAgo = Math.floor((nowSeconds - o.solvedAt) / 86400);
    if (daysAgo < minDaysAgo) continue;
    items.push({
      key: o.key,
      contestId: o.contestId,
      index: o.index,
      name: o.name,
      rating: o.rating,
      tags: o.tags,
      wrongBeforeAC: o.wrongBeforeAC,
      daysAgo,
    });
  }
  items.sort((a, b) => b.wrongBeforeAC - a.wrongBeforeAC || b.daysAgo - a.daysAgo);
  return items;
}

export interface TagMasteryRow {
  tag: string;
  solvedCount: number;
  attemptsCount: number;
  delta: number;
  tagLevel: number;
  sigma: number;
  status: TagStatus;
}

export function buildTagMastery(
  model: SkillModel,
  solved: Map<string, SolvedEntry>
): TagMasteryRow[] {
  const solvedByTag = new Map<string, number>();
  for (const entry of solved.values()) {
    for (const t of entry.tags) {
      solvedByTag.set(t, (solvedByTag.get(t) ?? 0) + 1);
    }
  }

  const rows: TagMasteryRow[] = [];
  for (const tag of Object.keys(model.delta)) {
    const delta = model.delta[tag] ?? 0;
    const nT = model.nT[tag] ?? 0;
    const sigma = model.sigmaT[tag] ?? 150;
    rows.push({
      tag,
      solvedCount: solvedByTag.get(tag) ?? 0,
      attemptsCount: nT,
      delta,
      tagLevel: Math.round(model.thetaFinal + delta),
      sigma: Math.round(sigma),
      status: getTagStatus(delta, nT),
    });
  }

  rows.sort((a, b) => {
    // Untouched at the bottom, otherwise sorted by delta ascending (weakest first)
    if (a.status === 'untouched' && b.status !== 'untouched') return 1;
    if (b.status === 'untouched' && a.status !== 'untouched') return -1;
    return a.delta - b.delta;
  });

  return rows;
}

export interface WeeklyRecapStats {
  problemsSolved: number;
  hardestSolved: SolvedEntry | null;
  activeDaysThisWeek: number;
  strongestTag: { tag: string; count: number; delta: number } | null;
  weakestTag: { tag: string; count: number; delta: number } | null;
  levelEstimate: number;
}

export function buildWeeklyRecap(
  solved: Map<string, SolvedEntry>,
  model: SkillModel,
  nowSeconds: number,
  timeZone: string
): WeeklyRecapStats {
  const weekAgo = nowSeconds - 7 * 86400;
  const weekEntries: SolvedEntry[] = [];
  const activeDates = new Set<string>();
  const tagCounts = new Map<string, number>();

  for (const entry of solved.values()) {
    if (entry.firstSolvedAt >= weekAgo) {
      weekEntries.push(entry);
      activeDates.add(formatDateInTz(entry.firstSolvedAt, timeZone));
      for (const t of entry.tags) {
        tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
      }
    }
  }

  let hardestSolved: SolvedEntry | null = null;
  for (const e of weekEntries) {
    if (!hardestSolved || e.rating > hardestSolved.rating) {
      hardestSolved = e;
    }
  }

  let strongestTag: WeeklyRecapStats['strongestTag'] = null;
  let weakestTag: WeeklyRecapStats['weakestTag'] = null;

  for (const [tag, count] of tagCounts.entries()) {
    const delta = model.delta[tag] ?? 0;
    if (!strongestTag || delta > strongestTag.delta) {
      strongestTag = { tag, count, delta };
    }
    if (!weakestTag || delta < weakestTag.delta) {
      weakestTag = { tag, count, delta };
    }
  }

  return {
    problemsSolved: weekEntries.length,
    hardestSolved,
    activeDaysThisWeek: activeDates.size,
    strongestTag,
    weakestTag,
    levelEstimate: model.displayLevel,
  };
}
