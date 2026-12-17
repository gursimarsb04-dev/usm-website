// Chapter facts from the USM Second Brain (Notion: Chapters (SSAs) and Events
// databases), pulled 2026-12-17 for chapters marked Active (2025-26 form).
// Public-safe fields only: member size as reported on the SSA Network form,
// the first year on the form, and events with public outcomes. No names,
// contacts, budgets or internal notes.
//
// Not included, needs a decision first:
//  - Carnegie Mellon: the roster page "pittsburgh" is a joint CMU + Pitt chapter.
//  - University of San Francisco: the Notion row's Instagram is SFSU's.
//  - CSU San Marcos, De Anza College, Princeton: no chapter page on the roster yet.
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
};

export const NETWORK: Record<string, NetworkRow> = {
  columbia: { size: '15-50', firstYear: 2024 },
  cornell: { size: '25', firstYear: 2025 },
  csufullerton: { size: '15', firstYear: 2022 },
  csulb: { firstYear: 2024 },
  stanstate: { size: '10', firstYear: 2024 },
  njit: { size: '8', firstYear: 2024 },
  purdue: {
    size: '85',
    firstYear: 2024,
    eventStat: { value: '85', label: 'at the Midwest conference' },
    pillars: [
      { pillar: 'community', title: 'Sangat', body: 'Hosted the Indiana (Midwest) Conference: 85 attendees and four speakers.' },
    ],
    pastEvents: [{ title: 'Indiana Conference (Midwest)', when: 'Nov 15, 2025', note: '85 attendees · 4 speakers' }],
  },
  'rutgers-nb': {
    size: '100',
    firstYear: 2024,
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
    pillars: [
      { pillar: 'sikhi', title: 'Sikhi', body: 'Hosted a Salok Mahala 9 workshop that brought together three SSAs.' },
    ],
    pastEvents: [{ title: 'Salok Mahala 9 workshop', when: 'May 2026', note: '20 attendees from 3 SSAs', href: '/programs/salok-mahala-9' }],
  },
  ucsb: {
    size: '45',
    firstYear: 2023,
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
    pillars: [
      { pillar: 'community', title: 'Sangat', body: 'Host campus for USM’s 2026 Annual Conference, Jugo Jug Atal.' },
    ],
    pastEvents: [{ title: 'USM Annual Conference: Jugo Jug Atal', when: 'Nov 6–8, 2026', note: 'Hosted at USC', href: '/programs/national-conference' }],
  },
  'ut-dallas': {
    size: '15-50',
    firstYear: 2023,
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
  return { stats, pillars: row.pillars, pastEvents: row.pastEvents };
}
