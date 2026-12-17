import Link from 'next/link';

export default function StatCard({
  label,
  value,
  hint,
  href,
}: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-xs font-semibold uppercase tracking-wider text-teal-soft">{label}</p>
      <p className="mt-2 font-display text-3xl font-bold text-teal">{value}</p>
      {hint && <p className="mt-1 text-xs text-teal-ink/60">{hint}</p>}
    </>
  );
  const cls = 'block rounded-2xl border border-teal/10 bg-white p-5';
  return href ? (
    <Link href={href} className={`${cls} hover:border-gold transition-colors`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
