import Dexie, { type Table } from 'dexie';
import type {
  CFContest,
  CFProblem,
  CFProblemStatistics,
  CFRatingChange,
  CFSubmission,
  CFUser,
} from './types';

export interface ProblemsetCacheRow {
  id: 'singleton';
  problems: CFProblem[];
  problemStatistics: CFProblemStatistics[];
  fetchedAt: number;
}

export interface ContestsCacheRow {
  id: 'singleton';
  contests: CFContest[];
  fetchedAt: number;
}

export interface UserInfoCacheRow {
  handle: string; // lowercased
  user: CFUser;
  fetchedAt: number;
}

export interface UserRatingCacheRow {
  handle: string; // lowercased
  changes: CFRatingChange[];
  fetchedAt: number;
}

export interface SubmissionCacheRow {
  id: number;
  handle: string; // lowercased
  creationTimeSeconds: number;
  data: CFSubmission;
}

export interface SyncMetaRow {
  handle: string; // lowercased
  lastFullSyncAt?: number;
  lastIncrementalSyncAt?: number;
}

class CFQuestDatabase extends Dexie {
  problemset!: Table<ProblemsetCacheRow, 'singleton'>;
  contests!: Table<ContestsCacheRow, 'singleton'>;
  userInfo!: Table<UserInfoCacheRow, string>;
  userRating!: Table<UserRatingCacheRow, string>;
  submissions!: Table<SubmissionCacheRow, number>;
  syncMeta!: Table<SyncMetaRow, string>;

  constructor() {
    super('cf-quest-db');
    this.version(1).stores({
      problemset: 'id',
      contests: 'id',
      userInfo: 'handle',
      userRating: 'handle',
      submissions: 'id, handle, [handle+creationTimeSeconds]',
      syncMeta: 'handle',
    });
  }
}

export const db = new CFQuestDatabase();
