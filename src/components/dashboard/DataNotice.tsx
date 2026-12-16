// Shown when a query failed (usually: migration 011 not applied yet, or RLS).
export default function DataNotice({ errors, what }: { errors: (string | null | undefined)[]; what?: string }) {
  const real = errors.filter(Boolean);
  if (!real.length) return null;
  return (
    <div role="status" className="mb-6 rounded-xl border border-gold-deep/40 bg-gold/20 px-4 py-3 text-sm text-teal-ink">
      <p className="font-semibold">Some {what ?? 'data'} could not be loaded.</p>
      <p className="mt-0.5 text-xs text-teal-ink/70">
        The Director/Sevadaar tables (migration 011) may not be applied yet, or your role cannot read them.
        {' '}Details: {Array.from(new Set(real)).join(' · ')}
      </p>
    </div>
  );
}
