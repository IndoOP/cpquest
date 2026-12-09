import React from 'react';

type BadgeTone = 'neutral' | 'green' | 'amber' | 'cyan' | 'red' | 'purple';

interface PixelBadgeProps {
  tone?: BadgeTone;
  children: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[#222640] text-[#e8e6f0] border-[#2e3354]',
  green: 'bg-[#133824] text-[#5dff8f] border-[#5dff8f]',
  amber: 'bg-[#3d2d0d] text-[#ffc857] border-[#ffc857]',
  cyan: 'bg-[#103445] text-[#4cc9f0] border-[#4cc9f0]',
  red: 'bg-[#3d121b] text-[#ff5d73] border-[#ff5d73]',
  purple: 'bg-[#271b45] text-[#b388ff] border-[#b388ff]',
};

export const PixelBadge: React.FC<PixelBadgeProps> = ({
  tone = 'neutral',
  children,
  className = '',
}) => {
  return (
    <span
      className={`inline-flex items-center gap-1 border-2 px-2 py-0.5 text-[11px] font-bold leading-tight ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
};
