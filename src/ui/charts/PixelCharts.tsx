import React from 'react';
import type { RatingBucket } from '../../domain/analytics';
import { formatDateInTz } from '../../domain/normalize';

export const PixelHistogram: React.FC<{
  buckets: RatingBucket[];
  skillLevel?: number;
  onSelectRating?: (rating: number) => void;
}> = ({ buckets, skillLevel, onSelectRating }) => {
  if (buckets.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-[#a8aed0]">
        No problems recorded yet.
      </p>
    );
  }

  const maxCount = Math.max(1, ...buckets.map((b) => b.count));
  const chartHeight = 140;
  const topPad = 20;
  const bottomPad = 24;
  const barWidth = 28;
  const gap = 8;
  const totalWidth = Math.max(260, buckets.length * (barWidth + gap) + gap);

  // Compute skillLevel marker X position if within range
  let markerX: number | null = null;
  if (skillLevel !== undefined && buckets.length > 0) {
    const minR = buckets[0].rating;
    const step = buckets.length > 1 ? buckets[1].rating - buckets[0].rating : 200;
    const maxR = buckets[buckets.length - 1].rating + step;
    if (skillLevel >= minR && skillLevel <= maxR) {
      const frac = (skillLevel - minR) / (maxR - minR);
      markerX = gap + frac * (buckets.length * (barWidth + gap) - gap);
    }
  }

  return (
    <div className="overflow-x-auto">
      <svg
        width="100%"
        viewBox={`0 0 ${totalWidth} ${chartHeight + topPad + bottomPad}`}
        className="pixelated block min-w-[260px]"
        role="img"
        aria-label="Problem rating histogram"
      >
        {/* Baseline */}
        <line
          x1={0}
          y1={topPad + chartHeight}
          x2={totalWidth}
          y2={topPad + chartHeight}
          stroke="#2e3354"
          strokeWidth={2}
        />

        {buckets.map((b, idx) => {
          const barHeight = Math.max(4, Math.round((b.count / maxCount) * chartHeight));
          const x = gap + idx * (barWidth + gap);
          const y = topPad + chartHeight - barHeight;
          const barColor =
            b.rating >= 2100
              ? '#ffc857'
              : b.rating >= 1600
                ? '#4cc9f0'
                : b.rating >= 1200
                  ? '#5dff8f'
                  : '#9398b8';

          return (
            <g
              key={b.rating}
              onClick={() => onSelectRating?.(b.rating)}
              className={onSelectRating ? 'cursor-pointer' : undefined}
            >
              <title>{`${b.rating}: ${b.count} problems (click to practice)`}</title>
              <text
                x={x + barWidth / 2}
                y={y - 5}
                textAnchor="middle"
                fill="#e8e6f0"
                fontSize="10"
                fontFamily="Silkscreen, monospace"
              >
                {b.count}
              </text>
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                fill={barColor}
                stroke="#0d0f1a"
                strokeWidth={2}
              />
              <text
                x={x + barWidth / 2}
                y={topPad + chartHeight + 15}
                textAnchor="middle"
                fill="#a8aed0"
                fontSize="9"
                fontFamily="Silkscreen, monospace"
              >
                {b.rating}
              </text>
            </g>
          );
        })}

        {markerX !== null && (
          <g>
            <line
              x1={markerX}
              y1={topPad - 4}
              x2={markerX}
              y2={topPad + chartHeight}
              stroke="#ff5d73"
              strokeWidth={2}
              strokeDasharray="4 3"
            />
            <text
              x={markerX}
              y={11}
              textAnchor="middle"
              fill="#ff5d73"
              fontSize="9"
              fontFamily="Silkscreen, monospace"
            >
              LVL {skillLevel}
            </text>
          </g>
        )}
      </svg>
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
