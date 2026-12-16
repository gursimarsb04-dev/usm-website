export type Column<T> = {
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
};

export default function DataTable<T>({
  columns,
  rows,
  rowKey,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-teal/10 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="bg-mist/70 text-xs uppercase tracking-wider text-teal">
          <tr>
            {columns.map(c => (
              <th key={c.header} scope="col" className={`px-4 py-3 font-bold ${c.className ?? ''}`}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-teal/10">
          {rows.map(row => (
            <tr key={rowKey(row)} className="align-top">
              {columns.map(c => (
                <td key={c.header} className={`px-4 py-3 ${c.className ?? ''}`}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
