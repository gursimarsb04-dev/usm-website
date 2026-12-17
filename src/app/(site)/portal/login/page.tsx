import { redirect } from 'next/navigation';

/** PIN login retired — magic link / email code only. */
export default function PortalLoginRedirect() {
  redirect('/login?next=/portal');
}
