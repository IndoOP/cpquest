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
import { classTitleForLevel, replayHistory } from './domain/melo';
import {
  buildCatalog,
  computeConsistency,
  formatDateInTz,
  normalizeSubmissions,
} from './domain/normalize';
import {
  buildUpsolveQueue,
  computeAdaptivePCore,
  generateDailyPlan,
} from './domain/recommender';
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
import { RecapPage } from './ui/pages/RecapPage';
import { SettingsPage } from './ui/pages/SettingsPage';
import { UpsolvePage } from './ui/pages/UpsolvePage';

type TabId = 'quests' | 'dashboard' | 'upsolve' | 'recap' | 'settings';

const AuthenticatedApp: React.FC<{
  session: VerifiedSession;
  onLogout: () => void;
}> = ({ session, onLogout }) => {
  const [activeTab, setActiveTab] = useState<TabId>('quests');
  const {
    state,
    updateState,
    updateSettings,
    savePlan,
    recordCoreCompletion,
    toggleManualComplete,
    resetDailyPlan,
  } = useAppStore(session.handle);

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

  const nowSec = Math.floor(Date.now() / 1000);
  const todayStr = formatDateInTz(nowSec, state.settings.timeZone);

  const catalog = useMemo(() => {
    if (!problemsetQ.data || !contestsQ.data) return [];
    return buildCatalog(
      problemsetQ.data.data.problems,
      problemsetQ.data.data.problemStatistics,
      contestsQ.data.data
    );
  }, [problemsetQ.data, contestsQ.data]);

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
    consistency.gapDays >= 7 || state.comebackDaysRemaining > 0 ? 10 : 0;

  const contestRating = userInfoQ.data?.data.rating;

  const model = useMemo(
    () =>
      replayHistory(history.outcomes, contestRating, nowSec, undefined, {
        popZByKey,
        comebackBoostRecentN: comebackBoostN,
      }),
    [history.outcomes, contestRating, nowSec, popZByKey, comebackBoostN]
  );

  const upsolveItems = useMemo(() => {
    const changes = userRatingQ.data?.data ?? [];
    return buildUpsolveQueue(changes, catalog, history.solved, model);
  }, [userRatingQ.data, catalog, history.solved, model]);

  // Generate today's plan once data is ready and no plan exists for todayStr
  useEffect(() => {
    if (catalog.length === 0 || isLoading) return;
    if (state.dailyPlan && state.dailyPlan.dateStr === todayStr) return;

    const recentKeys = new Set(state.suggestedHistory.map((h) => h.key));
    const seed = Math.abs(
      todayStr.split('').reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 7)
    );
    const adaptiveP = computeAdaptivePCore(
      state.recentCoreResults,
      state.pCoreBase
    );
    const comebackDays =
      consistency.gapDays >= 7 && state.comebackDaysRemaining === 0
        ? 3
        : state.comebackDaysRemaining;

    const plan = generateDailyPlan({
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

    if (comebackDays !== state.comebackDaysRemaining || adaptiveP !== state.pCoreBase) {
      updateState((prev) => ({
        ...prev,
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
    state.pCoreBase,
    state.comebackDaysRemaining,
    state.settings,
    history.solved,
    model,
    consistency,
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
          new Notification('CF Quest Reminder', {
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
    const nextPlan = generateDailyPlan({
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

  const tabs: PixelTabItem<TabId>[] = [
    { id: 'quests', label: 'Quests', badge: state.dailyPlan?.slots.length ?? 0 },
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
                  CF QUEST
                </span>
                <PixelBadge tone="amber">
                  Lvl {model.displayLevel} • {classInfo.title}
                </PixelBadge>
              </div>
              <div className="mt-0.5 text-[11px] text-[#9398b8]">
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
                onToggleManual={toggleManualComplete}
                onReroll={handleReroll}
                consistency={consistency}
                soundEnabled={state.settings.soundEnabled}
                contestPrepMode={state.settings.contestPrepMode}
                catalog={catalog}
                model={model}
                onRefreshSync={() => submissionsQ.refetch()}
                isSyncing={submissionsQ.isFetching}
              />
            )}

            {activeTab === 'dashboard' && (
              <DashboardPage
                handle={session.handle}
                contestRating={contestRating}
                model={model}
                solved={history.solved}
                outcomes={history.outcomes}
                catalog={catalog}
                consistency={consistency}
                timeZone={state.settings.timeZone}
              />
            )}

            {activeTab === 'upsolve' && <UpsolvePage items={upsolveItems} />}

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
