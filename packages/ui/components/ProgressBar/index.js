'use client';

const TONES = {
  accent: 'bg-accent',
  success: 'bg-sage-ink/60',
  warning: 'bg-sand-ink/60',
  danger: 'bg-rose-ink/60',
};

/**
 * ProgressBar — generic percentage progress bar.
 *
 * Props:
 *   value     – number 0–100 (default 0)
 *   label     – boolean  show the % label below the bar (default true)
 *   size      – 'sm' | 'md'  controls bar height (default 'md')
 *   tone      – 'accent' (default) | 'success' | 'warning' | 'danger'  bar colour
 *   className – additional wrapper classes
 */
export function ProgressBar({ value = 0, label = true, size = 'md', tone = 'accent', className = '', ...props }) {
  const progress = Math.max(0, Math.min(100, Number(value) || 0));
  const height = size === 'sm' ? 'h-1.5' : 'h-2.5';

  return (
    <div className={`min-w-[120px] ${className}`}>
      <div className={`overflow-hidden rounded-full bg-canvas-2 ${height}`} role="progressbar" {...props} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={`fudge-grow-x h-full rounded-full transition-[width] duration-500 ${TONES[tone] || TONES.accent}`}
          style={{ width: `${progress}%` }}
        />
      </div>
      {label ? <div className="mt-2 text-xs font-medium text-ink-2">{progress}%</div> : null}
    </div>
  );
}

export default ProgressBar;
