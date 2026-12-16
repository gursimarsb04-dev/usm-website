import Link from 'next/link';

export type KanbanCard = {
  id: string;
  title: string;
  href?: string;
  meta?: (string | null | undefined)[];
  badge?: React.ReactNode;
};

export type KanbanColumn = { key: string; label: string; cards: KanbanCard[] };

export default function KanbanBoard({ columns }: { columns: KanbanColumn[] }) {
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-4 sm:mx-0 sm:px-0">
      <div className="flex gap-4 items-start">
        {columns.map(col => (
          <section
            key={col.key}
            aria-label={col.label}
            className="w-64 shrink-0 rounded-2xl bg-mist/70 p-3"
          >
            <h2 className="mb-3 flex items-center justify-between px-1 text-xs font-bold uppercase tracking-wider text-teal">
              {col.label}
              <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-teal-soft">
                {col.cards.length}
              </span>
            </h2>
            <div className="space-y-2">
              {col.cards.length === 0 && (
                <p className="px-1 py-3 text-xs text-teal-ink/50">Nothing here.</p>
              )}
              {col.cards.map(card => {
                const inner = (
                  <>
                    <p className="font-display text-sm font-semibold text-teal-ink">{card.title}</p>
                    {card.meta?.filter(Boolean).map((m, i) => (
                      <p key={i} className="mt-1 text-xs text-teal-ink/65">{m}</p>
                    ))}
                    {card.badge && <div className="mt-2">{card.badge}</div>}
                  </>
                );
                const cls = 'block rounded-xl border border-teal/10 bg-white p-3';
                return card.href ? (
                  <Link key={card.id} href={card.href} className={`${cls} hover:border-gold transition-colors`}>
                    {inner}
                  </Link>
                ) : (
                  <div key={card.id} className={cls}>{inner}</div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
