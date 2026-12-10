import type {
  CFContest,
  CFProblem,
  CFProblemStatistics,
  CFSubmission,
} from '../api/types';
import type {
  CatalogProblem,
  ConsistencySignals,
  NormalizedUserHistory,
  ProblemOutcome,
  SolvedEntry,
} from './types';

export function problemKey(contestId: number, index: string): string {
  return `${contestId}-${index}`;
}

export function filterMetaTags(tags: string[]): string[] {
  return tags.filter((t) => !t.startsWith('*'));
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function formatDateInTz(unixSeconds: number, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(unixSeconds * 1000));
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date(unixSeconds * 1000));
  }
}

function addDaysToDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function diffDaysDateStr(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  const ta = Date.UTC(ya, ma - 1, da);
  const tb = Date.UTC(yb, mb - 1, db);
  return Math.round((ta - tb) / (24 * 60 * 60 * 1000));
}

export function normalizeSubmissions(
  submissions: CFSubmission[],
  timeZone: string
): NormalizedUserHistory {
  const byProblem = new Map<string, CFSubmission[]>();
  const activeDays = new Set<string>();

  for (const sub of submissions) {
    if (sub.verdict === 'TESTING') continue;
    const cid = sub.problem.contestId ?? sub.contestId;
    if (cid === undefined) continue;

    if (sub.verdict === 'OK') {
      activeDays.add(formatDateInTz(sub.creationTimeSeconds, timeZone));
    }

    const key = problemKey(cid, sub.problem.index);
    const list = byProblem.get(key);
    if (list) {
      list.push(sub);
    } else {
      byProblem.set(key, [sub]);
    }
  }

  const outcomes: ProblemOutcome[] = [];
  const solved = new Map<string, SolvedEntry>();
  const attempted = new Set<string>();

  for (const [key, subs] of byProblem.entries()) {
    subs.sort((a, b) => a.creationTimeSeconds - b.creationTimeSeconds || a.id - b.id);
    const first = subs[0];
    const cid = (first.problem.contestId ?? first.contestId)!;
    const tags = filterMetaTags(first.problem.tags);
    const rating = first.problem.rating;

    let wrongBeforeAC = 0;
    let solvedAt: number | undefined;
    for (const s of subs) {
      if (s.verdict === 'OK') {
        solvedAt = s.creationTimeSeconds;
        break;
      }
      wrongBeforeAC++;
    }

    if (solvedAt !== undefined) {
      solved.set(key, {
        key,
        contestId: cid,
        index: first.problem.index,
        name: first.problem.name,
        rating: rating ?? 0,
        tags,
        firstSolvedAt: solvedAt,
      });
    } else {
      attempted.add(key);
    }

    // Only rated problems with non-meta tags (or even empty tags) enter M-Elo outcomes
    if (rating === undefined) continue;

    const firstAttemptAt = first.creationTimeSeconds;
    const lastAttemptAt = subs[subs.length - 1].creationTimeSeconds;
    const attempts = subs.length;

    if (solvedAt !== undefined) {
      const s = wrongBeforeAC === 0 ? 1.0 : Math.max(0.5, 1 - 0.1 * wrongBeforeAC);
      outcomes.push({
        key,
        contestId: cid,
        index: first.problem.index,
        name: first.problem.name,
        rating,
        tags,
        firstAttemptAt,
        lastAttemptAt,
        wrongBeforeAC,
        solvedAt,
        attempts,
        s,
        w: 1.0,
      });
    } else if (attempts >= 2) {
      outcomes.push({
        key,
        contestId: cid,
        index: first.problem.index,
        name: first.problem.name,
        rating,
        tags,
        firstAttemptAt,
        lastAttemptAt,
        wrongBeforeAC: attempts,
        attempts,
        s: 0,
        w: 0.5,
      });
    }
    // Single failed attempt with no solve is ignored per spec
  }

  outcomes.sort((a, b) => a.firstAttemptAt - b.firstAttemptAt);

  return { outcomes, solved, attempted, activeDays };
}

