import { describe, expect, it } from 'vitest';
import type { CFContest, CFProblem, CFProblemStatistics, CFSubmission } from '../../api/types';
import { buildDiv2Readiness, buildRevisitQueue } from '../analytics';
import { runBacktest } from '../backtest';
import {
  buildFoundationsLadder,
  generateBeginnerPlan,
  isBeginnerMode,
} from '../foundations';
import {
  computeTagSigma,
  effectiveDifficulty,
  kStep,
  replayHistory,
  solveProbability,
} from '../melo';
import {
  buildCatalog,
  computeConsistency,
  formatDateInTz,
  normalizeSubmissions,
} from '../normalize';
import {
  buildTagLadder,
  parsePracticeQuery,
  queryPracticeProblems,
} from '../practice';
import {
  collectMissedCoreResults,
  computeAdaptivePCore,
  generateDailyPlan,
} from '../recommender';
import { DEFAULT_MELO_PARAMS, type UserSettings } from '../types';

function makeSub(
  id: number,
  contestId: number,
  index: string,
  rating: number,
  tags: string[],
  verdict: CFSubmission['verdict'],
  creationTimeSeconds: number
): CFSubmission {
  return {
    id,
    contestId,
    creationTimeSeconds,
    relativeTimeSeconds: 0,
    problem: {
      contestId,
      index,
      name: `Problem ${contestId}${index}`,
      type: 'PROGRAMMING',
      rating,
      tags,
    },
    author: {
      members: [{ handle: 'tester' }],
      participantType: 'PRACTICE',
      ghost: false,
    },
    programmingLanguage: 'GNU C++20',
    verdict,
    passedTestCount: verdict === 'OK' ? 10 : 1,
    timeConsumedMillis: 50,
    memoryConsumedBytes: 1024,
  };
}

const DEFAULT_SETTINGS: UserSettings = {
  timeZone: 'UTC',
  dailyCountOverride: null,
  contestPrepMode: false,
  targetDivision: 'div2',
  tagBlacklist: [],
  crtScanlines: false,
  soundEnabled: false,
  reminderEnabled: false,
  reminderHour: 20,
};

describe('normalizeSubmissions & outcome table', () => {
  it('assigns exact outcome scores and weights per spec', () => {
    const subs: CFSubmission[] = [
      // 1. First-try AC -> s=1.0, w=1.0
      makeSub(1, 100, 'A', 800, ['math'], 'OK', 1000),
      // 2. 3 wrong attempts then AC -> s=0.7, w=1.0
      makeSub(2, 100, 'B', 1000, ['dp'], 'WRONG_ANSWER', 2000),
      makeSub(3, 100, 'B', 1000, ['dp'], 'TIME_LIMIT_EXCEEDED', 2100),
      makeSub(4, 100, 'B', 1000, ['dp'], 'WRONG_ANSWER', 2200),
      makeSub(5, 100, 'B', 1000, ['dp'], 'OK', 2300),
      // 3. 7 wrong attempts then AC -> clamped at s=0.5, w=1.0
      ...Array.from({ length: 7 }, (_, i) =>
        makeSub(10 + i, 101, 'C', 1200, ['greedy'], 'WRONG_ANSWER', 3000 + i)
      ),
      makeSub(20, 101, 'C', 1200, ['greedy'], 'OK', 3100),
      // 4. >=2 failed attempts, never solved -> s=0, w=0.5
      makeSub(30, 102, 'A', 1300, ['graphs'], 'WRONG_ANSWER', 4000),
      makeSub(31, 102, 'A', 1300, ['graphs'], 'RUNTIME_ERROR', 4100),
      // 5. Single failed attempt -> ignored
      makeSub(40, 103, 'A', 1400, ['trees'], 'WRONG_ANSWER', 5000),
    ];

    const res = normalizeSubmissions(subs, 'UTC');
    expect(res.outcomes).toHaveLength(4);
    expect(res.outcomes[0]).toMatchObject({ key: '100-A', s: 1.0, w: 1.0 });
    expect(res.outcomes[1]).toMatchObject({ key: '100-B', s: 0.7, w: 1.0, wrongBeforeAC: 3 });
    expect(res.outcomes[2]).toMatchObject({ key: '101-C', s: 0.5, w: 1.0 });
    expect(res.outcomes[3]).toMatchObject({ key: '102-A', s: 0, w: 0.5 });
    expect(res.attempted.has('103-A')).toBe(true);
    expect(res.solved.size).toBe(3);
  });
});

