import { fetchRecentStatusDirect, getProblemset, getUserInfo } from '../api/client';
import type { CFProblem, CFUser } from '../api/types';

export const VERIFICATION_WINDOW_SECONDS = 10 * 60; // 10 minutes

export interface VerificationChallenge {
  handle: string;
  user: CFUser;
  problem: {
    contestId: number;
    index: string;
    name: string;
    rating?: number;
  };
  issuedAtSeconds: number;
  expiresAtSeconds: number;
  fallbackToken: string;
}

export interface VerifiedSession {
  handle: string;
  verifiedAt: number;
  method: 'compile_error' | 'profile_name';
}

const SESSION_KEY = 'cf_quest_session_v1';

export function loadVerifiedSession(): VerifiedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VerifiedSession;
    if (!parsed.handle || !parsed.verifiedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveVerifiedSession(session: VerifiedSession): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearVerifiedSession(): void {
  localStorage.removeItem(SESSION_KEY);
}

function generateToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'CFQ-';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export async function startHandleVerification(handleInput: string): Promise<VerificationChallenge> {
  const trimmed = handleInput.trim();
  if (!trimmed) {
    throw new Error('Please enter a Codeforces handle.');
  }

  // 1. Confirm user exists
  const { data: user } = await getUserInfo(trimmed, true);

  // 2. Fetch catalog and recent submissions to pick an easy unsolved problem
  const [{ data: problemset }, recent] = await Promise.all([
    getProblemset(false),
    fetchRecentStatusDirect(user.handle, 100),
  ]);

  const solvedKeys = new Set<string>();
  for (const sub of recent) {
    if (sub.verdict === 'OK' && sub.problem.contestId) {
      solvedKeys.add(`${sub.problem.contestId}-${sub.problem.index}`);
    }
  }

  const easyPool = problemset.problems.filter(
    (p): p is CFProblem & { contestId: number } =>
      typeof p.contestId === 'number' &&
      p.rating !== undefined &&
      p.rating >= 800 &&
      p.rating <= 1000 &&
      !p.tags.includes('*special') &&
      !solvedKeys.has(`${p.contestId}-${p.index}`)
  );

  const fallbackPool = problemset.problems.filter(
    (p): p is CFProblem & { contestId: number } =>
      typeof p.contestId === 'number' && !solvedKeys.has(`${p.contestId}-${p.index}`)
  );

  const pool = easyPool.length > 0 ? easyPool : fallbackPool;
  if (pool.length === 0) {
    throw new Error('Could not find an unsolved problem in catalog.');
  }

  const picked = pool[Math.floor(Math.random() * Math.min(pool.length, 250))];
  const issuedAtSeconds = Math.floor(Date.now() / 1000) - 5; // 5s clock skew buffer

  return {
    handle: user.handle,
    user,
    problem: {
      contestId: picked.contestId,
      index: picked.index,
      name: picked.name,
      rating: picked.rating,
    },
    issuedAtSeconds,
    expiresAtSeconds: issuedAtSeconds + VERIFICATION_WINDOW_SECONDS,
    fallbackToken: generateToken(),
  };
}

export async function checkCompileErrorVerification(
  challenge: VerificationChallenge
): Promise<{ verified: boolean; expired: boolean; reason?: string }> {
  const nowSec = Math.floor(Date.now() / 1000);
  if (nowSec > challenge.expiresAtSeconds) {
    return {
      verified: false,
      expired: true,
      reason: '10-minute verification window expired. Issue a new challenge.',
    };
  }

  const recent = await fetchRecentStatusDirect(challenge.handle, 10);
  const match = recent.find(
    (s) =>
      s.verdict === 'COMPILATION_ERROR' &&
      s.problem.contestId === challenge.problem.contestId &&
      s.problem.index === challenge.problem.index &&
      s.creationTimeSeconds >= challenge.issuedAtSeconds &&
      s.creationTimeSeconds <= challenge.expiresAtSeconds
  );

  if (match) {
    return { verified: true, expired: false };
  }

  return {
    verified: false,
    expired: false,
    reason: 'No matching COMPILATION_ERROR submission found yet.',
  };
}

export async function checkProfileNameVerification(
  challenge: VerificationChallenge
): Promise<{ verified: boolean; reason?: string }> {
  const { data: user } = await getUserInfo(challenge.handle, true);
  const combined = `${user.firstName ?? ''} ${user.lastName ?? ''}`;
  if (combined.includes(challenge.fallbackToken)) {
    return { verified: true };
  }
  return {
    verified: false,
    reason: `Token ${challenge.fallbackToken} not found in first/last name yet.`,
  };
}
