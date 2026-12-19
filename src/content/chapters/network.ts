// Chapter facts from the USM Second Brain (Notion: Chapters (SSAs) and Events
// databases), pulled 2026-12-17 for chapters marked Active (2025-26 form).
// Public-safe fields only: member size as reported on the SSA Network form,
// the first year on the form, and events with public outcomes. No names,
// contacts, budgets or internal notes. Founding years come from verified
// Instagram bios (ssa-instagram.ts, confidence high); albums come from the USM
// Photo Library and only when the album is the chapter's own event.
import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';

type NetworkRow = {
  /** Member size as written on the form ("15-50", "85"). */
  size?: string;
  /** First school year on the SSA Network form. */
  firstYear: number;
  /** Headline stat from a real event, if any. */
  eventStat?: { value: string; label: string };
  pillars?: ChapterMinisiteContent['pillars'];
  pastEvents?: ChapterMinisiteContent['pastEvents'];
  /** Year the chapter was founded, from its verified Instagram bio. */
  founded?: number;
  /** Dated milestones after joining the network (events from Notion). */
  milestones?: { year: string; text: string }[];
  /** The chapter's own albums in the USM Photo Library (Notion), linked to Flickr. */
  albums?: ChapterMinisiteContent['albums'];
  /** Photos from those albums, reviewed before adding. */
  photos?: ChapterMinisiteContent['photos'];
  coverImage?: string;
};

export const NETWORK: Record<string, NetworkRow> = {
  cmu: { size: '30', firstYear: 2025 },
  usf: { size: '15', firstYear: 2022 },
  csusm: { firstYear: 2024 },
  deanza: { size: '15-50', firstYear: 2025 },
  princeton: { firstYear: 2025 },
  columbia: { size: '15-50', firstYear: 2024 },
  cornell: { size: '25', firstYear: 2025 },
  csufullerton: { size: '15', firstYear: 2022 },
  csulb: { firstYear: 2024 },
  stanstate: { size: '10', firstYear: 2024 },
  njit: { size: '8', firstYear: 2024 },
  purdue: {
    size: '85',
    firstYear: 2024,
    founded: 2020,
    milestones: [{ year: '2025', text: 'Hosted the first Midwest Conference with USM: 85 attendees and four speakers.' }],
    albums: [{ title: 'Midwest Conference 2025', count: 230, href: 'https://www.flickr.com/photos/145059704@N07/albums/72177720333634512', cover: 'https://live.staticflickr.com/65535/55268872024_c4f755a403.jpg' }],
    coverImage: 'https://live.staticflickr.com/65535/55268872024_c4f755a403_b.jpg',
    photos: [
      { src: 'https://live.staticflickr.com/65535/55268872024_c4f755a403_c.jpg', alt: 'Purdue SSA members outside on campus at the Midwest Conference', caption: 'Midwest Conference 2025' },
      { src: 'https://live.staticflickr.com/65535/55268637301_69640ab14f_c.jpg', alt: 'Students talking around tables in a breakout session', caption: 'Midwest Conference 2025' },
      { src: 'https://live.staticflickr.com/65535/55268776133_fb85b7b0ea_c.jpg', alt: 'Conference attendees gathered at the front of a classroom', caption: 'Midwest Conference 2025' },
    ],
    eventStat: { value: '85', label: 'at the Midwest conference' },
    pillars: [
      { pillar: 'community', title: 'Sangat', body: 'Hosted the Indiana (Midwest) Conference: 85 attendees and four speakers.' },
    ],
    pastEvents: [{ title: 'Indiana Conference (Midwest)', when: 'Nov 15, 2025', note: '85 attendees · 4 speakers' }],
  },
  'rutgers-nb': {
    size: '100',
    firstYear: 2024,
    milestones: [{ year: '2025', text: 'Hosted “Bhai Khalra’s Legacy, Our Responsibility” with USM: 110 attendees and four speakers.' }],
    albums: [{ title: 'Bhai Khalra’s Legacy, Our Responsibility', count: 120, href: 'https://www.flickr.com/photos/145059704@N07/albums/72177720329591279', cover: 'https://live.staticflickr.com/65535/54843841393_a0cabda135.jpg' }],
    coverImage: 'https://live.staticflickr.com/65535/54843835453_f5713f8d18_b.jpg',
    photos: [
      { src: 'https://live.staticflickr.com/65535/54843835453_f5713f8d18_c.jpg', alt: 'A packed room listening to a speaker at the Khalra event', caption: 'Bhai Khalra’s Legacy, 2025' },
      { src: 'https://live.staticflickr.com/65535/54843910590_d807dc1262_c.jpg', alt: 'A speaker addressing students at the Khalra event', caption: 'Bhai Khalra’s Legacy, 2025' },
    ],
    eventStat: { value: '110', label: 'at the Khalra event' },
    pillars: [
      { pillar: 'community', title: 'Remember & reflect', body: 'Hosted the Khalra event with USM: 110 attendees and four speakers.' },
    ],
    pastEvents: [{ title: 'Khalra Event', when: 'Sep 19, 2025', note: '110 attendees · 4 speakers · with USM' }],
  },
  sjsu: { size: '80', firstYear: 2025 },
  santaclara: { size: '15', firstYear: 2024 },
  ucdavis: {
    size: '50-100',
    firstYear: 2022,
    milestones: [{ year: '2025', text: 'Ran a fall Sikhi course that drew 250 attendees, and hosted Salok Mahala 9 workshops with USM.' }],
    eventStat: { value: '250', label: 'at the fall Sikhi course' },
    pillars: [
      {
        pillar: 'sikhi',
        title: 'Sikhi',
        body: 'A fall Sikhi course with 10 speakers and 250 attendees, plus Salok Mahala 9 workshops with USM.',
      },
    ],
    pastEvents: [
      { title: 'Sikhi course', when: 'Fall 2025', note: '250 attendees · 10 speakers' },
      { title: 'Salok Mahala 9 workshops', when: 'Oct 4–5, 2025', note: 'With USM · 3 speakers', href: '/programs/salok-mahala-9' },
    ],
  },
  ucr: {
    size: '30',
    firstYear: 2024,
    milestones: [{ year: '2026', text: 'Hosted a Salok Mahala 9 workshop that brought together three SSAs.' }],
    pillars: [
      { pillar: 'sikhi', title: 'Sikhi', body: 'Hosted a Salok Mahala 9 workshop that brought together three SSAs.' },
    ],
    pastEvents: [{ title: 'Salok Mahala 9 workshop', when: 'May 2026', note: '20 attendees from 3 SSAs', href: '/programs/salok-mahala-9' }],
  },
  ucsb: {
    size: '45',
    firstYear: 2023,
    founded: 2016,
    milestones: [{ year: '2026', text: 'Ran a campus langar: 20 sevadaars served 250 people.' }],
    eventStat: { value: '250', label: 'served at langar' },
    pillars: [
      { pillar: 'community', title: 'Seva', body: 'Ran a campus langar: 20 sevadaars served 250 people.' },
    ],
    pastEvents: [{ title: 'UCSB Langar', when: 'April 2026', note: '250 people served · 20 sevadaars' }],
  },
  ucsc: { size: '15-50', firstYear: 2022 },
  uiuc: { size: '15-50', firstYear: 2025 },
  umd: { size: '35', firstYear: 2025 },
  usc: {
    size: '15-50',
    firstYear: 2023,
    milestones: [{ year: '2026', text: 'Host campus for USM’s Annual Conference, Jugo Jug Atal.' }],
    pillars: [
      { pillar: 'community', title: 'Sangat', body: 'Host campus for USM’s 2026 Annual Conference, Jugo Jug Atal.' },
    ],
    pastEvents: [{ title: 'USM Annual Conference: Jugo Jug Atal', when: 'Nov 6–8, 2026', note: 'Hosted at USC', href: '/programs/national-conference' }],
  },
  'ut-dallas': {
    size: '15-50',
    firstYear: 2023,
    milestones: [{ year: '2026', text: 'Hosted a Sikh Success Panel with USM for 30 students.' }],
    eventStat: { value: '30', label: 'at the Sikh Success Panel' },
    pillars: [
      { pillar: 'professional', title: 'Careers', body: 'Hosted a Sikh Success Panel with USM: 30 students heard from Sikh professionals.' },
    ],
    pastEvents: [{ title: 'Sikh Success Panel', when: 'Feb 28, 2026', note: '30 attendees · with USM' }],
  },
};

