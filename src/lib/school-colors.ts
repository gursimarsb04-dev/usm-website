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
  // Official school palettes. Schools whose official hex values could not be
  // confirmed (CSU Fullerton, CSU Stanislaus, NJIT, Columbia, Princeton, De Anza) use USM colors.
  cmu: { primary: '#C41230', secondary: '#E0E0E0', onPrimary: '#FFFFFF', onSecondary: '#C41230', source: 'https://www.cmu.edu/brand/brand-guidelines/visual-identity/colors.html' },
  usf: { primary: '#00543C', secondary: '#FDBB30', onPrimary: '#FFFFFF', onSecondary: '#00543C', source: 'https://myusf.usfca.edu/node/137041' },
  csusm: { primary: '#002E5A', secondary: '#00AEEF', onPrimary: '#FFFFFF', onSecondary: '#002E5A', source: 'https://www.csusm.edu/communications/brand-hub/colors.html' },
  ucdavis: { primary: '#022851', secondary: '#FFBF00', onPrimary: '#FFFFFF', onSecondary: '#022851', source: 'https://communicationsguide.ucdavis.edu/brand-guide/colors' },
  ucsc: { primary: '#003C6C', secondary: '#FDC700', onPrimary: '#FFFFFF', onSecondary: '#003C6C', source: 'https://communications.ucsc.edu/brand-overview/inspiring-change/campaign-toolkit' },
  ucr: { primary: '#003DA5', secondary: '#FFB81C', onPrimary: '#FFFFFF', onSecondary: '#003DA5', source: 'https://brand.ucr.edu/visual-identity' },
  ucsb: { primary: '#003660', secondary: '#FEBC11', onPrimary: '#FFFFFF', onSecondary: '#003660', source: 'https://brand.ucsb.edu/visual-identity/color' },
  usc: { primary: '#990000', secondary: '#FFCC00', onPrimary: '#FFFFFF', onSecondary: '#990000', source: 'https://identity.usc.edu/color/' },
  sjsu: { primary: '#0055A2', secondary: '#E5A823', onPrimary: '#FFFFFF', onSecondary: '#0055A2', source: 'https://www.sjsu.edu/communications/brand/visual-style/color/' },
  santaclara: { primary: '#862633', secondary: '#FFFFFF', onPrimary: '#FFFFFF', onSecondary: '#862633', source: 'https://www.scu.edu/umc/brand/colors/' },
  csulb: { primary: '#000000', secondary: '#EBA91B', onPrimary: '#FFFFFF', onSecondary: '#000000', source: 'https://www.csulb.edu/college-of-business/office-of-the-dean/branding' },
  cornell: { primary: '#B31B1B', secondary: '#FFFFFF', onPrimary: '#FFFFFF', onSecondary: '#B31B1B', source: 'https://brand.ilr.cornell.edu/our-visual-style/color' },
  'rutgers-nb': { primary: '#CC0033', secondary: '#FFFFFF', onPrimary: '#FFFFFF', onSecondary: '#CC0033', source: 'https://communications.rutgers.edu/sites/default/files/VIS_Quick_Guide.pdf' },
  purdue: { primary: '#000000', secondary: '#CFB991', onPrimary: '#FFFFFF', onSecondary: '#000000', source: 'https://marcom.purdue.edu/our-brand/visual-identity' },
  uiuc: { primary: '#13294B', secondary: '#FF5F05', onPrimary: '#FFFFFF', onSecondary: '#13294B', source: 'https://brand.illinois.edu/visual-identity/color' },
  umd: { primary: '#E21833', secondary: '#FFD200', onPrimary: '#FFFFFF', onSecondary: '#000000', source: 'https://brand.umd.edu/colors' },
  'ut-dallas': { primary: '#154734', secondary: '#E87500', onPrimary: '#FFFFFF', onSecondary: '#154734', source: 'https://brand.utdallas.edu/logos-visual-identity/color-palette' },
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
