
'use client';
import { useRouter } from 'next/navigation';

export default function ChaptersClient({ chapters }: { chapters: any[] }) {
  const router = useRouter();

  async function patch(id: string, body: Record<string, unknown>) {
    await fetch(`/api/portal/chapters/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    router.refresh();
  }

  return (
    <div className="mt-6 overflow-x-auto rounded-2xl border border-teal/10 bg-white">
      <table className="min-w-full text-left text-sm">
        <thead className="border-b border-teal/10 text-xs uppercase tracking-wider text-teal-soft">
          <tr>
            <th className="px-4 py-3">Chapter</th>
            <th className="px-4 py-3">Network</th>
            <th className="px-4 py-3">Current</th>
            <th className="px-4 py-3">Leaders confirmed</th>
          </tr>
        </thead>
        <tbody>
          {chapters.map((c) => (
            <tr key={c.id} className="border-b border-teal/5">
              <td className="px-4 py-3">
                <p className="font-semibold text-teal-ink">{c.name}</p>
                <p className="text-xs text-teal-soft">{c.school}</p>
              </td>
              <td className="px-4 py-3">
                <select
                  aria-label={`Network status for ${c.name}`}
                  className="rounded-lg border border-teal/20 px-2 py-1"
                  value={c.network_status || 'unknown'}
                  onChange={(e) => patch(c.id, { network_status: e.target.value })}
                >
                  <option value="active">active</option>
                  <option value="inactive">inactive</option>
                  <option value="unknown">unknown</option>
                </select>
              </td>
              <td className="px-4 py-3">
                <input
                  type="checkbox"
                  aria-label={`Is current for ${c.name}`}
                  checked={Boolean(c.is_current)}
                  onChange={(e) => patch(c.id, { is_current: e.target.checked })}
                />
              </td>
              <td className="px-4 py-3">
                <input
                  type="checkbox"
                  aria-label={`Leaders confirmed for ${c.name}`}
                  checked={Boolean(c.leaders_confirmed)}
                  onChange={(e) => patch(c.id, { leaders_confirmed: e.target.checked })}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
