import React, { useMemo } from 'react';
import { buildWeeklyRecap } from '../../domain/analytics';
import type {
  ConsistencySignals,
  SkillModel,
  SolvedEntry,
} from '../../domain/types';
import { FlameSprite, PixelBadge, PixelCard, TrophySprite } from '../pixel';

interface RecapPageProps {
  solved: Map<string, SolvedEntry>;
  model: SkillModel;
  consistency: ConsistencySignals;
  timeZone: string;
}

export const RecapPage: React.FC<RecapPageProps> = ({
  solved,
  model,
  consistency,
  timeZone,
}) => {
  const recap = useMemo(() => {
    const nowSec = Math.floor(Date.now() / 1000);
    return buildWeeklyRecap(solved, model, nowSec, timeZone);
  }, [solved, model, timeZone]);

  return (
    <div className="space-y-4">
      <PixelCard title="WEEKLY ADVENTURE RECAP (LAST 7 DAYS)" accent="amber">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <div className="text-[11px] text-[#9398b8]">Problems Solved</div>
            <div className="mt-1 font-pixel-heading text-xl text-[#5dff8f]">
              {recap.problemsSolved}
            </div>
          </div>

          <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <div className="text-[11px] text-[#9398b8]">Active Days</div>
            <div className="mt-1 font-pixel-heading text-xl text-[#4cc9f0]">
              {recap.activeDaysThisWeek} / 7
            </div>
          </div>

          <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <div className="text-[11px] text-[#9398b8]">Current Streak</div>
            <div className="mt-1 flex items-center gap-2 font-pixel-heading text-xl text-[#ffc857]">
              <FlameSprite size={20} active={consistency.currentStreak > 0} />
              {consistency.currentStreak}d
            </div>
          </div>

          <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <div className="text-[11px] text-[#a8aed0]">Skill level</div>
            <div className="mt-1 font-pixel-heading text-xl text-[#e8e6f0]">
              {recap.levelEstimate}
            </div>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-3">
          <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <div className="mb-1 flex items-center gap-2 text-xs text-[#9398b8]">
              <TrophySprite size={16} /> Hardest This Week
            </div>
            {recap.hardestSolved ? (
              <a
                href={`https://codeforces.com/problemset/problem/${recap.hardestSolved.contestId}/${recap.hardestSolved.index}`}
                target="_blank"
                rel="noreferrer"
                className="font-pixel-heading text-xs text-[#4cc9f0] hover:underline"
              >
                {recap.hardestSolved.rating} — {recap.hardestSolved.name} ↗
              </a>
            ) : (
              <span className="text-xs text-[#9398b8]">No solves this week</span>
            )}
          </div>

          <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <div className="mb-1 text-xs text-[#9398b8]">Strongest Tag This Week</div>
            {recap.strongestTag ? (
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#5dff8f]">
                  {recap.strongestTag.tag}
                </span>
                <PixelBadge tone="green">
                  {recap.strongestTag.count} solved
                </PixelBadge>
              </div>
            ) : (
              <span className="text-xs text-[#9398b8]">—</span>
            )}
          </div>

          <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <div className="mb-1 text-xs text-[#9398b8]">Weakest Tag This Week</div>
            {recap.weakestTag ? (
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#ff5d73]">
                  {recap.weakestTag.tag}
                </span>
                <PixelBadge tone="red">
                  {Math.round(recap.weakestTag.delta)} δ
                </PixelBadge>
              </div>
            ) : (
              <span className="text-xs text-[#9398b8]">—</span>
            )}
          </div>
        </div>
      </PixelCard>
    </div>
  );
};
