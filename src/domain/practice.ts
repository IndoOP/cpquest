import { ALL_CF_TAGS, effectiveDifficulty, meanTagOffset, solveProbability } from './melo';
import { clamp } from './normalize';
import {
  DEFAULT_MELO_PARAMS,
  type CatalogProblem,
  type MEloParams,
  type SkillModel,
  type SolvedEntry,
} from './types';

export type PracticeSortOption =
  | 'best_match'
  | 'rating_asc'
  | 'rating_desc'
  | 'solve_chance_asc'
  | 'solve_chance_desc'
  | 'most_solved'
  | 'newest_contest'
  | 'oldest_contest'
  | 'weakest_tag';

export interface PracticeFilter {
  tags: string[];
  ratingMin: number;
  ratingMax: number;
  status: 'all' | 'unsolved' | 'attempted';
  hideRecentlySuggested: boolean;
  division: 'all' | 'div1' | 'div2' | 'div3' | 'div4';
  letter: string; // '' | 'A' | 'B' | 'C' | 'D' | 'E' | 'F+'
  sortBy: PracticeSortOption;
  count: number;
}

export interface PracticeResult {
  problem: CatalogProblem;
  contestName: string;
  pEstimated: number;
  matchScore: number;
  weakestTagDelta: number;
}

export function parsePracticeQuery(text: string): {
  tags: string[];
  ratingMin?: number;
  ratingMax?: number;
} {
  const lower = text.toLowerCase().trim();
  if (!lower) return { tags: [] };

  let ratingMin: number | undefined;
  let ratingMax: number | undefined;

  // Match range like "1400-1600" or "1400..1600"
  const rangeMatch = lower.match(/(\d{3,4})\s*(?:-|\.\.|to)\s*(\d{3,4})/);
  if (rangeMatch) {
    const a = Number(rangeMatch[1]);
    const b = Number(rangeMatch[2]);
    ratingMin = Math.min(a, b);
    ratingMax = Math.max(a, b);
  } else {
    const singleMatch = lower.match(/\b(\d{3,4})\b/);
    if (singleMatch) {
      const r = Number(singleMatch[1]);
      if (r >= 800 && r <= 3500) {
        ratingMin = r;
        ratingMax = r;
      }
    }
  }

  // Match any known CF tag (longest first so "binary search" matches before "search")
  const sortedTags = [...ALL_CF_TAGS].sort((a, b) => b.length - a.length);
  const matchedTags: string[] = [];
  let remaining = lower;
  for (const tag of sortedTags) {
    if (remaining.includes(tag)) {
      matchedTags.push(tag);
      remaining = remaining.replace(tag, ' ');
    }
  }

  return { tags: matchedTags, ratingMin, ratingMax };
}

export function matchesDivision(
  contestName: string,
  division: PracticeFilter['division']
): boolean {
  if (division === 'all') return true;
  const n = contestName.toLowerCase();
  if (division === 'div1') return n.includes('div. 1') || n.includes('div.1');
  if (division === 'div2') return n.includes('div. 2') || n.includes('div.2');
  if (division === 'div3') return n.includes('div. 3') || n.includes('div.3');
  if (division === 'div4') return n.includes('div. 4') || n.includes('div.4');
  return true;
}

export function matchesLetter(index: string, letter: string): boolean {
  if (!letter) return true;
  const ch = index.charAt(0).toUpperCase();
  if (letter === 'F+') return ch >= 'F';
  return ch === letter;
}

