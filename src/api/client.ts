import { db } from './db';
import { enqueueCFRequest } from './rateLimiter';
import type {
  CFContest,
  CFProblem,
  CFProblemStatistics,
  CFRatingChange,
  CFSubmission,
  CFUser,
} from './types';

const PROBLEMSET_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const CONTESTS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const USER_INFO_TTL_MS = 15 * 60 * 1000; // 15 minutes
const USER_RATING_TTL_MS = 20 * 60 * 1000; // 20 minutes

export interface CachedResult<T> {
  data: T;
  lastSyncedAt: number;
  isStale: boolean;
}

export async function getProblemset(forceRefresh = false): Promise<
  CachedResult<{ problems: CFProblem[]; problemStatistics: CFProblemStatistics[] }>
> {
  const cached = await db.problemset.get('singleton');
  const now = Date.now();
  if (cached && !forceRefresh && now - cached.fetchedAt < PROBLEMSET_TTL_MS) {
    return {
      data: {
        problems: cached.problems,
        problemStatistics: cached.problemStatistics,
      },
      lastSyncedAt: cached.fetchedAt,
      isStale: false,
    };
  }

  try {
    const res = await enqueueCFRequest<{
      problems: CFProblem[];
      problemStatistics: CFProblemStatistics[];
    }>('problemset.problems', { lang: 'en' });

    await db.problemset.put({
      id: 'singleton',
      problems: res.problems,
      problemStatistics: res.problemStatistics,
      fetchedAt: now,
    });

    return {
      data: res,
      lastSyncedAt: now,
      isStale: false,
    };
  } catch (err) {
    if (cached) {
      return {
        data: {
          problems: cached.problems,
          problemStatistics: cached.problemStatistics,
        },
        lastSyncedAt: cached.fetchedAt,
        isStale: true,
      };
    }
    throw err;
  }
}

export async function getContests(forceRefresh = false): Promise<CachedResult<CFContest[]>> {
  const cached = await db.contests.get('singleton');
  const now = Date.now();
  if (cached && !forceRefresh && now - cached.fetchedAt < CONTESTS_TTL_MS) {
    return {
      data: cached.contests,
      lastSyncedAt: cached.fetchedAt,
      isStale: false,
    };
  }

  try {
    const res = await enqueueCFRequest<CFContest[]>('contest.list', { gym: false });
    await db.contests.put({
      id: 'singleton',
      contests: res,
      fetchedAt: now,
    });
    return { data: res, lastSyncedAt: now, isStale: false };
  } catch (err) {
    if (cached) {
      return { data: cached.contests, lastSyncedAt: cached.fetchedAt, isStale: true };
    }
    throw err;
  }
}

export async function getUserInfo(
  handle: string,
  forceRefresh = false
): Promise<CachedResult<CFUser>> {
  const key = handle.trim().toLowerCase();
  const cached = await db.userInfo.get(key);
  const now = Date.now();
  if (cached && !forceRefresh && now - cached.fetchedAt < USER_INFO_TTL_MS) {
    return { data: cached.user, lastSyncedAt: cached.fetchedAt, isStale: false };
  }

  try {
    const res = await enqueueCFRequest<CFUser[]>('user.info', { handles: handle.trim() });
    const user = res[0];
    if (!user) throw new Error(`User "${handle}" not found`);
    await db.userInfo.put({
      handle: key,
      user,
      fetchedAt: now,
    });
    return { data: user, lastSyncedAt: now, isStale: false };
  } catch (err) {
    if (cached && !forceRefresh) {
      return { data: cached.user, lastSyncedAt: cached.fetchedAt, isStale: true };
    }
    throw err;
  }
}

