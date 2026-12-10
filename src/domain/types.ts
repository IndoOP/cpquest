export interface ProblemOutcome {
  key: string;
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tags: string[];
  firstAttemptAt: number; // unix seconds
  lastAttemptAt: number; // unix seconds
  wrongBeforeAC: number;
  solvedAt?: number; // unix seconds
  attempts: number;
  s: number; // [0, 1]
  w: number; // 1.0 or 0.5
}

export interface SolvedEntry {
  key: string;
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tags: string[];
  firstSolvedAt: number; // unix seconds
}

export interface CatalogProblem {
  key: string;
  contestId: number;
  index: string;
  name: string;
  rating: number;
  tags: string[];
  solvedCount: number;
  contestYear: number;
  popZ: number; // clipped to [-2, 2]
}

export interface ConsistencySignals {
  hasHistory: boolean;
  activeDays: Set<string>; // YYYY-MM-DD in user timezone
  gapDays: number;
  active7: number;
  active28: number;
  activeRate: number;
  currentStreak: number;
  longestStreak: number;
}

export interface NormalizedUserHistory {
  outcomes: ProblemOutcome[];
  solved: Map<string, SolvedEntry>;
  attempted: Set<string>;
  activeDays: Set<string>;
}

export interface MEloParams {
  kG0: number;
  kGMin: number;
  tauG: number;
  kT0: number;
  kTMin: number;
  tauT: number;
  n0: number;
  sigma0: number;
  sigmaDrift: number;
  gamma: number;
}

export const DEFAULT_MELO_PARAMS: MEloParams = {
  kG0: 60,
  kGMin: 10,
  tauG: 40,
  kT0: 40,
  kTMin: 6,
  tauT: 15,
  n0: 30,
  sigma0: 150,
  sigmaDrift: 80,
  gamma: 25,
};

export interface SkillModel {
  thetaG: number;
  thetaFinal: number;
  displayLevel: number;
  delta: Record<string, number>;
  nG: number;
  nT: Record<string, number>;
  sigmaT: Record<string, number>;
  lastTagAttemptAt: Record<string, number>;
}

export type TagStatus = 'weak' | 'strong' | 'neutral' | 'untouched';

export interface QuestSlot {
  slotType: 'core' | 'stretch';
  problem: CatalogProblem;
  pTarget: number;
  pEstimated: number;
  reason: string;
}

export interface DailyPlan {
  dateStr: string;
  seed: number;
  pCoreBase: number;
  pCoreEffective: number;
  comebackActive: boolean;
  patchyActive: boolean;
  slots: QuestSlot[];
  generatedAt: number;
  rerollsUsed: number;
}

export interface UserSettings {
  timeZone: string;
  dailyCountOverride: number | null; // null = auto from activeRate
  contestPrepMode: boolean;
  targetDivision: 'div2' | 'div3' | 'div1';
  tagBlacklist: string[];
  crtScanlines: boolean;
  soundEnabled: boolean;
  reminderEnabled: boolean;
  reminderHour: number; // 0-23
}

export interface CoreResultRecord {
  dateStr: string;
  key: string;
  solved: boolean;
  pEstimated: number;
  completedAt: number;
  elapsedSeconds?: number;
  feedback?: 'too_easy' | 'too_hard' | 'skip';
}

export interface QuestFeedbackRecord {
  key: string;
  tags: string[];
  feedback: 'too_easy' | 'too_hard' | 'skip';
  createdAt: number;
}