export function queryPracticeProblems(
  catalog: CatalogProblem[],
  contestNames: Map<number, string>,
  solved: Map<string, SolvedEntry>,
  attempted: Set<string>,
  recentlySuggestedKeys: Set<string>,
  model: SkillModel,
  filter: PracticeFilter,
  params: MEloParams = DEFAULT_MELO_PARAMS
): PracticeResult[] {
  const results: PracticeResult[] = [];

  for (const p of catalog) {
    if (p.rating < filter.ratingMin || p.rating > filter.ratingMax) continue;
    if (filter.status === 'unsolved' && solved.has(p.key)) continue;
    if (filter.status === 'attempted' && (!attempted.has(p.key) || solved.has(p.key))) {
      continue;
    }
    if (filter.hideRecentlySuggested && recentlySuggestedKeys.has(p.key)) continue;
    if (filter.tags.length > 0 && !filter.tags.every((t) => p.tags.includes(t))) {
      continue;
    }

    const contestName = contestNames.get(p.contestId) ?? `Contest ${p.contestId}`;
    if (!matchesDivision(contestName, filter.division)) continue;
    if (!matchesLetter(p.index, filter.letter)) continue;

    const dEff = effectiveDifficulty(p.rating, p.popZ, params.gamma);
    const thetaEff = model.thetaFinal + meanTagOffset(p.tags, model.delta);
    const pEstimated = solveProbability(thetaEff, dEff);

    let weakestTagDelta = 0;
    if (p.tags.length > 0) {
      weakestTagDelta = Math.min(...p.tags.map((t) => model.delta[t] ?? 0));
    }

    // Best match score: productive ~68% fit + popularity + weak-tag bonus
    const fit = Math.exp(-Math.pow(pEstimated - 0.68, 2) / (2 * 0.14 * 0.14));
    const pop = clamp(p.popZ, -2, 2) / 4 + 0.5;
    const weakBonus = clamp(-weakestTagDelta / 200, 0, 1);
    const matchScore = 3 * fit + 0.8 * pop + 1.2 * weakBonus;

    results.push({
      problem: p,
      contestName,
      pEstimated,
      matchScore,
      weakestTagDelta,
    });
  }

  results.sort((a, b) => {
    switch (filter.sortBy) {
      case 'rating_asc':
        return a.problem.rating - b.problem.rating || b.problem.solvedCount - a.problem.solvedCount;
      case 'rating_desc':
        return b.problem.rating - a.problem.rating || b.problem.solvedCount - a.problem.solvedCount;
      case 'solve_chance_asc':
        return a.pEstimated - b.pEstimated;
      case 'solve_chance_desc':
        return b.pEstimated - a.pEstimated;
      case 'most_solved':
        return b.problem.solvedCount - a.problem.solvedCount;
      case 'newest_contest':
        return b.problem.contestId - a.problem.contestId;
      case 'oldest_contest':
        return a.problem.contestId - b.problem.contestId;
      case 'weakest_tag':
        return a.weakestTagDelta - b.weakestTagDelta || b.matchScore - a.matchScore;
      case 'best_match':
      default:
        return b.matchScore - a.matchScore;
    }
  });

  return results.slice(0, filter.count);
}

export function buildTagLadder(
  catalog: CatalogProblem[],
  contestNames: Map<number, string>,
  solved: Map<string, SolvedEntry>,
  model: SkillModel,
  tag: string,
  count = 9,
  params: MEloParams = DEFAULT_MELO_PARAMS
): PracticeResult[] {
  const candidates = catalog
    .filter((p) => !solved.has(p.key) && p.tags.includes(tag))
    .map((p) => {
      const dEff = effectiveDifficulty(p.rating, p.popZ, params.gamma);
      const thetaEff = model.thetaFinal + meanTagOffset(p.tags, model.delta);
      const pEstimated = solveProbability(thetaEff, dEff);
      return {
        problem: p,
        contestName: contestNames.get(p.contestId) ?? `Contest ${p.contestId}`,
        pEstimated,
        matchScore: p.popZ,
        weakestTagDelta: model.delta[tag] ?? 0,
      };
    });

  const usedKeys = new Set<string>();
  const usedContests = new Set<number>();
  const ladder: PracticeResult[] = [];

  for (let i = 0; i < count; i++) {
    // Climb from 0.85 down to 0.45
    const targetP = 0.85 - (0.4 * i) / Math.max(1, count - 1);
    let best: PracticeResult | null = null;
    let bestScore = -Infinity;

    for (const item of candidates) {
      if (usedKeys.has(item.problem.key)) continue;
      const dist = Math.abs(item.pEstimated - targetP);
      const contestPenalty = usedContests.has(item.problem.contestId) ? 0.5 : 0;
      const score = -dist * 5 + clamp(item.problem.popZ, -2, 2) * 0.1 - contestPenalty;
      if (score > bestScore) {
        bestScore = score;
        best = item;
      }
    }

    if (best) {
      usedKeys.add(best.problem.key);
      usedContests.add(best.problem.contestId);
      ladder.push(best);
    }
  }

  return ladder;
}
