import type { Config } from 'tailwindcss';

// Design tokens: see DESIGN.md §2. The legacy names (teal, gold, sand, mist)
// are kept as aliases of the new tokens so every existing class re-themes the
// main site, the chapter minisites and the portal in one place.
const navy = { DEFAULT: '#0A2A47', deep: '#06192C', hover: '#163C61' };
const brand = { DEFAULT: '#0076CF', hover: '#005A9E', tint: '#EAF2FA' };
const accent = { DEFAULT: '#FFCC24', hover: '#FFD54F', deep: '#E6B400' };

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy,
        brand,
        accent,
        ink: '#1B2430',
        muted: { DEFAULT: '#5A6573', 'on-navy': '#C9D6E3' },
        cream: '#FBF7EE',
        stone: '#F6F5F1',
        rule: { DEFAULT: '#E3E2DE', warm: '#DCD5C2' },

        // Legacy aliases (DESIGN.md §8).
        teal: { DEFAULT: navy.DEFAULT, ink: navy.deep, soft: brand.DEFAULT },
        gold: { DEFAULT: accent.DEFAULT, deep: accent.deep },
        sand: '#FBF7EE',
        mist: brand.tint,

        // Per-chapter school colors (set as RGB channels by ChapterMinisite).
        sc: {
          primary: 'rgb(var(--sc-primary) / <alpha-value>)',
          secondary: 'rgb(var(--sc-secondary) / <alpha-value>)',
          'on-primary': 'rgb(var(--sc-on-primary) / <alpha-value>)',
          'on-secondary': 'rgb(var(--sc-on-secondary) / <alpha-value>)',
        },
      },
      fontFamily: {
        display: ['var(--font-display)', 'sans-serif'],
        body: ['var(--font-body)', 'sans-serif'],
        serif: ['var(--font-serif)', 'Georgia', 'serif'],
      },
      maxWidth: { wrap: '75rem' },
      borderRadius: { btn: '4px', panel: '6px' },
      transitionTimingFunction: { out: 'cubic-bezier(.16,1,.3,1)' },
    },
  },
  plugins: [],
};
export default config;
