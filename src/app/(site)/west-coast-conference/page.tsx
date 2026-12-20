// West Coast Conference 2026 (Nov 6–8, USC): recap page now that it has
// passed. The Typeform registration (mL7bujpH) is retired; the next
// conference registers through the native /events flow.
import JsonLd from '@/components/JsonLd';
import EventRecap from '@/components/events/EventRecap';
import { AcknowledgmentOfRisk, MediaConsent } from '@/components/events/Waivers';
import { getCatalogEventResolved } from '@/lib/events-db';
import { catalogEventSchema } from '@/lib/schema';
import { pageMetadata } from '@/lib/seo';

const SLUG = 'west-coast-conference-2026';

export const revalidate = 3600;
export const metadata = pageMetadata({
  path: '/west-coast-conference',
  title: 'West Coast Conference 2026 recap',
  description:
    'Recap of the 2026 Inter-SSA Conference at USC, November 6 to 8: speakers, workshops and sangat with Sikh students from across the network.',
  image: '/photos/prog-national-conference.jpg',
});

export default async function WestCoastConferencePage() {
  const event = await getCatalogEventResolved(SLUG);
  const schema = event ? catalogEventSchema(event) : null;

  return (
    <>
      {schema && <JsonLd data={schema} />}
      <EventRecap
        host="United Sikh Movement"
        title="West Coast Conference 2026"
        when="November 6–8, 2026"
        where="University of Southern California"
        source="recap:wcc-2026"
        stat={{ value: '81%', label: 'of attendees were Very Satisfied', source: 'USM Story Bank · 27 responses · Nov 2026' }}
        footer={
          <>
            <h2 className="font-display text-lg font-semibold text-navy">Event policies</h2>
            <div className="mt-2 border-t border-rule">
              <MediaConsent />
              <AcknowledgmentOfRisk />
            </div>
          </>
        }
      >
        <p>
          Sikh students from across the country came together at USC for USM&apos;s West Coast Conference: speakers,
          workshops and sangat from across the network.
        </p>
      </EventRecap>
    </>
  );
}
