import Link from 'next/link';

// DESIGN.md §5 buttons: Montserrat 600, 4px radius, visible focus (global ring).
// Legacy variant names (gold, teal, ghost) map onto the new set.
const styles = {
  accent: 'bg-accent text-navy hover:bg-accent-hover',
  brand: 'bg-brand text-white hover:bg-brand-hover',
  navy: 'bg-navy text-white hover:bg-navy-hover',
  'outline-on-navy': 'border border-white/45 text-white hover:bg-white/10',
  outline: 'border border-navy text-navy hover:bg-navy hover:text-white',
  // legacy
  gold: 'bg-accent text-navy hover:bg-accent-hover',
  teal: 'bg-navy text-white hover:bg-navy-hover',
  ghost: 'border border-navy text-navy hover:bg-navy hover:text-white',
};

export type ButtonVariant = keyof typeof styles;

export const buttonClass = (variant: ButtonVariant = 'accent', extra = '') =>
  `inline-flex items-center justify-center gap-2 rounded-btn px-5 py-3 font-display text-[15px] font-semibold transition-colors duration-150 ease-out ${styles[variant]} ${extra}`;

export default function Button({ href, children, variant = 'accent', className = '', target, rel }:
  { href: string; children: React.ReactNode; variant?: ButtonVariant; className?: string; target?: string; rel?: string }) {
  return (
    <Link href={href} target={target} rel={rel} className={buttonClass(variant, className)}>
      {children}
    </Link>
  );
}