describe('timezone streak & consistency edge cases', () => {
  it('handles timezone day boundaries accurately', () => {
    // 2026-06-10 20:00:00 UTC = 2026-06-11 01:30:00 Asia/Kolkata
    const ts = Math.floor(Date.UTC(2026, 5, 10, 20, 0, 0) / 1000);
    expect(formatDateInTz(ts, 'UTC')).toBe('2026-06-10');
    expect(formatDateInTz(ts, 'Asia/Kolkata')).toBe('2026-06-11');
  });

  it('computes currentStreak, longestStreak, gapDays, active7, active28', () => {
    const nowSec = Math.floor(Date.UTC(2026, 5, 10, 12, 0, 0) / 1000);
    // Solved on June 9, June 8, June 7 (today is June 10, so gapDays=1, streak=3)
    // Plus an older 4-day streak in May
    const activeDays = new Set([
      '2026-05-01',
      '2026-05-02',
      '2026-05-03',
      '2026-05-04',
      '2026-06-07',
      '2026-06-08',
      '2026-06-09',
    ]);
    const c = computeConsistency(activeDays, nowSec, 'UTC');
    expect(c.gapDays).toBe(1);
    expect(c.currentStreak).toBe(3);
    expect(c.longestStreak).toBe(4);
    expect(c.active7).toBe(3);
    expect(c.active28).toBe(3);
  });

  it('breaks currentStreak when gapDays >= 2', () => {
    const nowSec = Math.floor(Date.UTC(2026, 5, 10, 12, 0, 0) / 1000);
    const activeDays = new Set(['2026-06-07', '2026-06-08']);
    const c = computeConsistency(activeDays, nowSec, 'UTC');
    expect(c.gapDays).toBe(2);
    expect(c.currentStreak).toBe(0);
    expect(c.longestStreak).toBe(2);
  });
});

describe('M-Elo model, K decay, and uncertainty', () => {
  it('decays K monotonically from K0 to Kmin', () => {
    const k0 = kStep(0, 60, 10, 40);
    const k40 = kStep(40, 60, 10, 40);
    const k1000 = kStep(1000, 60, 10, 40);
    expect(k0).toBe(60);
    expect(k40).toBe(35);
    expect(k1000).toBeGreaterThan(10);
    expect(k1000).toBeLessThan(12);
  });

  it('increases tag sigma with inactivity drift', () => {
    const now = 10_000_000;
    const fresh = computeTagSigma(5, now - 86400, now, DEFAULT_MELO_PARAMS);
    const stale = computeTagSigma(5, now - 365 * 86400, now, DEFAULT_MELO_PARAMS);
    expect(stale).toBeGreaterThan(fresh);
  });

  it('computes solveProbability on Codeforces 400-point Elo scale', () => {
    expect(solveProbability(1500, 1500)).toBeCloseTo(0.5, 5);
    expect(solveProbability(1700, 1500)).toBeCloseTo(0.7597, 3);
    expect(solveProbability(1900, 1500)).toBeCloseTo(0.9091, 3);
  });

  it('caps popZ difficulty shift at +-75', () => {
    expect(effectiveDifficulty(1500, 2, 50)).toBe(1425);
    expect(effectiveDifficulty(1500, -2, 50)).toBe(1575);
  });
});

