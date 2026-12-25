export function TableHead({ columns, wrapCells = true }: { columns: string[]; wrapCells?: boolean }) {
  const thClass = wrapCells
    ? "px-6 py-3 font-semibold whitespace-normal break-words [overflow-wrap:anywhere]"
    : "px-6 py-3 font-semibold whitespace-nowrap";
  return (
    <thead className="bg-[#faf7f4] bg-[image:var(--gradient-table-head)] text-xs leading-4 font-semibold text-[var(--color-text-muted)]">
      <tr>
        {columns.map((column) => (
          <th key={column} className={thClass}>
            {column}
          </th>
        ))}
      </tr>
    </thead>
  );
}
