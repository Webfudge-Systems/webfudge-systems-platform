// ============================================
// FUDGE_MOTION: the one place that defines how every Fudge OS app moves.
// Loaded by tailwind.preset.js, so raw markup and shared components in all apps pick it up.
//
// Rules: quick (under ~300ms), ease-out, only opacity / transform / scale / filter, and never a
// lasting transform (animations fill `backwards` only, so menus and fixed dialogs inside an
// animated block are positioned normally as soon as it settles).
// ============================================

const plugin = require('tailwindcss/plugin');

const EASE = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** Page blocks: children of a page root inside <main data-stage>. The page header opts out with data-stage-skip. */
const BLOCK = '[data-stage] > :not(.fixed) > :not(.fixed):not([role="dialog"]):not([data-stage-skip])';
const GRID_CELL = `${BLOCK}.grid > *`;
const enter = (name, ms) => `${name} ${ms}ms ${EASE} backwards`;
/** Same, but waits for its turn: the delay is set by the [data-entering] rules below. */
const enterInTurn = (name, ms) => `${name} ${ms}ms ${EASE} var(--fudge-delay, 0ms) backwards`;

/** nth-child delays, capped so a long page never keeps people waiting. */
const stagger = (selector, variable, count) =>
  Object.fromEntries(
    Array.from({ length: count }, (_, i) => [
      `${selector}:nth-child(${i === count - 1 ? `n + ${i + 1}` : i + 1})`,
      { [variable]: String(i) },
    ])
  );