describe('Recommender: consistency rules, diversity, and user fixtures', () => {
  function makeCatalog(): ReturnType<typeof buildCatalog> {
    const problems: CFProblem[] = [];
    const stats: CFProblemStatistics[] = [];
    const contests: CFContest[] = [];
    const tagPool = ['dp', 'greedy', 'math', 'graphs', 'trees', 'binary search'];

    for (let cid = 1900; cid < 1940; cid++) {
      contests.push({
        id: cid,
        name: `Round ${cid}`,
        type: 'CF',
        phase: 'FINISHED',
        frozen: false,
        durationSeconds: 7200,
        startTimeSeconds: 1700000000 + (cid - 1900) * 86400 * 7,
      });
      for (let idx = 0; idx < 4; idx++) {
        const index = String.fromCharCode(65 + idx);
        const rating = 800 + idx * 400;
        const tags = [tagPool[(cid + idx) % tagPool.length], tagPool[(cid + idx + 2) % tagPool.length]];
        problems.push({
          contestId: cid,
          index,
          name: `Task ${cid}${index}`,
          type: 'PROGRAMMING',
          rating,
          tags,
        });
        stats.push({
          contestId: cid,
          index,
          solvedCount: 5000 - idx * 1000 + (cid % 5) * 200,
        });
      }
    }
    return buildCatalog(problems, stats, contests);
  }

  it('triggers comeback mode (+0.10 core target, 0.20 stretch gap) after >=7d break', () => {
    const catalog = makeCatalog();
    const nowSec = Math.floor(Date.now() / 1000);
    const model = replayHistory([], 1400, nowSec);
    const consistency = computeConsistency(new Set(['2025-01-01']), nowSec, 'UTC');

    const plan = generateDailyPlan({
      dateStr: '2026-12-09',
      seed: 42,
      catalog,
      solved: new Map(),
      recentlySuggestedKeys: new Set(),
      model,
      consistency,
      settings: { ...DEFAULT_SETTINGS, dailyCountOverride: 3 },
      pCoreBase: 0.7,
      comebackDaysRemaining: 0,
    });

    expect(plan.comebackActive).toBe(true);
    expect(plan.pCoreEffective).toBeCloseTo(0.8, 5);
    const stretch = plan.slots.find((s) => s.slotType === 'stretch');
    expect(stretch?.pTarget).toBeCloseTo(0.6, 5);
    // Diversity: no duplicate contests
    const contests = new Set(plan.slots.map((s) => s.problem.contestId));
    expect(contests.size).toBe(plan.slots.length);
  });

  it('adjusts adaptive P*_core based on last 10 core results', () => {
    const low = Array.from({ length: 10 }, (_, i) => ({
      dateStr: `2026-01-0${i}`,
      key: `1-${i}`,
      solved: i < 4, // 40% < 55%
      pEstimated: 0.7,
      completedAt: i,
    }));
    expect(computeAdaptivePCore(low, 0.7)).toBeCloseTo(0.75, 5);

    const high = Array.from({ length: 10 }, (_, i) => ({
      dateStr: `2026-01-0${i}`,
      key: `1-${i}`,
      solved: i < 9, // 90% > 80%
      pEstimated: 0.7,
      completedAt: i,
    }));
    expect(computeAdaptivePCore(high, 0.7)).toBeCloseTo(0.65, 5);
  });

  it('runs end-to-end for new, mid-level, and 2000+ user fixtures including backtest', () => {
    const catalog = makeCatalog();
    const nowSec = Math.floor(Date.now() / 1000);

    const profiles = [
      { name: 'new_user', rating: undefined, baseRating: 800, count: 15 },
      { name: 'mid_user', rating: 1450, baseRating: 1400, count: 40 },
      { name: 'high_user', rating: 2100, baseRating: 2050, count: 60 },
    ];

    for (const prof of profiles) {
      const subs: CFSubmission[] = [];
      for (let i = 0; i < prof.count; i++) {
        const ts = nowSec - (prof.count - i) * 86400;
        const r = prof.baseRating + ((i % 3) - 1) * 200;
        const tag = i % 2 === 0 ? 'dp' : 'greedy';
        subs.push(
          makeSub(
            i + 1,
            1800 + i,
            'B',
            r,
            [tag],
            i % 4 === 0 ? 'WRONG_ANSWER' : 'OK',
            ts
          )
        );
        if (i % 4 === 0) {
          subs.push(makeSub(1000 + i, 1800 + i, 'B', r, [tag], 'OK', ts + 60));
        }
      }

      const history = normalizeSubmissions(subs, 'UTC');
      const consistency = computeConsistency(history.activeDays, nowSec, 'UTC');
      const model = replayHistory(history.outcomes, prof.rating, nowSec);
      const plan = generateDailyPlan({
        dateStr: '2026-12-09',
        seed: 123,
        catalog,
        solved: history.solved,
        recentlySuggestedKeys: new Set(),
        model,
        consistency,
        settings: DEFAULT_SETTINGS,
        pCoreBase: 0.7,
        comebackDaysRemaining: 0,
      });

      expect(plan.slots.length).toBeGreaterThanOrEqual(1);
      const report = runBacktest(history.outcomes, prof.rating, nowSec);
      expect(report.totalTestOutcomes).toBeGreaterThan(0);
      expect(Number.isFinite(report.fullMElo.logLoss)).toBe(true);
    }
  });
});

