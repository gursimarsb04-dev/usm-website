import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        teal: { DEFAULT: '#235470', ink: '#16384C', soft: '#3E708F' },
        gold: { DEFAULT: '#F5D78C', deep: '#E3BC5A' },
        sand: '#FBF7EF',
        mist: '#E9F1F3',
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
      },
      maxWidth: { wrap: '72rem' },
    },
  },
  plugins: [],
};
export default config;