const motionPlugin = plugin(
  ({ addBase, theme }) => {
    const accent = theme('colors.accent.DEFAULT');

    addBase({
      '@keyframes fudge-rise': {
        from: { opacity: '0', transform: 'translateY(var(--fudge-rise, 8px))', filter: 'blur(var(--fudge-blur, 3px))' },
      },
      '@keyframes fudge-fade': { from: { opacity: '0' } },
      '@keyframes fudge-pop': { from: { opacity: '0', transform: 'scale(0.96)' } },
      '@keyframes fudge-panel': { from: { opacity: '0', transform: 'translateX(24px)' } },
      '@keyframes fudge-leave': { to: { opacity: '0', transform: 'scale(0.98)' } },
      '@keyframes fudge-grow-x': { from: { transform: 'scaleX(0)' } },
      '@keyframes fudge-grow-y': { from: { transform: 'scaleY(0)' } },
      '@keyframes fudge-draw': { from: { clipPath: 'inset(0 100% 0 0)' }, to: { clipPath: 'inset(0 0 0 0)' } },
      '@keyframes fudge-line': { from: { strokeDashoffset: '1' }, to: { strokeDashoffset: '0' } },
      '@keyframes fudge-flow': { to: { strokeDashoffset: '-56' } },
      '@keyframes fudge-shimmer': { to: { transform: 'translateX(100%)' } },
      '@keyframes fudge-spin': { to: { transform: 'rotate(360deg)' } },
      '@keyframes fudge-progress': { from: { transform: 'scaleX(0)' }, to: { transform: 'scaleX(0.9)' } },

      // Press feedback. `scale` is its own property, so it never fights a button's own transform.
      'button, [role="button"], .fudge-press': { transition: `scale 150ms ${EASE}` },
      'button:not(:disabled):not([data-no-press]):active, .fudge-press:active': { scale: '0.97' },
      // The same amount looks far bigger on a full-width row, so those barely move.
      'button.w-full:not(:disabled):not([data-no-press]):active, .fudge-press.w-full:active': { scale: '0.985' },
      '[role="option"]:active': { scale: 'none !important' },

      // Checkbox: the tick grows into place.
      "input[type='checkbox']": {
        transition: `background-color .15s ease, border-color .15s ease, box-shadow .15s ease, background-size .2s ${EASE}, scale .15s ${EASE}`,
        backgroundSize: '30% 30%',
      },
      "input[type='checkbox']:checked, input[type='checkbox']:indeterminate": { backgroundSize: '85% 85%' },
      "input[type='checkbox']:active:not(:disabled)": { scale: '0.88' },

      // Page reveal: blocks arrive one after another; a grid block (KPI row) deals its cards instead.
      [`${BLOCK}:not(.grid)`]: { animation: enterInTurn('fudge-rise', 320) },
      [GRID_CELL]: { animation: enterInTurn('fudge-rise', 320) },
      ...stagger(BLOCK, '--fudge-block', 6),
      ...stagger(GRID_CELL, '--fudge-cell', 8),
      // Delays apply only while a page (or a skeleton's content) is arriving. A panel the user opens later is instant.
      [`[data-stage][data-entering] > :not(.fixed) > *`]: {
        '--fudge-delay': 'calc(var(--fudge-block, 0) * 45ms)',
      },
      [`[data-stage][data-entering] > :not(.fixed) > .grid > *`]: {
        '--fudge-delay': 'calc(var(--fudge-block, 0) * 45ms + var(--fudge-cell, 0) * 40ms)',
      },

      // Table rows and other lists: `--i` is the row index.
      '.fudge-rows > *': { '--fudge-delay': '0ms', animation: enterInTurn('fudge-rise', 280), '--fudge-rise': '6px' },
      '.fudge-rows[data-entering] > *': { '--fudge-delay': 'calc(var(--i, 0) * 28ms)' },

      '.fudge-rise': { animation: enter('fudge-rise', 280) },
      '.fudge-fade': { animation: enter('fudge-fade', 180) },
      '.fudge-pop': { animation: enter('fudge-pop', 160) },
      '.fudge-panel': { animation: enter('fudge-panel', 260) },
      '.fudge-leave': { animation: `fudge-leave 130ms ${EASE} forwards`, pointerEvents: 'none' },
      '.fudge-grow-x': { animation: enter('fudge-grow-x', 600), transformOrigin: 'left' },
      '.fudge-grow-y': { animation: enter('fudge-grow-y', 500), transformOrigin: 'bottom', transformBox: 'fill-box' },
      '.fudge-draw': { animation: `fudge-draw 800ms ${EASE} backwards` },
      // Flow builder lines (SVG paths): a new line draws itself once; dashes travel along a line that is in use.
      '.fudge-line': { strokeDasharray: '1 1', animation: `fudge-line 420ms ${EASE} backwards` },
      '.fudge-flow': { strokeDasharray: '6 22', animation: 'fudge-flow 1.8s linear infinite' },
      '.fudge-char': { display: 'inline-block', whiteSpace: 'pre', animation: enter('fudge-rise', 360), '--fudge-rise': '0.35em' },

      // Loading: one spinner and one shimmer for every app.
      '.fudge-spin': { animation: 'fudge-spin 650ms linear infinite' },
      '.fudge-skeleton': {
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: theme('colors.canvas.2'),
      },
      '.fudge-skeleton::after': {
        content: '""',
        position: 'absolute',
        inset: '0',
        transform: 'translateX(-100%)',
        background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.65), transparent)',
        animation: 'fudge-shimmer 1.4s ease-in-out infinite',
      },
      // Fast responses never flash a skeleton: it only becomes visible after a short wait.
      '.fudge-loading': { animation: `fudge-fade 200ms ${EASE} var(--fudge-wait, 90ms) backwards` },
      // The app outline is already on screen: the page's own outline takes over without fading in again.
      // (A negative delay starts each animation already finished, so there is not even one empty frame.)
      '[data-stage][data-handover]': { '--fudge-delay': '-1s', '--fudge-wait': '-1s' },

      '.fudge-route-bar': {
        position: 'fixed',
        inset: '0 0 auto 0',
        height: '2px',
        zIndex: '100000',
        pointerEvents: 'none',
        transformOrigin: 'left',
        backgroundColor: accent,
        opacity: '0',
        transition: 'opacity 200ms ease 60ms',
      },
      '.fudge-route-bar[data-active]': {
        opacity: '1',
        transitionDelay: '120ms',
        animation: 'fudge-progress 6s cubic-bezier(0.1, 0.7, 0.1, 1) forwards',
      },

      // Reduced motion: keep the fades, drop all movement.
      '@media (prefers-reduced-motion: reduce)': {
        '*, *::before, *::after': { '--fudge-rise': '0px !important', '--fudge-blur': '0px !important' },
        'button:active, .fudge-press:active, input:active': { scale: 'none !important' },
        '.fudge-pop, .fudge-panel': { animationName: 'fudge-fade' },
        '.fudge-grow-x, .fudge-grow-y, .fudge-draw': { animation: 'none' },
        '.fudge-line': { animation: 'none' },
        '.fudge-flow': { display: 'none' },
        '.fudge-skeleton::after': { animation: 'none' },
        '.fudge-spin': { animationDuration: '1.6s' },
      },
      '@media print': {
        '[data-stage] *': { animation: 'none !important' },
      },
    });
  },
  {
    theme: {
      extend: {
        // Tailwind's colour transitions also carry the press `scale`, so existing buttons ease instead of snapping.
        transitionProperty: {
          colors: 'color, background-color, border-color, text-decoration-color, fill, stroke, scale',
          DEFAULT:
            'color, background-color, border-color, text-decoration-color, fill, stroke, opacity, box-shadow, transform, filter, backdrop-filter, scale',
        },
      },
    },
  }
);

module.exports = motionPlugin;
