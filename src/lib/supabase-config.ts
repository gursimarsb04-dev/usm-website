// Safe to import from client components: only reads NEXT_PUBLIC_* vars, which
// Next inlines at build time (so each must be referenced literally).

function isPlaceholder(value: string | undefined): boolean {
  if (!value) return true;
  const v = value.trim().toLowerCase();
  return (
    v === '' ||
    v === 'placeholder' ||
    v.includes('placeholder') ||
    v.startsWith('your-') ||
    v.startsWith('your_') ||
    v === 'undefined' ||
    v === 'null'
  );
}

export function getSupabaseUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return isPlaceholder(url) ? null : url!.trim();
}

export function getSupabaseAnonKey(): string | null {
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return isPlaceholder(key) ? null : key!.trim();
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseUrl() !== null && getSupabaseAnonKey() !== null;
}
