// ============================================
// WEBFUDGE PLATFORM - TAILWIND PRESET
// Shared Tailwind configuration with brand colors
// ============================================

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
};
