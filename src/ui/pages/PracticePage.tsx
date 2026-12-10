import React, { useEffect, useMemo, useState } from 'react';
import { ALL_CF_TAGS } from '../../domain/melo';
import {
  buildTagLadder,
  parsePracticeQuery,
  queryPracticeProblems,
  type PracticeFilter,
  type PracticeResult,
  type PracticeSortOption,
} from '../../domain/practice';
import type {
  CatalogProblem,
  QuestSlot,
  SkillModel,
  SolvedEntry,
} from '../../domain/types';
import { PixelBadge, PixelButton, PixelCard } from '../pixel';

interface PracticePageProps {
  catalog: CatalogProblem[];
  contestNames: Map<number, string>;
  solved: Map<string, SolvedEntry>;
  attempted: Set<string>;
  recentlySuggestedKeys: Set<string>;
  model: SkillModel;
  initialRating?: number | null;
  onAddToDailyQuests: (slot: QuestSlot) => void;
  dailyQuestKeys: Set<string>;
}

const SORT_LABELS: { value: PracticeSortOption; label: string }[] = [
  { value: 'best_match', label: 'Best match' },
  { value: 'rating_asc', label: 'Rating (low → high)' },
  { value: 'rating_desc', label: 'Rating (high → low)' },
  { value: 'solve_chance_desc', label: 'Solve chance (high → low)' },
  { value: 'solve_chance_asc', label: 'Solve chance (low → high)' },
  { value: 'most_solved', label: 'Most solved' },
  { value: 'newest_contest', label: 'Newest contest' },
  { value: 'oldest_contest', label: 'Oldest contest' },
  { value: 'weakest_tag', label: 'Weakest tag first' },
];

