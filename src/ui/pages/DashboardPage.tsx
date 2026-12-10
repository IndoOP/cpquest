import React, { useMemo, useState } from 'react';
import {
  buildAttemptedHistogram,
  buildDiv2Readiness,
  buildRatingHistogram,
  buildTagMastery,
} from '../../domain/analytics';
import { runBacktest, type BacktestReport } from '../../domain/backtest';
import { classTitleForLevel } from '../../domain/melo';
import type {
  CatalogProblem,
  ConsistencySignals,
  ProblemOutcome,
  SkillModel,
  SolvedEntry,
} from '../../domain/types';
import { PixelHistogram, PixelStreakCalendar } from '../charts/PixelCharts';
import {
  FlameSprite,
  PixelBadge,
  PixelButton,
  PixelCard,
  TrophySprite,
  XPBar,
} from '../pixel';

interface DashboardPageProps {
  handle: string;
  contestRating?: number;
  model: SkillModel;
  solved: Map<string, SolvedEntry>;
  attempted: Set<string>;
  outcomes: ProblemOutcome[];
  catalog: CatalogProblem[];
  contestNames: Map<number, string>;
  consistency: ConsistencySignals;
  timeZone: string;
  onPracticeRating: (rating: number) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  handle,
  contestRating,
  model,
  solved,
  attempted,
  outcomes,
  catalog,
  contestNames,
  consistency,
  timeZone,
  onPracticeRating,
}) => {
  const [backtestReport, setBacktestReport] = useState<BacktestReport | null>(
    null
  );
  const [bucketSize, setBucketSize] = useState<100 | 200>(200);
  const [histMode, setHistMode] = useState<'solved' | 'attempted'>('solved');

  const classInfo = classTitleForLevel(model.displayLevel);
  const histogram = useMemo(
    () =>
      histMode === 'solved'
        ? buildRatingHistogram(solved, bucketSize)
        : buildAttemptedHistogram(attempted, catalog, bucketSize),
    [histMode, solved, attempted, catalog, bucketSize]
  );
  const tagMastery = useMemo(
    () => buildTagMastery(model, solved),
    [model, solved]
  );
  const div2Readiness = useMemo(
    () => buildDiv2Readiness(catalog, contestNames, model),
    [catalog, contestNames, model]
  );

  const hardestSolved = useMemo(() => {
    let best: SolvedEntry | null = null;
    for (const entry of solved.values()) {
      if (!best || entry.rating > best.rating) best = entry;
    }
    return best;
  }, [solved]);

  const xpTotal = solved.size;
  const xpIntoRank = xpTotal % 50;

  const handleRunBacktest = () => {
    const popZByKey = new Map(catalog.map((c) => [c.key, c.popZ]));
    const nowSec = Math.floor(Date.now() / 60000) * 60;
    const report = runBacktest(outcomes, contestRating, nowSec, undefined, popZByKey);
    setBacktestReport(report);
  };

  return (
    <div className="space-y-5">
      {/* Top Hero Stats */}
      <div className="grid gap-4 md:grid-cols-3">
        <PixelCard title="HERO STATUS" accent="green">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-pixel-heading text-sm text-[#e8e6f0]">
                {handle}
              </span>
              <PixelBadge tone="amber">{classInfo.title}</PixelBadge>
            </div>
            <div className="grid grid-cols-2 gap-2 border-2 border-[#2e3354] bg-[#0d0f1a] p-2.5 text-xs">
              <div>
                <div className="text-[#a8aed0]">Skill level</div>
                <div className="font-pixel-heading text-base text-[#5dff8f]">
                  {model.displayLevel}
                </div>
              </div>
              <div>
                <div className="text-[#a8aed0]">CF Rating</div>
                <div className="font-pixel-heading text-base text-[#4cc9f0]">
                  {contestRating ?? 'Unrated'}
                </div>
              </div>
            </div>
            <XPBar
              value={xpIntoRank}
              max={50}
              label={`XP (${xpTotal} solved)`}
              color="amber"
            />
          </div>
        </PixelCard>

        <PixelCard title="CONSISTENCY" accent="amber">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FlameSprite size={24} active={consistency.currentStreak > 0} />
                <div>
                  <div className="font-pixel-heading text-base text-[#ffc857]">
                    {consistency.currentStreak}d
                  </div>
                  <div className="text-[11px] text-[#a8aed0]">Current Streak</div>
                </div>
              </div>
              <div className="text-right">
                <div className="font-pixel-heading text-sm text-[#e8e6f0]">
                  {consistency.longestStreak}d
                </div>
                <div className="text-[11px] text-[#a8aed0]">Longest</div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 border-2 border-[#2e3354] bg-[#0d0f1a] p-2 text-center text-xs">
              <div>
                <div className="text-[#e8e6f0]">{consistency.active7}/7</div>
                <div className="text-[10px] text-[#a8aed0]">7d</div>
              </div>
              <div>
                <div className="text-[#e8e6f0]">{consistency.active28}/28</div>
                <div className="text-[10px] text-[#a8aed0]">28d</div>
              </div>
              <div>
                <div className="text-[#e8e6f0]">
                  {consistency.hasHistory ? `${consistency.gapDays}d` : '—'}
                </div>
                <div className="text-[10px] text-[#a8aed0]">Gap</div>
              </div>
            </div>
          </div>
        </PixelCard>

        <PixelCard title="TROPHY CASE" accent="cyan">
          <div className="flex h-full flex-col justify-between space-y-3">
            <div className="flex items-start gap-3">
              <TrophySprite size={28} />
              <div>
                <div className="text-[11px] text-[#a8aed0]">Hardest Cleared</div>
                {hardestSolved ? (
                  <a
                    href={`https://codeforces.com/problemset/problem/${hardestSolved.contestId}/${hardestSolved.index}`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 block font-pixel-heading text-xs text-[#4cc9f0] hover:underline"
                  >
                    {hardestSolved.rating} — {hardestSolved.contestId}
                    {hardestSolved.index} {hardestSolved.name} ↗
                  </a>
                ) : (
                  <div className="text-xs text-[#a8aed0]">None yet</div>
                )}
              </div>
            </div>
            <div className="text-xs text-[#a8aed0]">
              Outcomes modeled: <span className="text-[#e8e6f0]">{model.nG}</span>
            </div>
          </div>
        </PixelCard>
      </div>

      {/* Div. 2 Contest Readiness */}
      {div2Readiness.length > 0 && (
        <PixelCard title="DIV. 2 CONTEST READINESS" accent="cyan">
          <p className="mb-3 text-xs text-[#a8aed0]">
            Estimated solve chance for each Div. 2 slot based on recent contests
            and your per-tag skill level.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {div2Readiness.map((slot) => {
              const tone =
                slot.verdict === 'Likely'
                  ? 'green'
                  : slot.verdict === 'Toss-up'
                    ? 'amber'
                    : 'red';
              return (
                <div
                  key={slot.letter}
                  className="border-2 border-[#2e3354] bg-[#0d0f1a] p-2.5 text-center"
                >
                  <div className="font-pixel-heading text-xs text-[#e8e6f0]">
                    Div2 {slot.letter}
                  </div>
                  <div className="mt-1 text-[11px] text-[#a8aed0]">
                    ~{slot.avgRating}
                  </div>
                  <div className="my-1 font-pixel-heading text-sm text-[#4cc9f0]">
                    {Math.round(slot.pEstimated * 100)}%
                  </div>
                  <PixelBadge tone={tone}>{slot.verdict}</PixelBadge>
                </div>
              );
            })}
          </div>
        </PixelCard>
      )}

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        <PixelCard
          title="PROBLEM RATING HISTOGRAM"
          rightSlot={
            <div className="flex items-center gap-1.5">
              <PixelButton
                size="sm"
                variant={histMode === 'solved' ? 'primary' : 'ghost'}
                onClick={() =>
                  setHistMode((m) => (m === 'solved' ? 'attempted' : 'solved'))
                }
              >
                {histMode === 'solved' ? 'Solved' : 'Attempted'}
              </PixelButton>
              <PixelButton
                size="sm"
                variant="cyan"
                onClick={() => setBucketSize((b) => (b === 200 ? 100 : 200))}
              >
                {bucketSize}pt
              </PixelButton>
            </div>
          }
        >
          <PixelHistogram
            buckets={histogram}
            skillLevel={model.displayLevel}
            onSelectRating={onPracticeRating}
          />
          <p className="mt-2 text-[11px] text-[#a8aed0]">
            Click any bar to open Practice filtered to that rating.
          </p>
        </PixelCard>

        <PixelCard title="STREAK CALENDAR">
          <PixelStreakCalendar
            activeDays={consistency.activeDays}
            timeZone={timeZone}
          />
        </PixelCard>
      </div>

      {/* Tag Mastery */}
      <PixelCard title="TAG MASTERY (PER-TAG SKILL)">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {tagMastery.map((row) => {
            const tone =
              row.status === 'weak'
                ? 'red'
                : row.status === 'strong'
                  ? 'green'
                  : row.status === 'untouched'
                    ? 'neutral'
                    : 'cyan';
            const symbol =
              row.status === 'weak'
                ? '▼'
                : row.status === 'strong'
                  ? '▲'
                  : row.status === 'untouched'
                    ? '○'
                    : '●';
            const label =
              row.status === 'untouched' ? 'NEW' : row.status.toUpperCase();

            return (
              <div
                key={row.tag}
                className="flex items-center justify-between border-2 border-[#2e3354] bg-[#0d0f1a] px-3 py-2 text-xs"
              >
                <div className="min-w-0 pr-2">
                  <div className="truncate font-bold text-[#e8e6f0]">
                    {row.tag}
                  </div>
                  <div className="text-[11px] text-[#a8aed0]">
                    {row.solvedCount} solved • Lvl {row.tagLevel} (±{row.sigma})
                  </div>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <PixelBadge tone={tone}>
                    {symbol} {label}
                  </PixelBadge>
                  <span className="text-[10px] text-[#a8aed0]">
                    {row.delta >= 0 ? `+${Math.round(row.delta)}` : Math.round(row.delta)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </PixelCard>

      {/* Offline/In-App Backtest Verification */}
      <PixelCard
        title="MODEL BACKTEST (LAST 30 DAYS)"
        rightSlot={
          <PixelButton size="sm" variant="cyan" onClick={handleRunBacktest}>
            Run Backtest
          </PixelButton>
        }
      >
        {!backtestReport ? (
          <p className="text-xs text-[#a8aed0]">
            Compare Baseline A (contest rating), Baseline B (global Elo), and
            Full M-Elo on your own history. Also available via CLI:{' '}
            <code className="bg-[#0d0f1a] px-1 text-[#4cc9f0]">
              npm run backtest -- {handle}
            </code>
          </p>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="text-[#a8aed0]">
              Evaluated on {backtestReport.totalTestOutcomes} held-out outcomes.
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {[
                backtestReport.baselineA,
                backtestReport.baselineB,
                backtestReport.fullMElo,
                backtestReport.fullMEloNoPop,
              ].map((m) => (
                <div
                  key={m.name}
                  className="border-2 border-[#2e3354] bg-[#0d0f1a] p-2.5"
                >
                  <div className="font-bold text-[#e8e6f0]">{m.name}</div>
                  <div className="mt-1 text-[#5dff8f]">
                    Log-loss: {m.logLoss.toFixed(4)}
                  </div>
                  <div className="text-[#a8aed0]">
                    Brier: {m.brier.toFixed(4)} (n={m.count})
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              <PixelBadge
                tone={backtestReport.recommendTags ? 'green' : 'amber'}
              >
                {backtestReport.recommendTags
                  ? 'Full M-Elo beats Baseline B ✓'
                  : 'Baseline B competitive'}
              </PixelBadge>
              <PixelBadge
                tone={backtestReport.recommendPopShift ? 'green' : 'neutral'}
              >
                {backtestReport.recommendPopShift
                  ? 'popZ shift (γ=25) improves log-loss ✓'
                  : 'popZ for ranking only'}
              </PixelBadge>
            </div>
          </div>
        )}
      </PixelCard>
    </div>
  );
};
