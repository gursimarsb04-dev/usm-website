import { redirect } from 'next/navigation';

// Renamed to My week.
export default function MyWorkRedirect() {
  redirect('/portal/me');
}
