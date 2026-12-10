import React, { useEffect, useState } from 'react';
import type { FoundationStageProgress } from '../../domain/foundations';
import { generateMiniContest } from '../../domain/recommender';
import type {
  CatalogProblem,
  ConsistencySignals,
  DailyPlan,
  QuestFeedbackRecord,
  QuestSlot,
  SkillModel,
  SolvedEntry,
} from '../../domain/types';
import {
  FlameSprite,
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelCheckbox,
  playQuestCompleteSound,
} from '../pixel';

interface HomeQuestPageProps {
  plan: DailyPlan;
  solved: Map<string, SolvedEntry>;
  manualCompletedKeys: string[];
  onToggleManual: (key: string, elapsedSeconds?: number) => void;
  onReroll: () => void;
  onQuestFeedback: (
    slot: QuestSlot,
    feedback: QuestFeedbackRecord['feedback']
  ) => void;
  onRecordSpeed: (key: string, elapsedSeconds: number) => void;
  consistency: ConsistencySignals;
  soundEnabled: boolean;
  contestPrepMode: boolean;
  beginnerMode: boolean;
  foundationsLadder: FoundationStageProgress[];
  catalog: CatalogProblem[];
  model: SkillModel;
  onRefreshSync: () => void;
  isSyncing: boolean;
}

const QuestTimer: React.FC<{
  seconds: number;
  onSecondsChange: (s: number) => void;
  onPauseOrReset?: (s: number) => void;
}> = ({ seconds, onSecondsChange, onPauseOrReset }) => {
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => onSecondsChange(seconds + 1), 1000);
    return () => window.clearInterval(id);
  }, [running, seconds, onSecondsChange]);

  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');

  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span className="border border-[#2e3354] bg-[#0d0f1a] px-2 py-0.5 font-pixel-retro text-base text-[#4cc9f0]">
        {mm}:{ss}
      </span>
      <button
        type="button"
        onClick={() => {
          if (running && seconds > 0) onPauseOrReset?.(seconds);
          setRunning((r) => !r);
        }}
        className="border border-[#2e3354] bg-[#222640] px-2 py-0.5 text-[10px] text-[#e8e6f0] hover:border-[#4cc9f0]"
      >
        {running ? 'Pause' : 'Timer'}
      </button>
      {seconds > 0 && (
        <button
          type="button"
          onClick={() => {
            setRunning(false);
            onSecondsChange(0);
          }}
          className="border border-[#2e3354] bg-[#171a2b] px-1.5 py-0.5 text-[10px] text-[#a8aed0]"
        >
          ↺
        </button>
      )}
    </div>
  );
};

