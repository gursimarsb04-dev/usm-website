// School colors for chapter mini-sites, keyed by chapter slug.
// Use each school's official brand palette and note the source.
// Applied as CSS variables by ChapterMinisite; chapters without an entry
// fall back to USM teal and gold.

export type SchoolColors = {
  /** Dark brand color: hero background, headings, primary buttons. */
  primary: string;
  /** Light accent: highlights, badges, buttons on the dark hero. */
  secondary: string;
  /** Text color that reads on `primary`. */
  onPrimary: string;
  /** Text color that reads on `secondary`. */
  onSecondary: string;
  source?: string;
};

export const USM_COLORS: SchoolColors = {
  primary: '#235470',
  secondary: '#F5D78C',
  onPrimary: '#FFFFFF',
  onSecondary: '#16384C',
};

export const schoolColors: Record<string, SchoolColors> = {
  // Berkeley Blue and California Gold.
  berkeley: {
    primary: '#002676',
    secondary: '#FDB515',
    onPrimary: '#FFFFFF',
    onSecondary: '#002676',
    source: 'https://brand.berkeley.edu/visual-identity/colors',
  },
  // GW Blue (Pantone 302) and GW Buff (Pantone 7502).
  gwu: {
    primary: '#033C5A',
    secondary: '#D6BF91',
    onPrimary: '#FFFFFF',
    onSecondary: '#033C5A',
    source: 'https://communications.gwu.edu/node/1251',
  },
};

export function colorsFor(slug: string): SchoolColors {
  return schoolColors[slug] ?? USM_COLORS;
}
