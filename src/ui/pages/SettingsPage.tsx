import React, { useRef, useState } from 'react';
import { ALL_CF_TAGS } from '../../domain/melo';
import type { UserSettings } from '../../domain/types';
import { PixelBadge, PixelButton, PixelCard } from '../pixel';

interface SettingsPageProps {
  handle: string;
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onRegeneratePlan: () => void;
  onExportData: () => string;
  onImportData: (jsonText: string) => void;
  onLogout: () => void;
}

const COMMON_TIMEZONES = [
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Kolkata',
  'Asia/Tokyo',
  'Asia/Singapore',
  'Australia/Sydney',
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  handle,
  settings,
  onUpdateSettings,
  onRegeneratePlan,
  onExportData,
  onImportData,
  onLogout,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  const handleDownloadBackup = () => {
    const json = onExportData();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cp-quest-${handle}-backup.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg('Backup exported.');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      onImportData(text);
      setBackupMsg('Backup imported successfully!');
    } catch {
      setBackupMsg('Invalid backup JSON file.');
    }
    e.target.value = '';
  };
  const tzOptions = COMMON_TIMEZONES.includes(settings.timeZone)
    ? COMMON_TIMEZONES
    : [settings.timeZone, ...COMMON_TIMEZONES];

  const toggleTagBlacklist = (tag: string) => {
    const exists = settings.tagBlacklist.includes(tag);
    const next = exists
      ? settings.tagBlacklist.filter((t) => t !== tag)
      : [...settings.tagBlacklist, tag];
    onUpdateSettings({ tagBlacklist: next });
  };

  const handleToggleReminder = async () => {
    if (!settings.reminderEnabled && typeof Notification !== 'undefined') {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return;
    }
    onUpdateSettings({ reminderEnabled: !settings.reminderEnabled });
  };

  return (
    <div className="space-y-5">
      <PixelCard title="QUEST & MODEL SETTINGS" accent="cyan">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs text-[#9398b8]">
              Timezone (for streaks & daily reset)
            </label>
            <select
              value={settings.timeZone}
              onChange={(e) => onUpdateSettings({ timeZone: e.target.value })}
              className="w-full border-2 border-[#2e3354] bg-[#0d0f1a] px-3 py-2 text-xs text-[#e8e6f0]"
            >
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9398b8]">
              Daily Problem Count
            </label>
            <select
              value={settings.dailyCountOverride ?? 'auto'}
              onChange={(e) => {
                const v = e.target.value;
                onUpdateSettings({
                  dailyCountOverride: v === 'auto' ? null : Number(v),
                });
              }}
              className="w-full border-2 border-[#2e3354] bg-[#0d0f1a] px-3 py-2 text-xs text-[#e8e6f0]"
            >
              <option value="auto">Auto (from 28d activity rate)</option>
              <option value="1">1 problem (core)</option>
              <option value="2">2 problems (1 core + 1 stretch)</option>
              <option value="3">3 problems (2 core + 1 stretch)</option>
            </select>
          </div>

          <div className="flex items-center justify-between border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <div>
              <div className="text-xs font-bold text-[#e8e6f0]">
                Contest-Prep Mode
              </div>
              <div className="text-[11px] text-[#9398b8]">
                Boosts early-round tags, raises P* to ~75%, unlocks mini-contest
              </div>
            </div>
            <PixelButton
              size="sm"
              variant={settings.contestPrepMode ? 'amber' : 'ghost'}
              onClick={() =>
                onUpdateSettings({ contestPrepMode: !settings.contestPrepMode })
              }
            >
              {settings.contestPrepMode ? 'ON' : 'OFF'}
            </PixelButton>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#9398b8]">
              Target Division (Contest-Prep)
            </label>
            <select
              value={settings.targetDivision}
              onChange={(e) =>
                onUpdateSettings({
                  targetDivision: e.target.value as UserSettings['targetDivision'],
                })
              }
              className="w-full border-2 border-[#2e3354] bg-[#0d0f1a] px-3 py-2 text-xs text-[#e8e6f0]"
            >
              <option value="div3">Div. 3 / Div. 4</option>
              <option value="div2">Div. 2</option>
              <option value="div1">Div. 1</option>
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <PixelButton size="sm" variant="primary" onClick={onRegeneratePlan}>
            Apply & Rebuild Today’s Quests
          </PixelButton>
        </div>
      </PixelCard>

      <PixelCard title="DISPLAY, AUDIO & REMINDERS">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex items-center justify-between border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <span className="text-xs">CRT Scanlines</span>
            <PixelButton
              size="sm"
              variant={settings.crtScanlines ? 'cyan' : 'ghost'}
              onClick={() =>
                onUpdateSettings({ crtScanlines: !settings.crtScanlines })
              }
            >
              {settings.crtScanlines ? 'ON' : 'OFF'}
            </PixelButton>
          </div>

          <div className="flex items-center justify-between border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <span className="text-xs">8-Bit SFX</span>
            <PixelButton
              size="sm"
              variant={settings.soundEnabled ? 'primary' : 'ghost'}
              onClick={() =>
                onUpdateSettings({ soundEnabled: !settings.soundEnabled })
              }
            >
              {settings.soundEnabled ? 'ON' : 'MUTED'}
            </PixelButton>
          </div>

          <div className="flex items-center justify-between border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
            <span className="text-xs">Evening Reminder</span>
            <PixelButton
              size="sm"
              variant={settings.reminderEnabled ? 'amber' : 'ghost'}
              onClick={handleToggleReminder}
            >
              {settings.reminderEnabled ? 'ON' : 'OFF'}
            </PixelButton>
          </div>
        </div>
      </PixelCard>

      <PixelCard title="TAG BLACKLIST">
        <p className="mb-3 text-xs text-[#9398b8]">
          Click tags to exclude them from daily quest recommendations.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {ALL_CF_TAGS.map((tag) => {
            const blocked = settings.tagBlacklist.includes(tag);
            return (
              <button
                key={tag}
                type="button"
                onClick={() => toggleTagBlacklist(tag)}
                className="cursor-pointer"
              >
                <PixelBadge tone={blocked ? 'red' : 'neutral'}>
                  {blocked ? `✕ ${tag}` : tag}
                </PixelBadge>
              </button>
            );
          })}
        </div>
      </PixelCard>

      <PixelCard title="DATA BACKUP & ACCOUNT" accent="red">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2e3354] pb-3">
            <div className="text-xs text-[#a8aed0]">
              Your settings, quest history, and feedback live in localStorage.
              Export a JSON backup anytime.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <PixelButton size="sm" variant="cyan" onClick={handleDownloadBackup}>
                Export JSON
              </PixelButton>
              <PixelButton
                size="sm"
                variant="amber"
                onClick={() => fileInputRef.current?.click()}
              >
                Import JSON
              </PixelButton>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          </div>
          {backupMsg && (
            <div className="text-xs text-[#5dff8f]">{backupMsg}</div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#a8aed0]">
              Signed in as <span className="text-[#5dff8f]">{handle}</span>. CP
              Quest only reads public Codeforces API data.
            </div>
            <PixelButton size="sm" variant="danger" onClick={onLogout}>
              Switch Handle / Logout
            </PixelButton>
          </div>
        </div>
      </PixelCard>

      <p className="pt-2 text-center text-[11px] text-[#9398b8]">
        Made by Dhruv Shaury, IIT Guwahati, BTech Chemical Engineering.
      </p>
    </div>
  );
};
