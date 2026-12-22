import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { isDirectorSession } from '@/lib/admin-session';

const isAdmin = isDirectorSession;

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { data } = await supabaseAdmin()
    .from('newsletter_subscribers')
    .select('id, email, source, segment, phone, sms_consent, created_at')
    .order('created_at', { ascending: false });
  return NextResponse.json(data ?? []);
}