describe('Phase 0-3 regression & feature tests', () => {
  function makeRichCatalog() {
    const problems: CFProblem[] = [];
    const stats: CFProblemStatistics[] = [];
    const contests: CFContest[] = [];
    const contestNames = new Map<number, string>();
    const tags = ['implementation', 'math', 'brute force', 'strings', 'sortings', 'greedy', 'dp'];

    for (let cid = 2000; cid < 2020; cid++) {
      const name = `Codeforces Round ${cid} (Div. 2)`;
      contestNames.set(cid, name);
      contests.push({
        id: cid,
        name,
        type: 'CF',
        phase: 'FINISHED',
        frozen: false,
        durationSeconds: 7200,
        startTimeSeconds: 1710000000 + (cid - 2000) * 86400 * 7,
      });
      for (let i = 0; i < 6; i++) {
        const index = String.fromCharCode(65 + i);
        const rating = 800 + i * 300;
        const t = tags[(cid + i) % tags.length];
        problems.push({
          contestId: cid,
          index,
          name: `Problem ${cid}${index}`,
          type: 'PROGRAMMING',
          rating,
          tags: [t],
        });
        stats.push({
          contestId: cid,
          index,
          solvedCount: 20000 - i * 3000 - (cid - 2000) * 100,
        });
      }
    }
    return {
      catalog: buildCatalog(problems, stats, contests),
      contestNames,
    };
  }

  it('does not trigger comeback mode for brand-new users with no history', () => {
    const { catalog } = makeRichCatalog();
    const nowSec = Math.floor(Date.now() / 1000);
    const model = replayHistory([], undefined, nowSec);
    const consistency = computeConsistency(new Set(), nowSec, 'UTC');

    expect(consistency.hasHistory).toBe(false);
    expect(consistency.gapDays).toBe(0);

    const plan = generateDailyPlan({
      dateStr: '2026-12-10',
      seed: 1,
      catalog,
      solved: new Map(),
      recentlySuggestedKeys: new Set(),
      model,
      consistency,
      settings: DEFAULT_SETTINGS,
      pCoreBase: 0.7,
      comebackDaysRemaining: 0,
    });

    expect(plan.comebackActive).toBe(false);
    expect(plan.slots.length).toBe(2);
  });

  it('records yesterday unsolved core quests as misses so adaptive P* does not ratchet down', () => {
    const { catalog } = makeRichCatalog();
    const nowSec = Math.floor(Date.now() / 1000);
    const model = replayHistory([], 1400, nowSec);
    const consistency = computeConsistency(new Set(['2026-12-08']), nowSec, 'UTC');

    const yesterdayPlan = generateDailyPlan({
      dateStr: '2026-12-09',
      seed: 1,
      catalog,
      solved: new Map(),
      recentlySuggestedKeys: new Set(),
      model,
      consistency,
      settings: { ...DEFAULT_SETTINGS, dailyCountOverride: 3 },
      pCoreBase: 0.7,
      comebackDaysRemaining: 0,
    });

    const misses = collectMissedCoreResults(
      yesterdayPlan,
      '2026-12-10',
      new Map(),
      [],
      []
    );
    expect(misses.length).toBe(2); // 2 core slots missed
    expect(misses.every((m) => m.solved === false)).toBe(true);

    // 5 wins + 5 misses = 50% < 55%, so P* should ease UP to 0.75 instead of ratcheting down
    const wins = Array.from({ length: 5 }, (_, i) => ({
      dateStr: `2026-12-0${i}`,
      key: `w-${i}`,
      solved: true,
      pEstimated: 0.7,
      completedAt: i,
    }));
    const manyMisses = Array.from({ length: 5 }, (_, i) => ({
      dateStr: `2026-12-1${i}`,
      key: `m-${i}`,
      solved: false,
      pEstimated: 0.7,
      completedAt: i,
    }));
    expect(computeAdaptivePCore([...wins, ...manyMisses], 0.7)).toBeCloseTo(0.75, 5);
  });

  it('applies speed signal and quest feedback to M-Elo replayHistory', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const subs = [makeSub(1, 2000, 'A', 1200, ['dp'], 'OK', nowSec - 100)];
    const history = normalizeSubmissions(subs, 'UTC');

    const baseModel = replayHistory(history.outcomes, 1200, nowSec);
    const slowModel = replayHistory(history.outcomes, 1200, nowSec, DEFAULT_MELO_PARAMS, {
      speedByKey: new Map([['2000-A', 3600]]), // 1h slow solve
    });
    const tooEasyModel = replayHistory(history.outcomes, 1200, nowSec, DEFAULT_MELO_PARAMS, {
      feedbackRecords: [{ key: '2000-A', tags: ['dp'], feedback: 'too_easy', createdAt: nowSec }],
    });

    expect(slowModel.thetaG).toBeLessThan(baseModel.thetaG);
    expect(tooEasyModel.delta['dp']).toBeGreaterThan(baseModel.delta['dp']);
  });

  it('builds Foundations ladder, unlocks stages at 70%, and hands over at 40 solves or level 1100', () => {
    const { catalog } = makeRichCatalog();
    const nowSec = Math.floor(Date.now() / 1000);
    const modelLow = replayHistory([], undefined, nowSec);
    expect(isBeginnerMode(new Map(), modelLow)).toBe(true);

    const ladder = buildFoundationsLadder(catalog, new Map(), 5);
    expect(ladder[0].unlocked).toBe(true);
    expect(ladder[1].unlocked).toBe(false);

    const plan = generateBeginnerPlan({
      dateStr: '2026-12-10',
      seed: 1,
      catalog,
      solved: new Map(),
      recentlySuggestedKeys: new Set(),
      model: modelLow,
      settings: DEFAULT_SETTINGS,
    });
    expect(plan.slots.length).toBe(2);

    const modelHigh = replayHistory([], 1200, nowSec);
    expect(isBeginnerMode(new Map(), modelHigh)).toBe(false);
  });

  it('parses Practice free-text queries, filters, sorts, and builds tag ladders', () => {
    const parsed = parsePracticeQuery('dp 1400-1600');
    expect(parsed.tags).toEqual(['dp']);
    expect(parsed.ratingMin).toBe(1400);
    expect(parsed.ratingMax).toBe(1600);

    const { catalog, contestNames } = makeRichCatalog();
    const nowSec = Math.floor(Date.now() / 1000);
    const model = replayHistory([], 1400, nowSec);

    const results = queryPracticeProblems(
      catalog,
      contestNames,
      new Map(),
      new Set(),
      new Set(),
      model,
      {
        tags: ['dp'],
        ratingMin: 800,
        ratingMax: 2400,
        status: 'unsolved',
        hideRecentlySuggested: false,
        division: 'div2',
        letter: '',
        sortBy: 'rating_asc',
        count: 10,
      }
    );
    expect(results.length).toBeGreaterThan(0);
    for (let i = 1; i < results.length; i++) {
      expect(results[i].problem.rating).toBeGreaterThanOrEqual(
        results[i - 1].problem.rating
      );
    }

    const ladder = buildTagLadder(catalog, contestNames, new Map(), model, 'dp', 5);
    expect(ladder.length).toBeGreaterThan(0);
  });

  it('computes Div. 2 contest readiness and Revisit queue', () => {
    const { catalog, contestNames } = makeRichCatalog();
    const nowSec = Math.floor(Date.now() / 1000);
    const model = replayHistory([], 1400, nowSec);
    const readiness = buildDiv2Readiness(catalog, contestNames, model);
    expect(readiness.length).toBe(6);
    expect(readiness[0].pEstimated).toBeGreaterThan(readiness[5].pEstimated);

    const oldShakySubs = [
      makeSub(1, 2000, 'B', 1100, ['math'], 'WRONG_ANSWER', nowSec - 20 * 86400),
      makeSub(2, 2000, 'B', 1100, ['math'], 'WRONG_ANSWER', nowSec - 20 * 86400 + 30),
      makeSub(3, 2000, 'B', 1100, ['math'], 'OK', nowSec - 20 * 86400 + 60),
    ];
    const hist = normalizeSubmissions(oldShakySubs, 'UTC');
    const revisit = buildRevisitQueue(hist.outcomes, nowSec, 14);
    expect(revisit).toHaveLength(1);
    expect(revisit[0].wrongBeforeAC).toBe(2);
  });
});
