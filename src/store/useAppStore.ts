import { useCallback, useEffect, useState } from 'react';
import type {
  CoreResultRecord,
  DailyPlan,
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

  return {
    state,
    updateState,
    updateSettings,
    savePlan,
    recordCoreCompletion,
    toggleManualComplete,
    resetDailyPlan,
  };
}
