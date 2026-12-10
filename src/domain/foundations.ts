import { meanTagOffset, solveProbability, effectiveDifficulty } from './melo';
import {
  DEFAULT_MELO_PARAMS,
  type CatalogProblem,
  type DailyPlan,
  type QuestSlot,
  type SkillModel,
  type SolvedEntry,
  type UserSettings,
} from './types';

export interface FoundationStageInfo {
  id: string;
  tag: string;
  title: string;
  explanation: string;
  tutorialUrl: string;
}

export const FOUNDATION_STAGES: FoundationStageInfo[] = [
  {
    id: 'implementation',
    tag: 'implementation',
    title: 'Stage 1: Implementation',
    explanation: 'Turn clear problem statements into clean loops, conditions, and I/O.',
    tutorialUrl: 'https://usaco.guide/bronze/simulation',
  },
  {
    id: 'math',
    tag: 'math',
    title: 'Stage 2: Basic Math',
    explanation: 'Parity, divisibility, remainders, and simple closed-form formulas.',
    tutorialUrl: 'https://cp-algorithms.com/algebra/divisibility.html',
  },
  {
    id: 'brute force',
    tag: 'brute force',
    title: 'Stage 3: Brute Force',
    explanation: 'Check all small possibilities systematically when constraints are tiny.',
    tutorialUrl: 'https://usaco.guide/bronze/intro-complete',
  },
  {
    id: 'strings',
    tag: 'strings',
    title: 'Stage 4: Strings',
    explanation: 'Character manipulation, frequency counts, palindromes, and parsing.',
    tutorialUrl: 'https://cp-algorithms.com/string/string-hashing.html',
  },
  {
    id: 'sortings',
    tag: 'sortings',
    title: 'Stage 5: Sortings',
    explanation: 'Order elements first so patterns, pairs, and duplicates become obvious.',
    tutorialUrl: 'https://usaco.guide/bronze/intro-sorting',
  },
  {
    id: 'greedy',
    tag: 'greedy',
    title: 'Stage 6: Greedy',
    explanation: 'Make the locally best choice at each step when it leads to the global optimum.',
    tutorialUrl: 'https://usaco.guide/bronze/intro-greedy',
  },
];

export interface FoundationStageProgress {
  stage: FoundationStageInfo;
  problems: CatalogProblem[];
  solvedCount: number;
  unlocked: boolean;
  completed: boolean;
}

export function isBeginnerMode(
  solved: Map<string, SolvedEntry>,
  model: SkillModel
): boolean {
  return solved.size < 40 && model.displayLevel < 1100;
}

export function buildFoundationsLadder(
  catalog: CatalogProblem[],
  solved: Map<string, SolvedEntry>,
  problemsPerStage = 7
): FoundationStageProgress[] {
  const usedKeys = new Set<string>();
  const result: FoundationStageProgress[] = [];
  let prevUnlocked = true;

  for (const stage of FOUNDATION_STAGES) {
    // Filter 800-900 problems with this tag, ranked by absolute solvedCount descending
    const candidates = catalog
      .filter(
        (p) =>
          p.rating >= 800 &&
          p.rating <= 900 &&
          p.tags.includes(stage.tag) &&
          !usedKeys.has(p.key)
      )
      .sort((a, b) => b.solvedCount - a.solvedCount || a.contestId - b.contestId);

    const stageProblems = candidates.slice(0, problemsPerStage);
    for (const p of stageProblems) usedKeys.add(p.key);

    const solvedCount = stageProblems.filter((p) => solved.has(p.key)).length;
    const threshold = Math.ceil(stageProblems.length * 0.7);
    const completed = stageProblems.length > 0 && solvedCount >= threshold;

    result.push({
      stage,
      problems: stageProblems,
      solvedCount,
      unlocked: prevUnlocked,
      completed,
    });

    prevUnlocked = completed;
  }

  return result;
}

export function generateBeginnerPlan(input: {
  dateStr: string;
  seed: number;
  catalog: CatalogProblem[];
  solved: Map<string, SolvedEntry>;
  recentlySuggestedKeys: Set<string>;
  model: SkillModel;
  settings: UserSettings;
}): DailyPlan {
  const { dateStr, seed, catalog, solved, recentlySuggestedKeys, model, settings } =
    input;

  const ladder = buildFoundationsLadder(catalog, solved);
  const blacklist = new Set(settings.tagBlacklist);
  const count = settings.dailyCountOverride ?? 2; // 2-3 quests a day in beginner mode

  // Collect unsolved problems from unlocked stages in order
  const picks: { problem: CatalogProblem; stage: FoundationStageInfo }[] = [];
  const chosenKeys = new Set<string>();

  for (const st of ladder) {
    if (!st.unlocked) break;
    if (blacklist.has(st.stage.tag)) continue;
    for (const p of st.problems) {
      if (picks.length >= count) break;
      if (solved.has(p.key) || recentlySuggestedKeys.has(p.key) || chosenKeys.has(p.key)) {
        continue;
      }
      if (p.tags.some((t) => blacklist.has(t))) continue;
      picks.push({ problem: p, stage: st.stage });
      chosenKeys.add(p.key);
    }
    if (picks.length >= count) break;
  }

  // Fallback if all unlocked ladder problems were recently suggested
  if (picks.length < count) {
    for (const st of ladder) {
      if (!st.unlocked) break;
      for (const p of st.problems) {
        if (picks.length >= count) break;
        if (solved.has(p.key) || chosenKeys.has(p.key)) continue;
        if (p.tags.some((t) => blacklist.has(t))) continue;
        picks.push({ problem: p, stage: st.stage });
        chosenKeys.add(p.key);
      }
    }
  }

  const slots: QuestSlot[] = picks.map(({ problem, stage }, idx) => {
    const dEff = effectiveDifficulty(problem.rating, problem.popZ, DEFAULT_MELO_PARAMS.gamma);
    const thetaEff = model.thetaFinal + meanTagOffset(problem.tags, model.delta);
    const pEstimated = solveProbability(thetaEff, dEff);
    return {
      slotType: idx < count - 1 || count === 1 ? 'core' : 'stretch',
      problem,
      pTarget: 0.75,
      pEstimated,
      reason: `${stage.title} (${problem.solvedCount.toLocaleString()} solves) — ${stage.explanation}`,
    };
  });

  return {
    dateStr,
    seed,
    pCoreBase: 0.75,
    pCoreEffective: 0.75,
    comebackActive: false,
    patchyActive: false,
    slots,
    generatedAt: Date.now(),
    rerollsUsed: 0,
  };
}