/** "15-50" -> "15–50"; drops sizes that don't read as a member count. */
function members(size?: string): string | null {
  if (!size) return null;
  const m = size.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/);
  if (!m || m[1] === '0') return null;
  return m[2] ? `${m[1]}–${m[2]}` : m[1];
}

/** Mini-site content derived from the network data for one chapter. */
export function networkContent(slug: string): ChapterMinisiteContent | null {
  const row = NETWORK[slug];
  if (!row) return null;
  const stats: NonNullable<ChapterMinisiteContent['stats']> = [];
  const m = members(row.size);
  if (m) stats.push({ value: m, label: 'members' });
  stats.push({ value: String(row.firstYear), label: 'joined the SSA Network' });
  if (row.eventStat) stats.push(row.eventStat);
  // A timeline needs at least two points to tell a story.
  const timeline: NonNullable<ChapterMinisiteContent['timeline']> = [
    ...(row.founded ? [{ year: String(row.founded), text: 'The chapter was founded.' }] : []),
    { year: String(row.firstYear), text: 'Joined the SSA Network, the United Sikh Movement’s network of campus SSAs.' },
    ...(row.milestones ?? []),
  ];
  return {
    stats,
    pillars: row.pillars,
    pastEvents: row.pastEvents,
    timeline: timeline.length > 1 ? timeline : undefined,
    albums: row.albums,
    photos: row.photos,
    coverImage: row.coverImage,
  };
}