export const PracticePage: React.FC<PracticePageProps> = ({
  catalog,
  contestNames,
  solved,
  attempted,
  recentlySuggestedKeys,
  model,
  initialRating,
  onAddToDailyQuests,
  dailyQuestKeys,
}) => {
  const [freeText, setFreeText] = useState('');
  const [ladderMode, setLadderMode] = useState(false);
  const [ladderTag, setLadderTag] = useState<string>('dp');
  const [filter, setFilter] = useState<PracticeFilter>({
    tags: [],
    ratingMin: initialRating ?? 800,
    ratingMax: initialRating ? initialRating + 100 : 2400,
    status: 'unsolved',
    hideRecentlySuggested: true,
    division: 'all',
    letter: '',
    sortBy: 'best_match',
    count: 20,
  });

  useEffect(() => {
    if (initialRating !== undefined && initialRating !== null) {
      setLadderMode(false);
      setFilter((prev) => ({
        ...prev,
        ratingMin: initialRating,
        ratingMax: initialRating + 199,
      }));
    }
  }, [initialRating]);

  const handleApplyFreeText = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parsePracticeQuery(freeText);
    setFilter((prev) => ({
      ...prev,
      tags: parsed.tags.length > 0 ? parsed.tags : prev.tags,
      ratingMin: parsed.ratingMin ?? prev.ratingMin,
      ratingMax: parsed.ratingMax ?? prev.ratingMax,
    }));
  };

  const toggleTag = (tag: string) => {
    setFilter((prev) => ({
      ...prev,
      tags: prev.tags.includes(tag)
        ? prev.tags.filter((t) => t !== tag)
        : [...prev.tags, tag],
    }));
  };

  const results: PracticeResult[] = useMemo(() => {
    if (ladderMode) {
      return buildTagLadder(catalog, contestNames, solved, model, ladderTag, 9);
    }
    return queryPracticeProblems(
      catalog,
      contestNames,
      solved,
      attempted,
      recentlySuggestedKeys,
      model,
      filter
    );
  }, [
    ladderMode,
    ladderTag,
    catalog,
    contestNames,
    solved,
    attempted,
    recentlySuggestedKeys,
    model,
    filter,
  ]);

  const handleAdd = (item: PracticeResult) => {
    onAddToDailyQuests({
      slotType: item.pEstimated >= 0.55 ? 'core' : 'stretch',
      problem: item.problem,
      pTarget: item.pEstimated,
      pEstimated: item.pEstimated,
      reason: `Added from Practice (${item.problem.tags.slice(0, 2).join(', ') || 'mixed'}); solve chance ≈ ${Math.round(item.pEstimated * 100)}%.`,
    });
  };

  return (
    <div className="space-y-5">
      <PixelCard
        title="PRACTICE & TOPIC EXPLORER"
        accent="cyan"
        rightSlot={
          <PixelButton
            size="sm"
            variant={ladderMode ? 'amber' : 'ghost'}
            onClick={() => setLadderMode((m) => !m)}
          >
            {ladderMode ? 'Ladder Mode: ON' : 'Switch to Ladder Mode'}
          </PixelButton>
        }
      >
        {ladderMode ? (
          <div className="space-y-3">
            <p className="text-xs text-[#a8aed0]">
              Ladder mode picks 9 unsolved problems in one topic, climbing from
              ~85% down to ~45% solve chance.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="ladder-tag" className="text-xs text-[#e8e6f0]">
                Topic:
              </label>
              <select
                id="ladder-tag"
                value={ladderTag}
                onChange={(e) => setLadderTag(e.target.value)}
                className="border-2 border-[#2e3354] bg-[#0d0f1a] px-3 py-1.5 text-xs text-[#e8e6f0]"
              >
                {ALL_CF_TAGS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Free-text Ask Bar */}
            <form onSubmit={handleApplyFreeText} className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={freeText}
                onChange={(e) => setFreeText(e.target.value)}
                placeholder='Ask e.g. "dp 1400-1600" or "graphs binary search 1500"'
                aria-label="Free-text problem query"
                className="flex-1 border-2 border-[#2e3354] bg-[#0d0f1a] px-3 py-2 text-xs text-[#e8e6f0]"
              />
              <PixelButton type="submit" size="sm" variant="primary">
                Parse Query
              </PixelButton>
            </form>

            {/* Tag Chips */}
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-[#a8aed0]">
                <span>Tags (multi-select):</span>
                {filter.tags.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setFilter((f) => ({ ...f, tags: [] }))}
                    className="text-[#4cc9f0] hover:underline"
                  >
                    Clear tags ({filter.tags.length})
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {ALL_CF_TAGS.map((tag) => {
                  const selected = filter.tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleTag(tag)}
                      className="cursor-pointer"
                    >
                      <PixelBadge tone={selected ? 'cyan' : 'neutral'}>
                        {selected ? `✓ ${tag}` : tag}
                      </PixelBadge>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Numeric & Dropdown Filters */}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] text-[#a8aed0]">
                  Rating Range
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    step={100}
                    min={800}
                    max={3500}
                    value={filter.ratingMin}
                    onChange={(e) =>
                      setFilter((f) => ({ ...f, ratingMin: Number(e.target.value) || 800 }))
                    }
                    aria-label="Minimum rating"
                    className="w-full border-2 border-[#2e3354] bg-[#0d0f1a] px-2 py-1.5 text-xs text-[#e8e6f0]"
                  />
                  <span className="text-xs text-[#a8aed0]">–</span>
                  <input
                    type="number"
                    step={100}
                    min={800}
                    max={3500}
                    value={filter.ratingMax}
                    onChange={(e) =>
                      setFilter((f) => ({ ...f, ratingMax: Number(e.target.value) || 3500 }))
                    }
                    aria-label="Maximum rating"
                    className="w-full border-2 border-[#2e3354] bg-[#0d0f1a] px-2 py-1.5 text-xs text-[#e8e6f0]"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#a8aed0]">
                  Sort By
                </label>
                <select
                  value={filter.sortBy}
                  onChange={(e) =>
                    setFilter((f) => ({
                      ...f,
                      sortBy: e.target.value as PracticeSortOption,
                    }))
                  }
                  className="w-full border-2 border-[#2e3354] bg-[#0d0f1a] px-2 py-1.5 text-xs text-[#e8e6f0]"
                >
                  {SORT_LABELS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#a8aed0]">
                  Status & Division
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={filter.status}
                    onChange={(e) =>
                      setFilter((f) => ({
                        ...f,
                        status: e.target.value as PracticeFilter['status'],
                      }))
                    }
                    aria-label="Problem status"
                    className="w-1/2 border-2 border-[#2e3354] bg-[#0d0f1a] px-2 py-1.5 text-xs text-[#e8e6f0]"
                  >
                    <option value="unsolved">Unsolved</option>
                    <option value="attempted">Attempted</option>
                    <option value="all">All</option>
                  </select>
                  <select
                    value={filter.division}
                    onChange={(e) =>
                      setFilter((f) => ({
                        ...f,
                        division: e.target.value as PracticeFilter['division'],
                      }))
                    }
                    aria-label="Division"
                    className="w-1/2 border-2 border-[#2e3354] bg-[#0d0f1a] px-2 py-1.5 text-xs text-[#e8e6f0]"
                  >
                    <option value="all">All Divs</option>
                    <option value="div4">Div. 4</option>
                    <option value="div3">Div. 3</option>
                    <option value="div2">Div. 2</option>
                    <option value="div1">Div. 1</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] text-[#a8aed0]">
                  Letter & Count
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={filter.letter}
                    onChange={(e) => setFilter((f) => ({ ...f, letter: e.target.value }))}
                    aria-label="Problem letter"
                    className="w-1/2 border-2 border-[#2e3354] bg-[#0d0f1a] px-2 py-1.5 text-xs text-[#e8e6f0]"
                  >
                    <option value="">Any Letter</option>
                    <option value="A">A</option>
                    <option value="B">B</option>
                    <option value="C">C</option>
                    <option value="D">D</option>
                    <option value="E">E</option>
                    <option value="F+">F+</option>
                  </select>
                  <select
                    value={filter.count}
                    onChange={(e) =>
                      setFilter((f) => ({ ...f, count: Number(e.target.value) }))
                    }
                    aria-label="Result count"
                    className="w-1/2 border-2 border-[#2e3354] bg-[#0d0f1a] px-2 py-1.5 text-xs text-[#e8e6f0]"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={40}>40</option>
                  </select>
                </div>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[#a8aed0]">
              <input
                type="checkbox"
                checked={filter.hideRecentlySuggested}
                onChange={(e) =>
                  setFilter((f) => ({
                    ...f,
                    hideRecentlySuggested: e.target.checked,
                  }))
                }
              />
              Hide problems suggested in the last 14 days
            </label>
          </div>
        )}
      </PixelCard>

      <PixelCard
        title={
          ladderMode
            ? `LADDER: ${ladderTag.toUpperCase()} (${results.length} STEPS)`
            : `MATCHING PROBLEMS (${results.length})`
        }
      >
        {results.length === 0 ? (
          <p className="py-6 text-center text-xs text-[#a8aed0]">
            No problems matched your filters. Try widening the rating range or
            clearing tags.
          </p>
        ) : (
          <div className="space-y-2">
            {results.map((item, idx) => {
              const p = item.problem;
              const url = `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`;
              const alreadyAdded = dailyQuestKeys.has(p.key);
              const isSolved = solved.has(p.key);
              return (
                <div
                  key={p.key}
                  className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#2e3354] bg-[#0d0f1a] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {ladderMode && (
                        <PixelBadge tone="amber">Step {idx + 1}</PixelBadge>
                      )}
                      <PixelBadge tone="cyan">Rating {p.rating}</PixelBadge>
                      <PixelBadge tone="neutral">
                        Est. {Math.round(item.pEstimated * 100)}%
                      </PixelBadge>
                      <span className="text-[11px] text-[#a8aed0]">
                        {p.solvedCount.toLocaleString()} solves
                      </span>
                      {isSolved && <PixelBadge tone="green">AC ✓</PixelBadge>}
                    </div>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1.5 block font-pixel-heading text-xs text-[#e8e6f0] hover:text-[#4cc9f0] hover:underline"
                    >
                      {p.contestId}
                      {p.index}. {p.name} ↗
                    </a>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {p.tags.map((t) => (
                        <span
                          key={t}
                          className="border border-[#2e3354] bg-[#171a2b] px-1.5 py-0.5 text-[10px] text-[#a8aed0]"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>

                  <PixelButton
                    size="sm"
                    variant={alreadyAdded ? 'ghost' : 'primary'}
                    disabled={alreadyAdded || isSolved}
                    onClick={() => handleAdd(item)}
                  >
                    {alreadyAdded ? 'In Today’s Quests' : '+ Add to Quests'}
                  </PixelButton>
                </div>
              );
            })}
          </div>
        )}
      </PixelCard>
    </div>
  );
};
