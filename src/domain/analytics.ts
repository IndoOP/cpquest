import { formatDateInTz } from './normalize';
import { getTagStatus } from './melo';
import type {
  SkillModel,
  SolvedEntry,
  TagStatus,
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
