import React from 'react';

interface XPBarProps {
  value: number;
  max: number;
  label?: string;
  color?: 'green' | 'amber' | 'cyan' | 'red';
  segments?: number;
}

const COLOR_MAP = {
  green: '#5dff8f',
  amber: '#ffc857',
  cyan: '#4cc9f0',
  red: '#ff5d73',
};

export const XPBar: React.FC<XPBarProps> = ({
  value,
  max,
  label,
  color = 'amber',
  segments = 16,
}) => {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const filled = Math.round(pct * segments);

  return (
    <div className="w-full">
      {label && (
        <div className="mb-1 flex items-center justify-between text-[11px] text-[#9398b8]">
          <span>{label}</span>
          <span className="text-[#e8e6f0]">
            {value} / {max}
          </span>
        </div>
      )}
      <div
        className="grid gap-1 border-2 border-[#2e3354] bg-[#0d0f1a] p-1"
        style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={max}
      >
        {Array.from({ length: segments }).map((_, i) => (
          <div
            key={i}
            className="h-3"
            style={{
              backgroundColor: i < filled ? COLOR_MAP[color] : '#171a2b',
            }}
          />
        ))}
      </div>
    </div>
  );
};
