import React from 'react';

interface SpriteProps {
  size?: number;
  className?: string;
}

export const FlameSprite: React.FC<SpriteProps & { active?: boolean }> = ({
  size = 20,
  active = true,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    className={`pixelated ${className}`}
    shapeRendering="crispEdges"
    aria-hidden="true"
  >
    {active ? (
      <>
        <rect x="7" y="1" width="2" height="2" fill="#ffc857" />
        <rect x="6" y="3" width="4" height="2" fill="#ffc857" />
        <rect x="4" y="5" width="8" height="3" fill="#ff8c42" />
        <rect x="3" y="8" width="10" height="4" fill="#ff5d73" />
        <rect x="5" y="12" width="6" height="2" fill="#ff5d73" />
        <rect x="6" y="7" width="4" height="4" fill="#ffc857" />
        <rect x="7" y="9" width="2" height="3" fill="#fff5b8" />
      </>
    ) : (
      <>
        <rect x="6" y="4" width="4" height="2" fill="#2e3354" />
        <rect x="4" y="6" width="8" height="6" fill="#2e3354" />
        <rect x="5" y="12" width="6" height="2" fill="#2e3354" />
      </>
    )}
  </svg>
);

export const SwordSprite: React.FC<SpriteProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    className={`pixelated ${className}`}
    shapeRendering="crispEdges"
    aria-hidden="true"
  >
    <rect x="12" y="2" width="2" height="2" fill="#4cc9f0" />
    <rect x="10" y="4" width="2" height="2" fill="#4cc9f0" />
    <rect x="8" y="6" width="2" height="2" fill="#e8e6f0" />
    <rect x="6" y="8" width="2" height="2" fill="#e8e6f0" />
    <rect x="4" y="8" width="2" height="2" fill="#ffc857" />
    <rect x="6" y="10" width="2" height="2" fill="#ffc857" />
    <rect x="4" y="10" width="2" height="2" fill="#8d6e63" />
    <rect x="2" y="12" width="2" height="2" fill="#ffc857" />
  </svg>
);

export const TrophySprite: React.FC<SpriteProps> = ({ size = 20, className = '' }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 16 16"
    className={`pixelated ${className}`}
    shapeRendering="crispEdges"
    aria-hidden="true"
  >
    <rect x="4" y="2" width="8" height="5" fill="#ffc857" />
    <rect x="2" y="3" width="2" height="3" fill="#ffc857" />
    <rect x="12" y="3" width="2" height="3" fill="#ffc857" />
    <rect x="5" y="7" width="6" height="2" fill="#e0a82e" />
    <rect x="7" y="9" width="2" height="3" fill="#e0a82e" />
    <rect x="4" y="12" width="8" height="2" fill="#ffc857" />
  </svg>
);

export const PixelSpinner: React.FC<{ label?: string }> = ({
  label = 'Loading save file…',
}) => (
  <div className="flex flex-col items-center justify-center gap-3 py-8">
    <svg
      width="32"
      height="32"
      viewBox="0 0 16 16"
      className="pixelated pixel-spin"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="6" y="1" width="4" height="3" fill="#5dff8f" />
      <rect x="12" y="6" width="3" height="4" fill="#4cc9f0" />
      <rect x="6" y="12" width="4" height="3" fill="#ffc857" />
      <rect x="1" y="6" width="3" height="4" fill="#2e3354" />
    </svg>
    <span className="font-pixel-heading text-[10px] text-[#9398b8]">{label}</span>
  </div>
);

export const PixelCheckbox: React.FC<{
  checked: boolean;
  onChange?: () => void;
  disabled?: boolean;
  label?: string;
}> = ({ checked, onChange, disabled = false, label }) => (
  <button
    type="button"
    role="checkbox"
    aria-checked={checked}
    aria-label={label ?? 'Mark quest complete'}
    disabled={disabled}
    onClick={onChange}
    className={`flex h-7 w-7 shrink-0 items-center justify-center border-2 transition-colors ${
      checked
        ? 'border-[#5dff8f] bg-[#133824] text-[#5dff8f]'
        : 'border-[#2e3354] bg-[#0d0f1a] text-transparent hover:border-[#4cc9f0]'
    } ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}
  >
    {checked && (
      <svg
        width="16"
        height="16"
        viewBox="0 0 12 12"
        className="pixelated"
        shapeRendering="crispEdges"
      >
        <rect x="2" y="6" width="2" height="2" fill="#5dff8f" />
        <rect x="4" y="8" width="2" height="2" fill="#5dff8f" />
        <rect x="6" y="6" width="2" height="2" fill="#5dff8f" />
        <rect x="8" y="4" width="2" height="2" fill="#5dff8f" />
      </svg>
    )}
  </button>
);
