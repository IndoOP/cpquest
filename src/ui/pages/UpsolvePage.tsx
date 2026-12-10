import React, { useMemo, useState } from 'react';
import type { RevisitItem } from '../../domain/analytics';
import { matchesDivision, matchesLetter } from '../../domain/practice';
import type { UpsolveItem } from '../../domain/recommender';
import type { QuestSlot } from '../../domain/types';
import { PixelBadge, PixelButton, PixelCard } from '../pixel';

interface UpsolvePageProps {
  items: UpsolveItem[];
  revisitItems: RevisitItem[];
  onAddToDailyQuests: (slot: QuestSlot) => void;
  dailyQuestKeys: Set<string>;
}

type UpsolveSort =
  | 'newest_contest'
  | 'rating_asc'
  | 'rating_desc'
  | 'solve_chance_desc'
  | 'solve_chance_asc'
  | 'most_solved';

export const UpsolvePage: React.FC<UpsolvePageProps> = ({
  items,
  revisitItems,
  onAddToDailyQuests,
  dailyQuestKeys,
}) => {
  const [limit, setLimit] = useState(30);
  const [sortBy, setSortBy] = useState<UpsolveSort>('newest_contest');
  const [division, setDivision] = useState<'all' | 'div1' | 'div2' | 'div3' | 'div4'>('all');
  const [letter, setLetter] = useState('');
  const [ratingMin, setRatingMin] = useState(800);
  const [ratingMax, setRatingMax] = useState(3500);

  const filtered = useMemo(() => {
    const out = items.filter((item) => {
      if (item.problem.rating < ratingMin || item.problem.rating > ratingMax) {
        return false;
      }
      if (!matchesDivision(item.contestName, division)) return false;
      if (!matchesLetter(item.problem.index, letter)) return false;
      return true;
    });

    out.sort((a, b) => {
      switch (sortBy) {
        case 'rating_asc':
          return a.problem.rating - b.problem.rating;
        case 'rating_desc':
          return b.problem.rating - a.problem.rating;
        case 'solve_chance_desc':
          return b.pEstimated - a.pEstimated;
        case 'solve_chance_asc':
          return a.pEstimated - b.pEstimated;
        case 'most_solved':
          return b.problem.solvedCount - a.problem.solvedCount;
        case 'newest_contest':
        default:
          return (
            b.contestTimeSeconds - a.contestTimeSeconds ||
            a.problem.index.localeCompare(b.problem.index)
          );
      }
    });

    return out;
  }, [items, sortBy, division, letter, ratingMin, ratingMax]);

  const visible = filtered.slice(0, limit);

  return (
    <div className="space-y-5">
      <PixelCard
        title={`UPSOLVE QUEUE (${filtered.length} / ${items.length} UNSOLVED)`}
        accent="cyan"
      >
        <div className="mb-4 grid gap-2 border-2 border-[#2e3354] bg-[#0d0f1a] p-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-[11px] text-[#a8aed0]">
              Sort By
            </label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as UpsolveSort)}
              className="w-full border-2 border-[#2e3354] bg-[#171a2b] px-2 py-1 text-xs text-[#e8e6f0]"
            >
              <option value="newest_contest">Newest contest</option>
              <option value="rating_asc">Rating (low → high)</option>
              <option value="rating_desc">Rating (high → low)</option>
              <option value="solve_chance_desc">Solve chance (high → low)</option>
              <option value="solve_chance_asc">Solve chance (low → high)</option>
              <option value="most_solved">Most solved</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#a8aed0]">
              Division
            </label>
            <select
              value={division}
              onChange={(e) => setDivision(e.target.value as typeof division)}
              className="w-full border-2 border-[#2e3354] bg-[#171a2b] px-2 py-1 text-xs text-[#e8e6f0]"
            >
              <option value="all">All Divisions</option>
              <option value="div4">Div. 4</option>
              <option value="div3">Div. 3</option>
              <option value="div2">Div. 2</option>
              <option value="div1">Div. 1</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#a8aed0]">
              Letter
            </label>
            <select
              value={letter}
              onChange={(e) => setLetter(e.target.value)}
              className="w-full border-2 border-[#2e3354] bg-[#171a2b] px-2 py-1 text-xs text-[#e8e6f0]"
            >
              <option value="">Any Letter</option>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
              <option value="D">D</option>
              <option value="E">E</option>
              <option value="F+">F+</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-[11px] text-[#a8aed0]">
              Rating Range
            </label>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step={100}
                value={ratingMin}
                onChange={(e) => setRatingMin(Number(e.target.value) || 800)}
                aria-label="Min rating"
                className="w-full border-2 border-[#2e3354] bg-[#171a2b] px-2 py-1 text-xs text-[#e8e6f0]"
              />
              <span className="text-xs text-[#a8aed0]">–</span>
              <input
                type="number"
                step={100}
                value={ratingMax}
                onChange={(e) => setRatingMax(Number(e.target.value) || 3500)}
                aria-label="Max rating"
                className="w-full border-2 border-[#2e3354] bg-[#171a2b] px-2 py-1 text-xs text-[#e8e6f0]"
              />
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#a8aed0]">
            No unsolved contest problems match the current filters.
          </p>
        ) : (
          <div className="space-y-2">
            {visible.map((item) => {
              const url = `https://codeforces.com/contest/${item.contestId}/problem/${item.problem.index}`;
              const added = dailyQuestKeys.has(item.problem.key);
              return (
                <div
                  key={item.problem.key}
                  className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#2e3354] bg-[#0d0f1a] p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] text-[#a8aed0]">
                      {item.contestName}
                    </div>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-0.5 block font-pixel-heading text-xs text-[#e8e6f0] hover:text-[#4cc9f0] hover:underline"
                    >
                      {item.problem.contestId}
                      {item.problem.index}. {item.problem.name} ↗
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <PixelBadge tone="amber">
                      Rating {item.problem.rating}
                    </PixelBadge>
                    <PixelBadge tone="cyan">
                      Est. {Math.round(item.pEstimated * 100)}%
                    </PixelBadge>
                    <PixelButton
                      size="sm"
                      variant={added ? 'ghost' : 'primary'}
                      disabled={added}
                      onClick={() =>
                        onAddToDailyQuests({
                          slotType: item.pEstimated >= 0.55 ? 'core' : 'stretch',
                          problem: item.problem,
                          pTarget: item.pEstimated,
                          pEstimated: item.pEstimated,
                          reason: `Upsolve from ${item.contestName}; solve chance ≈ ${Math.round(item.pEstimated * 100)}%.`,
                        })
                      }
                    >
                      {added ? 'In Quests' : '+ Quests'}
                    </PixelButton>
                  </div>
                </div>
              );
            })}
            {filtered.length > limit && (
              <div className="pt-3 text-center">
                <button
                  type="button"
                  onClick={() => setLimit((l) => l + 30)}
                  className="pixel-btn text-[10px]"
                >
                  Load More ({filtered.length - limit} remaining)
                </button>
              </div>
            )}
          </div>
        )}
      </PixelCard>

      <PixelCard
        title={`REVISIT QUEUE (${revisitItems.length} SHAKY SOLVES)`}
        accent="amber"
      >
        {revisitItems.length === 0 ? (
          <p className="py-4 text-xs text-[#a8aed0]">
            No shaky solves (2+ wrong attempts, 14+ days ago) ready for review
            yet.
          </p>
        ) : (
          <div className="space-y-2">
            <p className="mb-2 text-xs text-[#a8aed0]">
              Problems you solved after multiple wrong attempts at least 14 days
              ago — worth a quick clean re-solve to lock in the pattern.
            </p>
            {revisitItems.slice(0, 15).map((item) => {
              const url = `https://codeforces.com/problemset/problem/${item.contestId}/${item.index}`;
              return (
                <div
                  key={item.key}
                  className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#2e3354] bg-[#0d0f1a] p-2.5"
                >
                  <div>
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-pixel-heading text-xs text-[#e8e6f0] hover:text-[#4cc9f0] hover:underline"
                    >
                      {item.contestId}
                      {item.index}. {item.name} ↗
                    </a>
                    <div className="mt-0.5 text-[11px] text-[#a8aed0]">
                      Solved {item.daysAgo}d ago after {item.wrongBeforeAC} wrong
                      attempts
                    </div>
                  </div>
                  <PixelBadge tone="amber">Rating {item.rating}</PixelBadge>
                </div>
              );
            })}
          </div>
        )}
      </PixelCard>
    </div>
  );
};
