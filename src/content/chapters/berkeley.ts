// Mini-site content for the Berkeley Sikh Student Association (UC Berkeley).
// Sources: USM Second Brain in Notion (Chapters, Events, Photo Library),
// and the chapter's verified Instagram bio. No personal names or contacts.
import type { ChapterMinisiteContent } from '@/lib/chapter-minisite';

const FLICKR = 'https://www.flickr.com/photos/145059704@N07/albums';

export const berkeley: ChapterMinisiteContent = {
  legacy: 'Carrying forward the legacy of Berkeley visionaries like Bhai Kartar Singh Sarabha.',
  story: {
    text:
      'Our Sikh Student Association was formed over four decades ago to continue the legacy of Berkeley visionaries such as Bhai Kartar Singh Sarabha.',
    source: { label: 'the chapter’s Instagram', href: 'https://www.instagram.com/ucbssa/' },
  },
  stats: [
    { value: '40+', label: 'years on campus' },
    { value: '45–50', label: 'members' },
    { value: '91', label: 'at 13Hacks 2026' },
    { value: '5', label: 'years in the SSA Network' },
  ],
  spotlight: {
    eyebrow: 'Coming to Berkeley',
    title: '13Hacks 2027',
    start: '2027-01-22',
    end: '2027-01-24',
    location: 'Krutch Theater, Clark Kerr Campus',
    blurb:
      'USM’s Sikh hackathon returns to Berkeley for a second year: a weekend of building with mentors from across tech.',
    cta: { label: 'About 13Hacks', href: '/programs/hackathon' },
    note: 'Applications close Dec 24',
  },
  pillars: [
    {
      pillar: 'sikhi',
      title: 'Sikhi',
      body: 'A 10-week Sikhi course on campus, planned for the 2026–27 school year.',
    },
    {
      pillar: 'professional',
      title: 'Build & grow',
      body: 'Home of 13Hacks: 65 hackers, 26 mentors and two fireside chats in its first year.',
    },
    {
      pillar: 'community',
      title: 'Sangat',
      body: 'Host of the 5th Annual Inter-SSA Conference, bringing SSAs together on campus for three days.',
    },
  ],
  timeline: [
    { year: 'The start', text: 'Sikh students at Berkeley form the SSA, over four decades ago.' },
    { year: '2019', text: 'Hosts the 5th Annual Inter-SSA Conference, Nov 8–10.' },
    { year: '2022', text: 'Joins USM’s SSA Network.' },
    { year: '2026', text: 'Hosts the first 13Hacks: 91 attendees, with half of registrants from out of state.' },
    { year: '2027', text: '13Hacks returns, Jan 22–24.' },
  ],
  pastEvents: [
    { title: '13Hacks 2026', when: 'Jan 23–25, 2026', note: '91 attendees · 26 mentors', href: '/programs/hackathon' },
    { title: '5th Annual Inter-SSA Conference', when: 'Nov 8–10, 2019', note: 'Hosted at UC Berkeley' },
  ],
  photos: [
    { src: '/photos/prog-hackathon.jpg', alt: '13Hacks 2026 participants and mentors on stage at UC Berkeley', caption: '13Hacks 2026' },
    { src: '/photos/13hacks-manshaan-ai.jpg', alt: 'A winning 13Hacks team on stage with their award', caption: '13Hacks winners' },
  ],
  albums: [
    { title: '13Hacks 2026', count: 347, href: `${FLICKR}/72177720332723766` },
    { title: '5th Annual Inter-SSA Conference', count: 91, href: `${FLICKR}/72157711774290582` },
  ],
  coverImage: '/photos/prog-hackathon.jpg',
};
