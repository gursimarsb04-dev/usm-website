'use client';
// The centerpiece: every SSA as a pin, each linking to its chapter page.
// Leaflet's stylesheet is bundled from node_modules (not loaded from a CDN at
// runtime), so the map never renders unstyled with tiles spilling off the page.
import 'leaflet/dist/leaflet.css';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import type { SSA } from '@/lib/types';

// The placeholder keeps the map's height while the chunk loads (no layout shift).
const MapContainer = dynamic(() => import('react-leaflet').then(m => m.MapContainer), {
  ssr: false,
  loading: () => <div className="ssa-map bg-brand-tint" />,
});
const TileLayer = dynamic(() => import('react-leaflet').then(m => m.TileLayer), { ssr: false });
const CircleMarker = dynamic(() => import('react-leaflet').then(m => m.CircleMarker), { ssr: false });
const Popup = dynamic(() => import('react-leaflet').then(m => m.Popup), { ssr: false });

// Frames the map to whatever pins exist — no hard-coded center as chapters spread.
const FitBounds = dynamic(
  () => import('react-leaflet').then((m) => {
    const { useMap } = m;
    return function Fit({ points }: { points: [number, number][] }) {
      const map = useMap();
      useEffect(() => {
        if (points.length === 0) return;
        if (points.length === 1) { map.setView(points[0], 11); return; }
        map.fitBounds(points as any, { padding: [40, 40] });
      }, [map, points]);
      return null;
    };
  }),
  { ssr: false }
);

export default function SSAMap({ ssas }: { ssas: SSA[] }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  if (!ready) return <div className="ssa-map bg-brand-tint motion-safe:animate-pulse" />;

  const pinned = ssas.filter(s => s.latitude && s.longitude);

  return (
    <MapContainer center={[39.5, -98]} zoom={4} className="ssa-map" scrollWheelZoom={true}>
      <FitBounds points={pinned.map((s) => [s.latitude!, s.longitude!])} />
      {/* OpenStreetMap's standard tiles need no key (CARTO's now do). The
          `ssa-tiles` class softens them in globals.css to match the brand. */}
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        className="ssa-tiles"
        maxZoom={19}
      />
      {pinned.map((s) => (
        <CircleMarker
          key={s.id}
          center={[s.latitude!, s.longitude!]}
          radius={7}
          pathOptions={{
            color: '#0A2A47',
            fillColor: '#FFCC24',
            fillOpacity: 0.95,
            weight: 2,
          }}
        >
          <Popup className="ssa-popup">
            <div className="min-w-[15rem] max-w-[16rem]">
              <div className="font-display text-base font-bold text-navy">{s.name}</div>
              <div className="text-xs text-muted">{s.school}</div>

              {s.description && (
                <p className="mt-2 text-xs leading-relaxed text-ink line-clamp-4">
                  {s.description}
                </p>
              )}

              {s.instagram_handle && (
                <a
                  href={`https://instagram.com/${s.instagram_handle.replace(/^@/, '')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand underline"
                >
                  @{s.instagram_handle.replace(/^@/, '')} on Instagram
                </a>
              )}

              <div className="mt-3 flex items-center gap-2">
                {/* "How to join" lands on the chapter page's own join section. */}
                <Link
                  href={`/ssas/${s.slug}#join`}
                  className="rounded-btn bg-accent px-3.5 py-2 font-display text-xs font-semibold text-navy transition-colors hover:bg-accent-hover"
                >
                  How to join
                </Link>
                <Link href={`/ssas/${s.slug}`} className="text-xs font-semibold text-brand underline">
                  View chapter
                </Link>
              </div>
            </div>
          </Popup>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
