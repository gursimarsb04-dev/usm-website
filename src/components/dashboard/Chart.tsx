// Plain SVG/HTML charts for the dashboard renderer: one series, brand blue, no dependency.
// Every chart is backed by a table in the panel's "Data" drawer, and each mark has a hover title.

export type Point = { label: string; value: number | null; display: string };

/** Horizontal bars: magnitude by category, largest first, labelled directly. */
export function BarList({ points }: { points: Point[] }) {
  const max = Math.max(0, ...points.map((p) => p.value ?? 0));
  return (
    <ul className="space-y-2" role="list">
      {points.map((p) => {
        const pct = max > 0 && p.value !== null ? Math.max(2, (p.value / max) * 100) : 0;
        return (
          <li key={p.label} title={`${p.label}: ${p.display}`} className="group">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="truncate text-teal-ink">{p.label}</span>
              <span className="font-semibold tabular-nums text-teal-ink">{p.display}</span>
            </div>
            <div className="mt-1 h-2 rounded-r bg-mist/60">
              <div className="h-2 rounded-r bg-brand group-hover:bg-brand-hover" style={{ width: `${pct}%` }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Line over periods; the last point is labelled, every point has a hover title. `target` draws a dashed reference line. */
export function TrendLine({ points, height = 110, target }: { points: Point[]; height?: number; target?: { value: number; label: string } }) {
  const W = 320;
  const H = height;
  const padX = 8;
  const padTop = 10;
  const padBottom = 8;
  const vals = points.map((p) => p.value).filter((v): v is number => v !== null);
  if (!vals.length) return <p className="text-sm text-teal-soft">No values yet.</p>;
  const max = Math.max(...vals, ...(target ? [target.value * 1.1] : []));
  const min = Math.min(0, ...vals);
  const span = max - min || 1;
  const step = points.length > 1 ? (W - padX * 2) / (points.length - 1) : 0;
  const yOf = (v: number) => padTop + (1 - (v - min) / span) * (H - padTop - padBottom);
  const xy = points.map((p, i) => ({
    ...p,
    x: padX + (points.length > 1 ? i * step : (W - padX * 2) / 2),
    y: p.value === null ? null : yOf(p.value),
  }));
  const path = xy
    .filter((p) => p.y !== null)
    .map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${(p.y as number).toFixed(1)}`)
    .join(' ');
  const last = [...xy].reverse().find((p) => p.y !== null)!;
  return (
    <figure>
      <p className="text-right text-sm font-semibold tabular-nums text-teal-ink">
        {last.display} <span className="font-normal text-teal-soft">{last.label}</span>
      </p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label={`Trend, latest ${last.label}: ${last.display}`}>
        <line x1={padX} x2={W - padX} y1={H - padBottom} y2={H - padBottom} className="stroke-teal/15" strokeWidth={1} />
        {target && (
          <line x1={padX} x2={W - padX} y1={yOf(target.value)} y2={yOf(target.value)} className="stroke-muted" strokeWidth={1.5} strokeDasharray="5 4">
            <title>{target.label}</title>
          </line>
        )}
        <path d={path} fill="none" className="stroke-brand" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {xy.map((p) =>
          p.y === null ? null : (
            <g key={p.label}>
              <circle cx={p.x} cy={p.y} r={4} className="fill-brand stroke-white" strokeWidth={2} />
              {/* Larger invisible hit target for the hover title. */}
              <circle cx={p.x} cy={p.y} r={12} fill="transparent">
                <title>{`${p.label}: ${p.display}`}</title>
              </circle>
            </g>
          ),
        )}
      </svg>
      <figcaption className="mt-1 flex justify-between text-[11px] text-teal-soft">
        <span>{points[0].label}</span>
        {points.length > 1 && <span>{points[points.length - 1].label}</span>}
      </figcaption>
      {target && <p className="mt-1 text-xs text-muted">Dashed line: {target.label}</p>}
    </figure>
  );
}
