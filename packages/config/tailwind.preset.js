// ============================================
// WEBFUDGE PLATFORM - TAILWIND PRESET
// Shared Tailwind configuration with brand colors
// ============================================

const plugin = require('tailwindcss/plugin');
const motionPlugin = require('./motion');
const { brandColors, brandGradients, brandShadows, minimalTokens: m } = require('./src/brand/colors');

/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      colors: {
        // Brand Colors
        brand: {
          primary: brandColors.primary,
          dark: brandColors.dark[900],
          light: brandColors.light[50],
          white: brandColors.white,
        },

        // Extended Palettes
        orange: brandColors.orange,
        yellow: brandColors.yellow,
        dark: brandColors.dark,
        light: brandColors.light,

        // Fudge Minimal UI tokens
        canvas: { DEFAULT: m.canvas, 2: m.canvas2 },
        ink: { DEFAULT: m.ink, 2: m.ink2, 3: m.ink3 },
        line: m.line,
        accent: { DEFAULT: m.accent, soft: m.accentSoft },
        sage: { DEFAULT: m.sage, soft: m.sage, ink: m.sageInk },
        sand: { soft: m.sandSoft, ink: m.sandInk },
        // sky and rose keep Tailwind's numeric shades; only soft/ink are added
        sky: { soft: m.skySoft, ink: m.skyInk },
        rose: { soft: m.roseSoft, ink: m.roseInk },
      },

      borderRadius: {
        card: m.radiusCard,
        ctl: m.radiusCtl,
        pill: m.radiusPill,
      },

      // Brand Gradients
      backgroundImage: {
        'gradient-brand': brandGradients.primary,
        'gradient-orange': brandGradients.orange,
        'gradient-sunset': brandGradients.sunset,
        'gradient-warm': brandGradients.warm,
        'gradient-dark': brandGradients.dark,
        'gradient-light': brandGradients.light,
        'gradient-vibrant': brandGradients.vibrant,
        'gradient-glass': brandGradients.glass,
        'gradient-glass-orange': brandGradients.glassOrange,
        hatch: m.hatch,
      },

      // Brand Shadows
      boxShadow: {
        'brand': brandShadows.brand,
        'brand-lg': brandShadows.brandLg,
        'brand-sm': brandShadows.brandSm,
        'dark': brandShadows.dark,
        'dark-lg': brandShadows.darkLg,
        'soft': brandShadows.soft,
        'card': m.shadowCard,
      },

      // Font Families — Host Grotesk for apps; Jura for landing (landing overrides in its tailwind)
      fontFamily: {
        sans: ['Host Grotesk', 'system-ui', 'sans-serif'],
        heading: ['Host Grotesk', 'system-ui', 'sans-serif'],
        jura: ['Jura', 'system-ui', 'sans-serif'],
        mono: ['Fira Code', 'monospace'],
      },
    },
  },
  plugins: [
    // FUDGE_CHECKBOX: one look for every checkbox in every app (raw <input type="checkbox"> and the shared
    // <Checkbox>): a soft rounded box that fills with the accent and shows a white tick.
    plugin(({ addBase, theme }) => {
      addBase({
        "input[type='checkbox']": {
          appearance: 'none',
          '-webkit-appearance': 'none',
          display: 'inline-block',
          flexShrink: '0',
          width: '18px',
          height: '18px',
          verticalAlign: 'middle',
          cursor: 'pointer',
          margin: '0',
          borderRadius: '6px',
          border: `1.5px solid ${theme('colors.ink.3')}`,
          backgroundColor: '#fff',
          backgroundRepeat: 'no-repeat',
          backgroundPosition: 'center',
          backgroundSize: '85% 85%',
          transition: 'background-color .15s ease, border-color .15s ease, box-shadow .15s ease',
        },
        "input[type='checkbox']:hover:not(:disabled):not(:checked):not(:indeterminate)": {
          borderColor: theme('colors.ink.2'),
        },
        "input[type='checkbox']:checked": {
          backgroundColor: theme('colors.accent.DEFAULT'),
          borderColor: theme('colors.accent.DEFAULT'),
          backgroundImage: "url(\"data:image/svg+xml,%3csvg viewBox='0 0 16 16' fill='none' xmlns='http://www.w3.org/2000/svg'%3e%3cpath d='M3.75 8.5l2.75 2.75 5.75-6.5' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/%3e%3c/svg%3e\")",
        },
        "input[type='checkbox']:indeterminate": {
          backgroundColor: theme('colors.accent.DEFAULT'),
          borderColor: theme('colors.accent.DEFAULT'),
          backgroundImage: "url(\"data:image/svg+xml,%3csvg viewBox='0 0 16 16' fill='none' xmlns='http://www.w3.org/2000/svg'%3e%3cpath d='M4 8h8' stroke='white' stroke-width='2' stroke-linecap='round'/%3e%3c/svg%3e\")",
        },
        "input[type='checkbox']:focus-visible": {
          outline: 'none',
          boxShadow: `0 0 0 3px ${theme('colors.accent.DEFAULT')}40`,
        },
        "input[type='checkbox']:disabled": {
          opacity: '0.5',
          cursor: 'not-allowed',
        },
      });
    }),
    // Code, ids and timers: a slashed zero, so 0 and O are never confused.
    plugin(({ addBase }) => {
      addBase({ 'code, kbd, pre, samp, .font-mono': { fontFeatureSettings: '"zero"' } });
    }),
    // FUDGE_MOTION: press feedback, page reveal, skeletons. After the checkbox plugin, whose tick it animates.
    motionPlugin,
  ],
};
