import Link from 'next/link';

export default function ActionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center rounded-full bg-teal px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal/90"
    >
      {children}
    </Link>
  );
}
