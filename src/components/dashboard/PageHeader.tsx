export default function PageHeader({
  title,
  eyebrow,
  description,
  actions,
}: {
  title: string;
  eyebrow?: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && (
          <p className="text-xs uppercase tracking-widest text-gold-deep font-semibold">{eyebrow}</p>
        )}
        <h1 className="font-display text-3xl font-bold text-teal mt-1">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-sm text-teal-soft">{description}</p>}
      </div>
      {actions}
    </header>
  );
}