export const HomeQuestPage: React.FC<HomeQuestPageProps> = ({
  plan,
  solved,
  manualCompletedKeys,
  onToggleManual,
  onReroll,
  onQuestFeedback,
  onRecordSpeed,
  consistency,
  soundEnabled,
  contestPrepMode,
  beginnerMode,
  foundationsLadder,
  catalog,
  model,
  onRefreshSync,
  isSyncing,
}) => {
  const [revealedTags, setRevealedTags] = useState<Record<string, boolean>>({});
  const [timers, setTimers] = useState<Record<string, number>>({});
  const [feedbackGiven, setFeedbackGiven] = useState<Record<string, string>>({});
  const [miniContest, setMiniContest] = useState<QuestSlot[] | null>(null);
  const [miniSecondsLeft, setMiniSecondsLeft] = useState(90 * 60);
  const [miniRunning, setMiniRunning] = useState(false);

  useEffect(() => {
    if (!miniRunning) return;
    const id = window.setInterval(() => {
      setMiniSecondsLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [miniRunning]);

  const isSlotSolved = (key: string) =>
    solved.has(key) || manualCompletedKeys.includes(key);

  const coreSlots = plan.slots.filter((s) => s.slotType === 'core');
  const minViableDone = coreSlots.some((s) => isSlotSolved(s.problem.key));

  const toggleReveal = (key: string) => {
    setRevealedTags((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleToggleCheck = (key: string) => {
    const currentlySolved = isSlotSolved(key);
    const elapsed = timers[key] ?? 0;
    if (!currentlySolved) {
      playQuestCompleteSound(soundEnabled);
      if (elapsed > 0) onRecordSpeed(key, elapsed);
    }
    onToggleManual(key, elapsed);
  };

  const startMiniContest = () => {
    const seed = Math.floor(Date.now() / 1000);
    setMiniContest(generateMiniContest(catalog, solved, model, seed));
    setMiniSecondsLeft(90 * 60);
    setMiniRunning(true);
  };

  const miniMm = String(Math.floor(miniSecondsLeft / 60)).padStart(2, '0');
  const miniSs = String(miniSecondsLeft % 60).padStart(2, '0');

  const activeStage =
    foundationsLadder.find((s) => s.unlocked && !s.completed) ??
    foundationsLadder[foundationsLadder.length - 1];

  return (
    <div className="space-y-5">
      {beginnerMode && activeStage && (
        <PixelCard title="FOUNDATIONS LADDER (BEGINNER MODE)" accent="green">
          <div className="space-y-3">
            <p className="text-xs text-[#e8e6f0]">
              Building your fundamentals ({solved.size}/40 solves toward full
              adaptive mode). Tags stay visible with quick explanations.
            </p>
            <div className="flex flex-wrap gap-2">
              {foundationsLadder.map((st) => (
                <PixelBadge
                  key={st.stage.id}
                  tone={
                    st.completed
                      ? 'green'
                      : st.unlocked
                        ? 'amber'
                        : 'neutral'
                  }
                >
                  {st.completed ? '✓ ' : st.unlocked ? '▶ ' : '🔒 '}
                  {st.stage.tag} ({st.solvedCount}/{st.problems.length})
                </PixelBadge>
              ))}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#2e3354] bg-[#0d0f1a] p-2.5 text-xs">
              <div>
                <span className="font-bold text-[#5dff8f]">
                  {activeStage.stage.title}:
                </span>{' '}
                <span className="text-[#a8aed0]">
                  {activeStage.stage.explanation}
                </span>
              </div>
              <a
                href={activeStage.stage.tutorialUrl}
                target="_blank"
                rel="noreferrer"
                className="text-[#4cc9f0] hover:underline"
              >
                Tutorial ↗
              </a>
            </div>
          </div>
        </PixelCard>
      )}

      {plan.comebackActive && (
        <div className="pixel-box pixel-box-amber p-3 text-xs text-[#ffc857]">
          <strong className="font-pixel-heading text-[10px]">
            WELCOME BACK, ADVENTURER!
          </strong>{' '}
          Comeback mode is active ({consistency.gapDays}d break detected). Core
          target eased (+10% solve chance) and skill step size boosted 1.5x so
          the model re-calibrates quickly.
        </div>
      )}

      {!plan.comebackActive && plan.patchyActive && (
        <div className="pixel-box pixel-box-cyan p-3 text-xs text-[#4cc9f0]">
          <strong className="font-pixel-heading text-[10px]">
            STEADY PACE MODE:
          </strong>{' '}
          Patchy week detected ({consistency.active7}/7 active days). Core
          target eased +5% to protect your habit.
        </div>
      )}

      <PixelCard
        title={
          <span className="flex items-center gap-2">
            <span>DAILY QUESTS ({plan.dateStr})</span>
            {minViableDone && <PixelBadge tone="green">STREAK SECURED</PixelBadge>}
          </span>
        }
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            <PixelBadge tone="neutral">
              Target P*: {Math.round(plan.pCoreEffective * 100)}%
            </PixelBadge>
            <PixelButton
              size="sm"
              variant="cyan"
              onClick={onRefreshSync}
              disabled={isSyncing}
            >
              {isSyncing ? 'Syncing…' : 'Check CF'}
            </PixelButton>
            <PixelButton
              size="sm"
              variant="amber"
              onClick={onReroll}
              disabled={plan.rerollsUsed >= 1}
              title={
                plan.rerollsUsed >= 1
                  ? 'Daily reroll already used'
                  : 'Reroll today’s quests (1/day)'
              }
            >
              Reroll ({1 - plan.rerollsUsed})
            </PixelButton>
          </div>
        }
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#a8aed0]">
          <span>
            Complete 1 Core quest for a minimum viable day. Auto-verifies from
            Codeforces submissions.
          </span>
          <span className="flex items-center gap-1.5 text-[#ffc857]">
            <FlameSprite size={16} active={consistency.currentStreak > 0} />
            Streak: {consistency.currentStreak}d
          </span>
        </div>

        {plan.slots.length === 0 ? (
          <p className="py-6 text-center text-sm text-[#a8aed0]">
            No matching quests found. Try clearing some tag blacklists in
            Settings.
          </p>
        ) : (
          <div className="space-y-3">
            {plan.slots.map((slot) => {
              const p = slot.problem;
              const done = isSlotSolved(p.key);
              const cfVerified = solved.has(p.key);
              const tagsShown = beginnerMode || Boolean(revealedTags[p.key]);
              const url = `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`;
              const fb = feedbackGiven[p.key];

              return (
                <div
                  key={p.key}
                  className={`border-2 p-3 transition-colors ${
                    done
                      ? 'border-[#5dff8f] bg-[#11241b]'
                      : 'border-[#2e3354] bg-[#0d0f1a]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <PixelCheckbox
                        checked={done}
                        disabled={cfVerified}
                        onChange={() => handleToggleCheck(p.key)}
                        label={`Mark ${p.name} complete`}
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <PixelBadge
                            tone={slot.slotType === 'core' ? 'green' : 'amber'}
                          >
                            {slot.slotType.toUpperCase()}
                          </PixelBadge>
                          <PixelBadge tone="cyan">Rating {p.rating}</PixelBadge>
                          <PixelBadge tone="neutral">
                            Est. {Math.round(slot.pEstimated * 100)}%
                          </PixelBadge>
                          {cfVerified && (
                            <PixelBadge tone="green">CF AC ✓</PixelBadge>
                          )}
                        </div>
                        <a
                          href={url}
                          target="_blank"
                          rel="noreferrer"
                          className={`mt-2 block font-pixel-heading text-xs hover:underline ${
                            done ? 'text-[#5dff8f] line-through' : 'text-[#e8e6f0]'
                          }`}
                        >
                          {p.contestId}
                          {p.index}. {p.name} ↗
                        </a>
                        <p className="mt-1 text-xs text-[#a8aed0]">
                          {slot.reason}
                        </p>
                      </div>
                    </div>

                    <div className="hidden sm:block">
                      <QuestTimer
                        seconds={timers[p.key] ?? 0}
                        onSecondsChange={(s) =>
                          setTimers((prev) => ({ ...prev, [p.key]: s }))
                        }
                        onPauseOrReset={(s) => onRecordSpeed(p.key, s)}
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#2e3354] pt-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {tagsShown ? (
                        p.tags.length > 0 ? (
                          p.tags.map((t) => (
                            <PixelBadge key={t} tone="purple">
                              {t}
                            </PixelBadge>
                          ))
                        ) : (
                          <span className="text-[11px] text-[#a8aed0]">
                            No tags
                          </span>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => toggleReveal(p.key)}
                          className="border border-[#2e3354] bg-[#171a2b] px-2 py-0.5 text-[11px] text-[#a8aed0] hover:border-[#4cc9f0] hover:text-[#4cc9f0]"
                        >
                          [Reveal {p.tags.length} tags]
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {fb ? (
                        <span className="text-[11px] text-[#5dff8f]">
                          Feedback: {fb.replace('_', ' ')}
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setFeedbackGiven((prev) => ({
                                ...prev,
                                [p.key]: 'too_easy',
                              }));
                              onQuestFeedback(slot, 'too_easy');
                            }}
                            className="border border-[#2e3354] bg-[#171a2b] px-2 py-0.5 text-[10px] text-[#5dff8f] hover:border-[#5dff8f]"
                          >
                            Too Easy
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setFeedbackGiven((prev) => ({
                                ...prev,
                                [p.key]: 'too_hard',
                              }));
                              onQuestFeedback(slot, 'too_hard');
                            }}
                            className="border border-[#2e3354] bg-[#171a2b] px-2 py-0.5 text-[10px] text-[#ff5d73] hover:border-[#ff5d73]"
                          >
                            Too Hard
                          </button>
                          {!done && (
                            <button
                              type="button"
                              onClick={() => onQuestFeedback(slot, 'skip')}
                              className="border border-[#2e3354] bg-[#171a2b] px-2 py-0.5 text-[10px] text-[#a8aed0] hover:border-[#ffc857] hover:text-[#ffc857]"
                            >
                              Skip
                            </button>
                          )}
                        </>
                      )}
                      <div className="sm:hidden">
                        <QuestTimer
                          seconds={timers[p.key] ?? 0}
                          onSecondsChange={(s) =>
                            setTimers((prev) => ({ ...prev, [p.key]: s }))
                          }
                          onPauseOrReset={(s) => onRecordSpeed(p.key, s)}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </PixelCard>

      {contestPrepMode && (
        <PixelCard
          title="CONTEST-PREP MINI-CONTEST (3 PROBLEMS)"
          accent="amber"
          rightSlot={
            <div className="flex items-center gap-2">
              {miniContest && (
                <PixelBadge tone={miniSecondsLeft > 300 ? 'amber' : 'red'}>
                  {miniMm}:{miniSs}
                </PixelBadge>
              )}
              <PixelButton size="sm" variant="amber" onClick={startMiniContest}>
                {miniContest ? 'New Mini-Contest' : 'Start 90m Mini-Contest'}
              </PixelButton>
            </div>
          }
        >
          {!miniContest ? (
            <p className="text-xs text-[#a8aed0]">
              Contest-prep mode is active. Launch a timed 3-problem simulated
              round tuned to your skill level.
            </p>
          ) : (
            <div className="space-y-2">
              {miniContest.map((slot, idx) => {
                const p = slot.problem;
                const url = `https://codeforces.com/problemset/problem/${p.contestId}/${p.index}`;
                const done = solved.has(p.key);
                return (
                  <div
                    key={p.key}
                    className="flex flex-wrap items-center justify-between gap-2 border border-[#2e3354] bg-[#0d0f1a] p-2.5"
                  >
                    <div>
                      <span className="mr-2 font-pixel-heading text-[10px] text-[#ffc857]">
                        {String.fromCharCode(65 + idx)}.
                      </span>
                      <a
                        href={url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-[#e8e6f0] hover:text-[#4cc9f0] hover:underline"
                      >
                        {p.contestId}
                        {p.index} — {p.name}
                      </a>
                      <span className="ml-2 text-[11px] text-[#a8aed0]">
                        ({p.rating}, ~{Math.round(slot.pEstimated * 100)}%)
                      </span>
                    </div>
                    {done && <PixelBadge tone="green">AC ✓</PixelBadge>}
                  </div>
                );
              })}
            </div>
          )}
        </PixelCard>
      )}
    </div>
  );
};
