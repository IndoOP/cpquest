import React from 'react';

type Accent = 'default' | 'green' | 'amber' | 'cyan' | 'red';

interface PixelCardProps {
  title?: React.ReactNode;
  rightSlot?: React.ReactNode;
  accent?: Accent;
  className?: string;
  children: React.ReactNode;
}

const ACCENT_CLASS: Record<Accent, string> = {
  default: '',
  green: 'pixel-box-green',
  amber: 'pixel-box-amber',
  cyan: 'pixel-box-cyan',
  red: 'pixel-box-red',
};

export const PixelCard: React.FC<PixelCardProps> = ({
  title,
  rightSlot,
  accent = 'default',
  className = '',
  children,
}) => {
  return (
    <section className={`pixel-box ${ACCENT_CLASS[accent]} p-4 ${className}`}>
      {(title || rightSlot) && (
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2e3354] pb-2">
          {title && (
            <h2 className="font-pixel-heading text-xs leading-relaxed text-[#e8e6f0]">
              {title}
            </h2>
          )}
          {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
        </header>
      )}
      {children}
    </section>
  );
};
