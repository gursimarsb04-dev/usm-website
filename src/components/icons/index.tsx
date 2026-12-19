// Shared stroke icons (DESIGN.md §5): 1.8 stroke, round caps, currentColor.
// Use these instead of unicode arrows or emoji.
type P = { className?: string };
const base = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
};

export const ArrowRight = ({ className = 'h-4 w-4' }: P) => (
  <svg viewBox="0 0 16 16" className={className} {...base}><path d="M3 8h10M9 4l4 4-4 4" /></svg>
);
export const ExternalArrow = ({ className = 'h-4 w-4' }: P) => (
  <svg viewBox="0 0 16 16" className={className} {...base}><path d="M5 11 11 5M6 5h5v5" /></svg>
);
export const SearchIcon = ({ className = 'h-4 w-4' }: P) => (
  <svg viewBox="0 0 16 16" className={className} {...base}><circle cx="7" cy="7" r="4.5" /><path d="M10.5 10.5 14 14" /></svg>
);
export const MenuIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg viewBox="0 0 20 20" className={className} {...base}><path d="M3 6h14M3 10h14M3 14h14" /></svg>
);
export const CloseIcon = ({ className = 'h-5 w-5' }: P) => (
  <svg viewBox="0 0 20 20" className={className} {...base}><path d="M5 5l10 10M15 5 5 15" /></svg>
);
