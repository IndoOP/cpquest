import React, { useEffect, useMemo, useState } from 'react';
import {
  useContests,
  useProblemset,
  useSubmissions,
  useUserInfo,
  useUserRating,
} from './api/hooks';
import { LoginScreen } from './auth/LoginScreen';
import {
  clearVerifiedSession,
  loadVerifiedSession,
  type VerifiedSession,
} from './auth/verification';
import { buildRevisitQueue } from './domain/analytics';
import {
  buildFoundationsLadder,
  generateBeginnerPlan,
  isBeginnerMode,
} from './domain/foundations';
import { classTitleForLevel, replayHistory } from './domain/melo';
import {
  buildCatalog,
  computeConsistency,
  formatDateInTz,
  normalizeSubmissions,
} from './domain/normalize';
import {
  buildUpsolveQueue,
  collectMissedCoreResults,
  computeAdaptivePCore,
  generateDailyPlan,
} from './domain/recommender';
import type { QuestFeedbackRecord, QuestSlot } from './domain/types';
import { useAppStore } from './store/useAppStore';
import {
  FlameSprite,
  PixelBadge,
  PixelSpinner,
  PixelTabs,
  playQuestCompleteSound,
  SwordSprite,
  type PixelTabItem,
} from './ui/pixel';
import { DashboardPage } from './ui/pages/DashboardPage';
import { HomeQuestPage } from './ui/pages/HomeQuestPage';
import { PracticePage } from './ui/pages/PracticePage';
import { RecapPage } from './ui/pages/RecapPage';
import { SettingsPage } from './ui/pages/SettingsPage';
import { UpsolvePage } from './ui/pages/UpsolvePage';

type TabId = 'quests' | 'practice' | 'dashboard' | 'upsolve' | 'recap' | 'settings';