export async function getUserRating(
  handle: string,
  forceRefresh = false
): Promise<CachedResult<CFRatingChange[]>> {
  const key = handle.trim().toLowerCase();
  const cached = await db.userRating.get(key);
  const now = Date.now();
  if (cached && !forceRefresh && now - cached.fetchedAt < USER_RATING_TTL_MS) {
    return { data: cached.changes, lastSyncedAt: cached.fetchedAt, isStale: false };
  }

  try {
    const res = await enqueueCFRequest<CFRatingChange[]>('user.rating', {
      handle: handle.trim(),
    });
    await db.userRating.put({
      handle: key,
      changes: res,
      fetchedAt: now,
    });
    return { data: res, lastSyncedAt: now, isStale: false };
  } catch (err) {
    if (cached) {
      return { data: cached.changes, lastSyncedAt: cached.fetchedAt, isStale: true };
    }
    throw err;
  }
}

export async function fetchRecentStatusDirect(
  handle: string,
  count = 10
): Promise<CFSubmission[]> {
  return enqueueCFRequest<CFSubmission[]>('user.status', {
    handle: handle.trim(),
    from: 1,
    count,
  });
}

export async function syncSubmissions(
  handle: string,
  options?: { quickCount?: number }
): Promise<CachedResult<CFSubmission[]>> {
  const key = handle.trim().toLowerCase();
  const meta = await db.syncMeta.get(key);
  const existingRows = await db.submissions.where('handle').equals(key).toArray();
  const existingIds = new Set(existingRows.map((r) => r.id));
  const hasFullSync = Boolean(meta?.lastFullSyncAt) && existingRows.length > 0;
  const now = Date.now();

  try {
    if (!hasFullSync) {
      // Full paginated sync
      const pageSize = 1000;
      let from = 1;
      const allNew: CFSubmission[] = [];

      while (true) {
        const page = await enqueueCFRequest<CFSubmission[]>('user.status', {
          handle: handle.trim(),
          from,
          count: pageSize,
        });
        if (page.length === 0) break;
        allNew.push(...page);
        if (page.length < pageSize) break;
        from += pageSize;
      }

      if (allNew.length > 0) {
        await db.submissions.bulkPut(
          allNew.map((s) => ({
            id: s.id,
            handle: key,
            creationTimeSeconds: s.creationTimeSeconds,
            data: s,
          }))
        );
      }

      await db.syncMeta.put({
        handle: key,
        lastFullSyncAt: now,
        lastIncrementalSyncAt: now,
      });
    } else {
      // Incremental sync: fetch newest and stop when hitting an ID already stored
      const pageSize = options?.quickCount ?? 50;
      let from = 1;
      const toStore: CFSubmission[] = [];

      while (true) {
        const page = await enqueueCFRequest<CFSubmission[]>('user.status', {
          handle: handle.trim(),
          from,
          count: pageSize,
        });
        if (page.length === 0) break;

        let hitExisting = false;
        for (const s of page) {
          if (existingIds.has(s.id)) {
            hitExisting = true;
            // Still update if verdict was TESTING previously
            if (s.verdict && s.verdict !== 'TESTING') {
              toStore.push(s);
            }
          } else {
            toStore.push(s);
          }
        }

        if (hitExisting || page.length < pageSize) break;
        from += pageSize;
      }

      if (toStore.length > 0) {
        await db.submissions.bulkPut(
          toStore.map((s) => ({
            id: s.id,
            handle: key,
            creationTimeSeconds: s.creationTimeSeconds,
            data: s,
          }))
        );
      }

      await db.syncMeta.put({
        handle: key,
        lastFullSyncAt: meta?.lastFullSyncAt ?? now,
        lastIncrementalSyncAt: now,
      });
    }

    const updatedRows = await db.submissions.where('handle').equals(key).toArray();
    updatedRows.sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds || b.id - a.id);

    return {
      data: updatedRows.map((r) => r.data),
      lastSyncedAt: now,
      isStale: false,
    };
  } catch (err) {
    if (existingRows.length > 0) {
      existingRows.sort((a, b) => b.creationTimeSeconds - a.creationTimeSeconds || b.id - a.id);
      return {
        data: existingRows.map((r) => r.data),
        lastSyncedAt: meta?.lastIncrementalSyncAt ?? meta?.lastFullSyncAt ?? 0,
        isStale: true,
      };
    }
    throw err;
  }
}
