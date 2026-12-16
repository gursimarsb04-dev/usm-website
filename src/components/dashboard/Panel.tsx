import Link from 'next/link';

export default function Panel({
  title,
  href,
  hrefLabel = 'View all →',
  children,
  className = '',
}: {
  title: string;
  href?: string;
  hrefLabel?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-teal/10 bg-white p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold text-teal">{title}</h2>
        {href && (
          <Link href={href} className="text-xs font-semibold text-teal-soft hover:text-gold-deep">
            {hrefLabel}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