const AuthenticatedApp: React.FC<{
  session: VerifiedSession;
  onLogout: () => void;
}> = ({ session, onLogout }) => {
  const [activeTab, setActiveTab] = useState<TabId>('quests');
  const [practiceRating, setPracticeRating] = useState<number | null>(null);
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 60000) * 60);

  // Tick once per minute so skill model does not replay on every render
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowSec(Math.floor(Date.now() / 60000) * 60);
    }, 60_000);
    return () => window.clearInterval(id);
  }, []);

  const {
    state,
    updateState,
    updateSettings,
    savePlan,
    recordCoreCompletion,
    toggleManualComplete,
    resetDailyPlan,
    recordSpeed,
    recordQuestFeedback,
    addToDailyQuests,
    replaceSkippedSlot,
    importStateJson,
  } = (() => {
    const store = useAppStore(session.handle);
    return {
      ...store,
      addToDailyQuests: store.addToDailyPlan,
    };
  })();

  const problemsetQ = useProblemset();
  const contestsQ = useContests();
  const userInfoQ = useUserInfo(session.handle);
  const userRatingQ = useUserRating(session.handle);
  const submissionsQ = useSubmissions(session.handle);

  const isLoading =
    problemsetQ.isLoading ||
    contestsQ.isLoading ||
    userInfoQ.isLoading ||
    submissionsQ.isLoading;

  const firstError =
    problemsetQ.error ||
    contestsQ.error ||
    userInfoQ.error ||
    submissionsQ.error;

  const isStale = Boolean(
    problemsetQ.data?.isStale ||
      contestsQ.data?.isStale ||
      userInfoQ.data?.isStale ||
      submissionsQ.data?.isStale
  );

  const lastSyncedAt =
    submissionsQ.data?.lastSyncedAt ||
    userInfoQ.data?.lastSyncedAt ||
    problemsetQ.data?.lastSyncedAt;

  const todayStr = formatDateInTz(nowSec, state.settings.timeZone);

  const catalog = useMemo(() => {
    if (!problemsetQ.data || !contestsQ.data) return [];
    return buildCatalog(
      problemsetQ.data.data.problems,
      problemsetQ.data.data.problemStatistics,
      contestsQ.data.data
    );
  }, [problemsetQ.data, contestsQ.data]);

  const contestNames = useMemo(() => {
    const m = new Map<number, string>();
    for (const c of contestsQ.data?.data ?? []) {
      m.set(c.id, c.name);
    }
    return m;
  }, [contestsQ.data]);

  const popZByKey = useMemo(
    () => new Map(catalog.map((c) => [c.key, c.popZ])),
    [catalog]
  );

  const history = useMemo(() => {
    const subs = submissionsQ.data?.data ?? [];
    return normalizeSubmissions(subs, state.settings.timeZone);
  }, [submissionsQ.data, state.settings.timeZone]);

  const consistency = useMemo(
    () => computeConsistency(history.activeDays, nowSec, state.settings.timeZone),
    [history.activeDays, nowSec, state.settings.timeZone]
  );

  const comebackBoostN =
    consistency.hasHistory &&
    (consistency.gapDays >= 7 || state.comebackDaysRemaining > 0)
      ? 10
      : 0;

  const contestRating = userInfoQ.data?.data.rating;

  const speedByKeyMap = useMemo(
    () => new Map(Object.entries(state.speedByKey).map(([k, v]) => [k, Number(v)])),
    [state.speedByKey]
  );

  const model = useMemo(
    () =>
      replayHistory(history.outcomes, contestRating, nowSec, undefined, {
        popZByKey,
        comebackBoostRecentN: comebackBoostN,
        speedByKey: speedByKeyMap,
        feedbackRecords: state.feedbackRecords,
      }),
    [
      history.outcomes,
      contestRating,
      nowSec,
      popZByKey,
      comebackBoostN,
      speedByKeyMap,
      state.feedbackRecords,
    ]
  );

  const beginnerMode = useMemo(
    () => isBeginnerMode(history.solved, model),
    [history.solved, model]
  );

  const foundationsLadder = useMemo(
    () => buildFoundationsLadder(catalog, history.solved),
    [catalog, history.solved]
  );

  const upsolveItems = useMemo(() => {
    const changes = userRatingQ.data?.data ?? [];
    return buildUpsolveQueue(changes, catalog, history.solved, model);
  }, [userRatingQ.data, catalog, history.solved, model]);

  const revisitItems = useMemo(
    () => buildRevisitQueue(history.outcomes, nowSec),
    [history.outcomes, nowSec]
  );

  // Generate today's plan once data is ready and no plan exists for todayStr
  useEffect(() => {
    if (catalog.length === 0 || isLoading) return;
    if (state.dailyPlan && state.dailyPlan.dateStr === todayStr) return;

    // Record yesterday's unsolved core quests as misses so adaptive P* doesn't ratchet down
    const misses = collectMissedCoreResults(
      state.dailyPlan,
      todayStr,
      history.solved,
      state.manualCompletedKeys,
      state.recentCoreResults
    );
    const updatedResults =
      misses.length > 0
        ? [...state.recentCoreResults, ...misses].slice(-30)
        : state.recentCoreResults;

    const recentKeys = new Set(state.suggestedHistory.map((h) => h.key));
    const seed = Math.abs(
      todayStr.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
    );
    const adaptiveP = computeAdaptivePCore(updatedResults, state.pCoreBase);
    const comebackDays =
      consistency.hasHistory &&
      consistency.gapDays >= 7 &&
      state.comebackDaysRemaining === 0
        ? 3
        : state.comebackDaysRemaining;

    const plan = beginnerMode
      ? generateBeginnerPlan({
          dateStr: todayStr,
          seed,
          catalog,
          solved: history.solved,
          recentlySuggestedKeys: recentKeys,
          model,
          settings: state.settings,
        })
      : generateDailyPlan({
          dateStr: todayStr,
          seed,
          catalog,
          solved: history.solved,
          recentlySuggestedKeys: recentKeys,
          model,
          consistency,
          settings: state.settings,
          pCoreBase: adaptiveP,
          comebackDaysRemaining: comebackDays,
        });

    if (
      misses.length > 0 ||
      comebackDays !== state.comebackDaysRemaining ||
      adaptiveP !== state.pCoreBase
    ) {
      updateState((prev) => ({
        ...prev,
        recentCoreResults: updatedResults,
        pCoreBase: adaptiveP,
        comebackDaysRemaining: comebackDays,
      }));
    }
    savePlan(plan);
  }, [
    catalog,
    isLoading,
    todayStr,
    state.dailyPlan,
    state.suggestedHistory,
    state.recentCoreResults,
    state.manualCompletedKeys,
    state.pCoreBase,
    state.comebackDaysRemaining,
    state.settings,
    history.solved,
    model,
    consistency,
    beginnerMode,
    savePlan,
    updateState,
  ]);

  // Auto-verify quest completion from Codeforces submissions
  useEffect(() => {
    const plan = state.dailyPlan;
    if (!plan || plan.dateStr !== todayStr) return;

    for (const slot of plan.slots) {
      if (slot.slotType === 'core' && history.solved.has(slot.problem.key)) {
        const alreadyRecorded = state.recentCoreResults.some(
          (r) => r.dateStr === todayStr && r.key === slot.problem.key
        );
        if (!alreadyRecorded) {
          recordCoreCompletion({
            dateStr: todayStr,
            key: slot.problem.key,
            solved: true,
            pEstimated: slot.pEstimated,
            completedAt: Date.now(),
            elapsedSeconds: state.speedByKey[slot.problem.key],
          });
          playQuestCompleteSound(state.settings.soundEnabled);
          if (state.comebackDaysRemaining > 0) {
            updateState((prev) => ({
              ...prev,
              comebackDaysRemaining: Math.max(0, prev.comebackDaysRemaining - 1),
            }));
          }
        }
      }
    }
  }, [
    history.solved,
    state.dailyPlan,
    state.recentCoreResults,
    state.speedByKey,
    state.settings.soundEnabled,
    state.comebackDaysRemaining,
    todayStr,
    recordCoreCompletion,
    updateState,
  ]);

  // Optional evening browser notification reminder
  useEffect(() => {
    if (!state.settings.reminderEnabled || typeof Notification === 'undefined') return;
    if (Notification.permission !== 'granted') return;

    const check = () => {
      const hour = new Date().getHours();
      const solvedToday = history.activeDays.has(todayStr);
      if (hour >= state.settings.reminderHour && !solvedToday) {
        const notifiedKey = `cf_quest_notified_${todayStr}`;
        if (!localStorage.getItem(notifiedKey)) {
          new Notification('CP Quest Reminder', {
            body: `Your daily quest is waiting, ${session.handle}! Complete 1 core problem to keep your streak.`,
          });
          localStorage.setItem(notifiedKey, '1');
        }
      }
    };
    const id = window.setInterval(check, 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [
    state.settings.reminderEnabled,
    state.settings.reminderHour,
    history.activeDays,
    todayStr,
    session.handle,
  ]);

  const handleReroll = () => {
    if (!state.dailyPlan || state.dailyPlan.rerollsUsed >= 1 || catalog.length === 0) {
      return;
    }
    const recentKeys = new Set(state.suggestedHistory.map((h) => h.key));
    const newSeed = Math.floor(Date.now() / 1000);
    const nextPlan = beginnerMode
      ? generateBeginnerPlan({
          dateStr: todayStr,
          seed: newSeed,
          catalog,
          solved: history.solved,
          recentlySuggestedKeys: recentKeys,
          model,
          settings: state.settings,
        })
      : generateDailyPlan({
          dateStr: todayStr,
          seed: newSeed,
          catalog,
          solved: history.solved,
          recentlySuggestedKeys: recentKeys,
          model,
          consistency,
          settings: state.settings,
          pCoreBase: state.pCoreBase,
          comebackDaysRemaining: state.comebackDaysRemaining,
        });
    nextPlan.rerollsUsed = 1;
    savePlan(nextPlan);
  };

  const handleToggleManual = (key: string, elapsedSeconds?: number) => {
    const wasDone = state.manualCompletedKeys.includes(key);
    toggleManualComplete(key);
    if (!wasDone && state.dailyPlan) {
      const slot = state.dailyPlan.slots.find((s) => s.problem.key === key);
      if (slot && slot.slotType === 'core') {
        recordCoreCompletion({
          dateStr: todayStr,
          key,
          solved: true,
          pEstimated: slot.pEstimated,
          completedAt: Date.now(),
          elapsedSeconds,
        });
      }
    }
  };

  const handleQuestFeedback = (
    slot: QuestSlot,
    feedback: QuestFeedbackRecord['feedback']
  ) => {
    recordQuestFeedback({
      key: slot.problem.key,
      tags: slot.problem.tags,
      feedback,
      createdAt: Date.now(),
    });

    if (feedback === 'skip' && state.dailyPlan) {
      const recentKeys = new Set([
        ...state.suggestedHistory.map((h) => h.key),
        ...state.dailyPlan.slots.map((s) => s.problem.key),
      ]);
      const altPlan = generateDailyPlan({
        dateStr: todayStr,
        seed: Math.floor(Date.now() / 1000) + 17,
        catalog,
        solved: history.solved,
        recentlySuggestedKeys: recentKeys,
        model,
        consistency,
        settings: { ...state.settings, dailyCountOverride: 1 },
        pCoreBase: state.pCoreBase,
        comebackDaysRemaining: state.comebackDaysRemaining,
      });
      const replacement = altPlan.slots[0] ?? null;
      if (replacement) {
        replacement.slotType = slot.slotType;
      }
      replaceSkippedSlot(slot.problem.key, replacement);
    }
  };

  const recentKeysSet = useMemo(
    () => new Set(state.suggestedHistory.map((h) => h.key)),
    [state.suggestedHistory]
  );

  const dailyQuestKeys = useMemo(
    () => new Set((state.dailyPlan?.slots ?? []).map((s) => s.problem.key)),
    [state.dailyPlan]
  );

  const tabs: PixelTabItem<TabId>[] = [
    { id: 'quests', label: 'Quests', badge: state.dailyPlan?.slots.length ?? 0 },
    { id: 'practice', label: 'Practice' },
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'upsolve', label: 'Upsolve', badge: upsolveItems.length },
    { id: 'recap', label: 'Recap' },
    { id: 'settings', label: 'Settings' },
  ];

  const classInfo = classTitleForLevel(model.displayLevel);

  return (
    <div className="min-h-screen bg-[#0d0f1a] text-[#e8e6f0]">
      {state.settings.crtScanlines && <div className="crt-overlay" />}

      <header className="border-b-4 border-[#2e3354] bg-[#171a2b] px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <SwordSprite size={24} />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-pixel-heading text-sm text-[#5dff8f]">
                  CP QUEST
                </span>
                <PixelBadge tone="amber">
                  Lvl {model.displayLevel} • {classInfo.title}
                </PixelBadge>
              </div>
              <div className="mt-0.5 text-[11px] text-[#a8aed0]">
                {session.handle} • {history.solved.size} solved
                {isStale && lastSyncedAt
                  ? ` • Cached (${new Date(lastSyncedAt).toLocaleTimeString()})`
                  : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 border-2 border-[#2e3354] bg-[#0d0f1a] px-2.5 py-1 text-xs">
              <FlameSprite size={16} active={consistency.currentStreak > 0} />
              <span className="font-pixel-heading text-[10px] text-[#ffc857]">
                {consistency.currentStreak}d
              </span>
            </div>
          </div>
        </div>

        <div className="mx-auto mt-3 max-w-5xl">
          <PixelTabs tabs={tabs} active={activeTab} onChange={setActiveTab} />
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-6">
        {isStale && (
          <div className="mb-4 border-2 border-[#ffc857] bg-[#3d2d0d] px-3 py-2 text-xs text-[#ffc857]">
            Codeforces API unreachable — showing cached data
            {lastSyncedAt
              ? ` (last synced ${new Date(lastSyncedAt).toLocaleString()}).`
              : '.'}
          </div>
        )}

        {isLoading ? (
          <PixelSpinner label="Loading save file…" />
        ) : firstError && catalog.length === 0 ? (
          <div className="pixel-box pixel-box-red p-4 text-sm text-[#ff5d73]">
            Failed to load Codeforces data:{' '}
            {firstError instanceof Error ? firstError.message : 'Unknown error'}
          </div>
        ) : (
          <>
            {activeTab === 'quests' && state.dailyPlan && (
              <HomeQuestPage
                plan={state.dailyPlan}
                solved={history.solved}
                manualCompletedKeys={state.manualCompletedKeys}
                onToggleManual={handleToggleManual}
                onReroll={handleReroll}
                onQuestFeedback={handleQuestFeedback}
                onRecordSpeed={recordSpeed}
                consistency={consistency}
                soundEnabled={state.settings.soundEnabled}
                contestPrepMode={state.settings.contestPrepMode}
                beginnerMode={beginnerMode}
                foundationsLadder={foundationsLadder}
                catalog={catalog}
                model={model}
                onRefreshSync={() => {
                  submissionsQ.refetch();
                  userInfoQ.refetch();
                }}
                isSyncing={submissionsQ.isFetching}
              />
            )}

            {activeTab === 'practice' && (
              <PracticePage
                catalog={catalog}
                contestNames={contestNames}
                solved={history.solved}
                attempted={history.attempted}
                recentlySuggestedKeys={recentKeysSet}
                model={model}
                initialRating={practiceRating}
                onAddToDailyQuests={(slot) => {
                  addToDailyQuests(slot);
                }}
                dailyQuestKeys={dailyQuestKeys}
              />
            )}

            {activeTab === 'dashboard' && (
              <DashboardPage
                handle={session.handle}
                contestRating={contestRating}
                model={model}
                solved={history.solved}
                attempted={history.attempted}
                outcomes={history.outcomes}
                catalog={catalog}
                contestNames={contestNames}
                consistency={consistency}
                timeZone={state.settings.timeZone}
                onPracticeRating={(rating) => {
                  setPracticeRating(rating);
                  setActiveTab('practice');
                }}
              />
            )}

            {activeTab === 'upsolve' && (
              <UpsolvePage
                items={upsolveItems}
                revisitItems={revisitItems}
                onAddToDailyQuests={addToDailyQuests}
                dailyQuestKeys={dailyQuestKeys}
              />
            )}

            {activeTab === 'recap' && (
              <RecapPage
                solved={history.solved}
                model={model}
                consistency={consistency}
                timeZone={state.settings.timeZone}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsPage
                handle={session.handle}
                settings={state.settings}
                onUpdateSettings={updateSettings}
                onRegeneratePlan={() => {
                  resetDailyPlan();
                  setActiveTab('quests');
                }}
                onExportData={() => JSON.stringify(state, null, 2)}
                onImportData={importStateJson}
                onLogout={onLogout}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
};

export function App() {
  const [session, setSession] = useState<VerifiedSession | null>(() =>
    loadVerifiedSession()
  );

  if (!session) {
    return <LoginScreen onVerified={(s) => setSession(s)} />;
  }

  return (
    <AuthenticatedApp
      session={session}
      onLogout={() => {
        clearVerifiedSession();
        setSession(null);
      }}
    />
  );
}

export default App;
