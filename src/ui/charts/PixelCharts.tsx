import React from 'react';
import type { RatingBucket } from '../../domain/analytics';
import { formatDateInTz } from '../../domain/normalize';

export const PixelHistogram: React.FC<{ buckets: RatingBucket[] }> = ({
  buckets,
}) => {
  if (buckets.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-[#9398b8]">
        No rated solves recorded yet.
      </p>
    );
  }

  const maxCount = Math.max(1, ...buckets.map((b) => b.count));

  return (
    <div className="space-y-2">
      <div className="flex h-40 items-end gap-1.5 border-b-2 border-[#2e3354] px-1 pt-4">
        {buckets.map((b) => {
          const heightPct = Math.max(6, Math.round((b.count / maxCount) * 100));
          const barColor =
            b.rating >= 2100
              ? '#ffc857'
              : b.rating >= 1600
                ? '#4cc9f0'
                : b.rating >= 1200
                  ? '#5dff8f'
                  : '#9398b8';
          return (
            <div
              key={b.rating}
              className="group flex flex-1 flex-col items-center justify-end gap-1"
              title={`${b.rating}: ${b.count} solved`}
            >
              <span className="text-[10px] text-[#e8e6f0]">{b.count}</span>
              <div
                className="w-full min-w-[14px] border-2 border-[#0d0f1a]"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: barColor,
                }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex gap-1.5 px-1">
        {buckets.map((b) => (
          <div
            key={b.rating}
            className="flex-1 text-center text-[10px] text-[#9398b8]"
          >
            {b.rating}
          </div>
        ))}
      </div>
    </div>
  );
};

export const PixelStreakCalendar: React.FC<{
  activeDays: Set<string>;
  timeZone: string;
  weeks?: number;
}> = ({ activeDays, timeZone, weeks = 16 }) => {
  const nowSec = Math.floor(Date.now() / 1000);
  const todayStr = formatDateInTz(nowSec, timeZone);
  const [y, m, d] = todayStr.split('-').map(Number);
  const todayUtc = new Date(Date.UTC(y, m - 1, d));
  const totalDays = weeks * 7;

  const cells: { dateStr: string; active: boolean }[] = [];
  for (let i = totalDays - 1; i >= 0; i--) {
    const dt = new Date(todayUtc.getTime() - i * 86400 * 1000);
    const dateStr = dt.toISOString().slice(0, 10);
    cells.push({ dateStr, active: activeDays.has(dateStr) });
  }

  // Group into columns of 7 days
  const columns: { dateStr: string; active: boolean }[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    columns.push(cells.slice(i, i + 7));
  }

  return (
    <div className="overflow-x-auto pb-1">
      <div className="inline-flex gap-1">
        {columns.map((col, ci) => (
          <div key={ci} className="flex flex-col gap-1">
            {col.map((cell) => (
              <div
                key={cell.dateStr}
                title={`${cell.dateStr}: ${cell.active ? 'Solved' : 'Rest'}`}
                className="h-3.5 w-3.5 border border-[#0d0f1a]"
                style={{
                  backgroundColor: cell.active ? '#5dff8f' : '#222640',
                }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-[#9398b8]">
        <span>Last {weeks} weeks ({timeZone})</span>
        <span className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 bg-[#222640]" /> Rest
          <span className="inline-block h-2.5 w-2.5 bg-[#5dff8f]" /> Active
        </span>
      </div>
    </div>
  );
};
