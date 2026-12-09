import React from 'react';

type ButtonVariant = 'default' | 'primary' | 'amber' | 'cyan' | 'danger' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface PixelButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_STYLES: Record<ButtonVariant, React.CSSProperties> = {
  default: {
    ['--btn-bg' as string]: '#222640',
    ['--btn-fg' as string]: '#e8e6f0',
    ['--b' as string]: '#2e3354',
  },
  primary: {
    ['--btn-bg' as string]: '#205c3b',
    ['--btn-fg' as string]: '#5dff8f',
    ['--b' as string]: '#5dff8f',
  },
  amber: {
    ['--btn-bg' as string]: '#5c4314',
    ['--btn-fg' as string]: '#ffc857',
    ['--b' as string]: '#ffc857',
  },
  cyan: {
    ['--btn-bg' as string]: '#16485e',
    ['--btn-fg' as string]: '#4cc9f0',
    ['--b' as string]: '#4cc9f0',
  },
  danger: {
    ['--btn-bg' as string]: '#5c1a27',
    ['--btn-fg' as string]: '#ff5d73',
    ['--b' as string]: '#ff5d73',
  },
  ghost: {
    ['--btn-bg' as string]: '#171a2b',
    ['--btn-fg' as string]: '#9398b8',
    ['--b' as string]: '#2e3354',
  },
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'px-2.5 py-1.5 text-[9px]',
  md: 'px-4 py-2 text-[10px]',
  lg: 'px-5 py-3 text-[11px]',
};

export const PixelButton: React.FC<PixelButtonProps> = ({
  variant = 'default',
  size = 'md',
  className = '',
  style,
  children,
  ...rest
}) => {
  return (
    <button
      className={`pixel-btn ${SIZE_CLASSES[size]} ${className}`}
      style={{ ...VARIANT_STYLES[variant], ...style }}
      {...rest}
    >
      {children}
    </button>
  );
};