export function computeConsistency(
  activeDays: Set<string>,
  nowSeconds: number,
  timeZone: string
): ConsistencySignals {
  const todayStr = formatDateInTz(nowSeconds, timeZone);

  if (activeDays.size === 0) {
    return {
      hasHistory: false,
      activeDays,
      gapDays: 0,
      active7: 0,
      active28: 0,
      activeRate: 0,
      currentStreak: 0,
      longestStreak: 0,
    };
  }

  const sorted = Array.from(activeDays).sort();
  const lastDay = sorted[sorted.length - 1];
  const gapDays = Math.max(0, diffDaysDateStr(todayStr, lastDay));

  let active7 = 0;
  for (let i = 0; i < 7; i++) {
    if (activeDays.has(addDaysToDateStr(todayStr, -i))) active7++;
  }

  let active28 = 0;
  for (let i = 0; i < 28; i++) {
    if (activeDays.has(addDaysToDateStr(todayStr, -i))) active28++;
  }

  // Current streak: consecutive days ending today or yesterday
  let currentStreak = 0;
  if (gapDays <= 1) {
    let cursor = gapDays === 0 ? todayStr : addDaysToDateStr(todayStr, -1);
    while (activeDays.has(cursor)) {
      currentStreak++;
      cursor = addDaysToDateStr(cursor, -1);
    }
  }

  // Longest streak across all activeDays
  let longestStreak = 0;
  let run = 0;
  let prev: string | null = null;
  for (const day of sorted) {
    if (prev && diffDaysDateStr(day, prev) === 1) {
      run++;
    } else {
      run = 1;
    }
    if (run > longestStreak) longestStreak = run;
    prev = day;
  }

  return {
    hasHistory: true,
    activeDays,
    gapDays,
    active7,
    active28,
    activeRate: active28 / 28,
    currentStreak,
    longestStreak,
  };
}

export function buildCatalog(
  problems: CFProblem[],
  stats: CFProblemStatistics[],
  contests: CFContest[]
): CatalogProblem[] {
  const statMap = new Map<string, number>();
  for (const st of stats) {
    if (st.contestId !== undefined) {
      statMap.set(problemKey(st.contestId, st.index), st.solvedCount);
    }
  }

  const contestYearMap = new Map<number, number>();
  for (const c of contests) {
    if (c.startTimeSeconds) {
      contestYearMap.set(c.id, new Date(c.startTimeSeconds * 1000).getUTCFullYear());
    }
  }

  const fallbackYear = new Date().getUTCFullYear();
  const rawList: Omit<CatalogProblem, 'popZ'>[] = [];

  for (const p of problems) {
    if (p.contestId === undefined || p.rating === undefined) continue;
    const tags = filterMetaTags(p.tags);
    if (p.tags.includes('*special')) continue;

    const key = problemKey(p.contestId, p.index);
    rawList.push({
      key,
      contestId: p.contestId,
      index: p.index,
      name: p.name,
      rating: p.rating,
      tags,
      solvedCount: statMap.get(key) ?? 0,
      contestYear: contestYearMap.get(p.contestId) ?? fallbackYear,
    });
  }

  // Cohort stats: (ratingBucket, contestYear) with fallback to ratingBucket
  const cohortValues = new Map<string, number[]>();
  const bucketValues = new Map<number, number[]>();

  for (const item of rawList) {
    const bucket = Math.floor(item.rating / 100) * 100;
    const cohortKey = `${bucket}-${item.contestYear}`;
    const logVal = Math.log1p(item.solvedCount);

    const cArr = cohortValues.get(cohortKey);
    if (cArr) cArr.push(logVal);
    else cohortValues.set(cohortKey, [logVal]);

    const bArr = bucketValues.get(bucket);
    if (bArr) bArr.push(logVal);
    else bucketValues.set(bucket, [logVal]);
  }

  const meanStd = (arr: number[]): { mean: number; std: number } => {
    if (arr.length === 0) return { mean: 0, std: 1 };
    let sum = 0;
    for (const v of arr) sum += v;
    const mean = sum / arr.length;
    let sq = 0;
    for (const v of arr) sq += (v - mean) * (v - mean);
    const std = Math.sqrt(sq / arr.length);
    return { mean, std };
  };

  const cohortStats = new Map<string, { mean: number; std: number; count: number }>();
  for (const [k, arr] of cohortValues.entries()) {
    const ms = meanStd(arr);
    cohortStats.set(k, { ...ms, count: arr.length });
  }

  const bucketStats = new Map<number, { mean: number; std: number }>();
  for (const [b, arr] of bucketValues.entries()) {
    bucketStats.set(b, meanStd(arr));
  }

  return rawList.map((item) => {
    const bucket = Math.floor(item.rating / 100) * 100;
    const cohortKey = `${bucket}-${item.contestYear}`;
    const cs = cohortStats.get(cohortKey);
    const statsToUse = cs && cs.count >= 10 ? cs : bucketStats.get(bucket)!;
    const logVal = Math.log1p(item.solvedCount);
    const z = statsToUse.std > 1e-9 ? (logVal - statsToUse.mean) / statsToUse.std : 0;
    return {
      ...item,
      popZ: clamp(z, -2, 2),
    };
  });
}
