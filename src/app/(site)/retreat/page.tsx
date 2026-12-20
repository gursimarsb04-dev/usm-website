// West Coast SSA Leadership Retreat (Oct 23, 2026): recap page now that it has
// passed. The Typeform registration (T2071EHL) is retired.
import JsonLd from '@/components/JsonLd';
import EventRecap from '@/components/events/EventRecap';
import { MediaConsent } from '@/components/events/Waivers';
import { getCatalogEventResolved } from '@/lib/events-db';
import { catalogEventSchema } from '@/lib/schema';
import { pageMetadata } from '@/lib/seo';

const SLUG = 'west-coast-retreat-2026';

export const revalidate = 3600;
export const metadata = pageMetadata({
  path: '/retreat',
  title: 'West Coast SSA Leadership Retreat 2026 recap',
  description:
    'Recap of the West Coast SSA Leadership Retreat on October 23, 2026, in the Sierra Nevada Mountains: workshops on Sikh student life and leadership.',
  image: '/photos/prog-leadership-retreat.jpg',
});

export default async function RetreatPage() {
  const event = await getCatalogEventResolved(SLUG);
  const schema = event ? catalogEventSchema(event) : null;

  return (
    <>
      {schema && <JsonLd data={schema} />}
      <EventRecap
        host="SSA Collective"
        title="West Coast SSA Leadership Retreat"
        when="October 23, 2026"
        where="Sierra Nevada Mountains, CA"
        source="recap:retreat-2026"
        footer={
          <>
            <h2 className="font-display text-lg font-semibold text-navy">Event policies</h2>
            <div className="mt-2 border-t border-rule">
              <MediaConsent />
            </div>
          </>
        }
      >
        <p>
          SSA board members from across the region spent a day in the Sierra Nevada Mountains connecting with the
          sangat, building relationships between Sikh Student Associations and learning from one another.
        </p>
        <p>
          Workshops covered Sikh student life on campus, running an organization, financial and leadership
          challenges, and resources to help each SSA thrive.
        </p>
      </EventRecap>
    </>
  );
}
