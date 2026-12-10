import { useCallback, useEffect, useState } from 'react';
import type {
  CoreResultRecord,
  DailyPlan,
  QuestFeedbackRecord,
  QuestSlot,
  UserSettings,
} from '../domain/types';

export interface SuggestedHistoryEntry {
  key: string;
  dateStr: string;
}

export interface PersistedUserState {
  settings: UserSettings;
  dailyPlan: DailyPlan | null;
  suggestedHistory: SuggestedHistoryEntry[];
  recentCoreResults: CoreResultRecord[];
  comebackDaysRemaining: number;
  pCoreBase: number;
  manualCompletedKeys: string[];
  speedByKey: Record<string, number>;
  feedbackRecords: QuestFeedbackRecord[];
}

export function getDefaultSettings(): UserSettings {
  let tz = 'UTC';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    tz = 'UTC';
  }
  return {
    timeZone: tz,
    dailyCountOverride: null,
    contestPrepMode: false,
    targetDivision: 'div2',
    tagBlacklist: [],
    crtScanlines: false,
    soundEnabled: false,
    reminderEnabled: false,
    reminderHour: 20,
  };
}

function storageKey(handle: string): string {
  return `cf_quest_state_${handle.toLowerCase()}_v1`;
}

function loadState(handle: string): PersistedUserState {
  try {
    const raw = localStorage.getItem(storageKey(handle));
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedUserState>;
      return {
        settings: { ...getDefaultSettings(), ...parsed.settings },
        dailyPlan: parsed.dailyPlan ?? null,
        suggestedHistory: parsed.suggestedHistory ?? [],
        recentCoreResults: parsed.recentCoreResults ?? [],
        comebackDaysRemaining: parsed.comebackDaysRemaining ?? 0,
        pCoreBase: parsed.pCoreBase ?? 0.7,
        manualCompletedKeys: parsed.manualCompletedKeys ?? [],
        speedByKey: parsed.speedByKey ?? {},
        feedbackRecords: parsed.feedbackRecords ?? [],
      };
    }
  } catch {
    // ignore corrupt localStorage
  }
  return {
    settings: getDefaultSettings(),
    dailyPlan: null,
    suggestedHistory: [],
    recentCoreResults: [],
    comebackDaysRemaining: 0,
    pCoreBase: 0.7,
    manualCompletedKeys: [],
    speedByKey: {},
    feedbackRecords: [],
  };
}

export function useAppStore(handle: string) {
  const [state, setState] = useState<PersistedUserState>(() => loadState(handle));

  useEffect(() => {
    setState(loadState(handle));
  }, [handle]);

  const updateState = useCallback(
    (updater: (prev: PersistedUserState) => PersistedUserState) => {
      setState((prev) => {
        const next = updater(prev);
        try {
          localStorage.setItem(storageKey(handle), JSON.stringify(next));
        } catch {
          // ignore quota errors
        }
        return next;
      });
    },
    [handle]
  );

  const updateSettings = useCallback(
    (patch: Partial<UserSettings>) => {
      updateState((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...patch },
      }));
    },
    [updateState]
  );

  const savePlan = useCallback(
    (plan: DailyPlan) => {
      updateState((prev) => {
        const cutoff = Date.now() - 14 * 86400 * 1000;
        const filteredHistory = prev.suggestedHistory.filter((h) => {
          const ts = Date.parse(h.dateStr);
          return Number.isNaN(ts) || ts >= cutoff;
        });
        const newEntries = plan.slots.map((s) => ({
          key: s.problem.key,
          dateStr: plan.dateStr,
        }));
        const existingSet = new Set(
          filteredHistory.map((h) => `${h.dateStr}:${h.key}`)
        );
        for (const e of newEntries) {
          if (!existingSet.has(`${e.dateStr}:${e.key}`)) {
            filteredHistory.push(e);
          }
        }
        return {
          ...prev,
          dailyPlan: plan,
          suggestedHistory: filteredHistory,
        };
      });
    },
    [updateState]
  );

  const recordCoreCompletion = useCallback(
    (record: CoreResultRecord) => {
      updateState((prev) => {
        if (
          prev.recentCoreResults.some(
            (r) => r.dateStr === record.dateStr && r.key === record.key
          )
        ) {
          return prev;
        }
        const nextResults = [...prev.recentCoreResults, record].slice(-30);
        return {
          ...prev,
          recentCoreResults: nextResults,
        };
      });
    },
    [updateState]
  );

  const toggleManualComplete = useCallback(
    (key: string) => {
      updateState((prev) => {
        const exists = prev.manualCompletedKeys.includes(key);
        return {
          ...prev,
          manualCompletedKeys: exists
            ? prev.manualCompletedKeys.filter((k) => k !== key)
            : [...prev.manualCompletedKeys, key],
        };
      });
    },
    [updateState]
  );

  const resetDailyPlan = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      dailyPlan: null,
    }));
  }, [updateState]);

  const recordSpeed = useCallback(
    (key: string, elapsedSeconds: number) => {
      if (elapsedSeconds <= 0) return;
      updateState((prev) => ({
        ...prev,
        speedByKey: {
          ...prev.speedByKey,
          [key]: elapsedSeconds,
        },
      }));
    },
    [updateState]
  );

  const recordQuestFeedback = useCallback(
    (record: QuestFeedbackRecord) => {
      updateState((prev) => {
        const nextBase =
          record.feedback === 'too_easy'
            ? Math.max(0.55, prev.pCoreBase - 0.03)
            : record.feedback === 'too_hard'
              ? Math.min(0.8, prev.pCoreBase + 0.03)
              : prev.pCoreBase;
        return {
          ...prev,
          pCoreBase: nextBase,
          feedbackRecords: [...prev.feedbackRecords, record].slice(-100),
        };
      });
    },
    [updateState]
  );

  const addToDailyPlan = useCallback(
    (slot: QuestSlot) => {
      updateState((prev) => {
        if (!prev.dailyPlan) return prev;
        if (prev.dailyPlan.slots.some((s) => s.problem.key === slot.problem.key)) {
          return prev;
        }
        return {
          ...prev,
          dailyPlan: {
            ...prev.dailyPlan,
            slots: [...prev.dailyPlan.slots, slot],
          },
        };
      });
    },
    [updateState]
  );

  const replaceSkippedSlot = useCallback(
    (skippedKey: string, replacement: QuestSlot | null) => {
      updateState((prev) => {
        if (!prev.dailyPlan) return prev;
        const nextSlots = prev.dailyPlan.slots
          .map((s) => (s.problem.key === skippedKey ? replacement : s))
          .filter((s): s is QuestSlot => s !== null);
        return {
          ...prev,
          dailyPlan: {
            ...prev.dailyPlan,
            slots: nextSlots,
          },
        };
      });
    },
    [updateState]
  );

  const importStateJson = useCallback(
    (jsonText: string) => {
      const parsed = JSON.parse(jsonText) as Partial<PersistedUserState>;
      updateState((prev) => ({
        ...prev,
        ...parsed,
        settings: { ...prev.settings, ...parsed.settings },
      }));
    },
    [updateState]
  );

  return {
    state,
    updateState,
    updateSettings,
    savePlan,
    recordCoreCompletion,
    toggleManualComplete,
    resetDailyPlan,
    recordSpeed,
    recordQuestFeedback,
    addToDailyPlan,
    replaceSkippedSlot,
    importStateJson,
  };
}
