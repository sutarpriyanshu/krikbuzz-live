import type { ReactNode } from 'react';

/** A table of figures, with names in the first column. */
export function ScoreTable({ label, columns, children }: { label: string; columns: string[]; children: ReactNode }) {
  return (
    <table aria-label={label} className="w-full table-fixed text-sm">
      <thead className="border-y border-line bg-page text-muted">
        <tr>
          {columns.map((name, i) => (
            <th key={name} scope="col" className={i === 0 ? 'py-2 pl-3 text-left md:pl-4 font-medium' : 'w-10 py-2 text-right font-medium last:w-14 last:pr-3 md:w-14 md:last:w-18 md:last:pr-4'}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="divide-y divide-line">{children}</tbody>
    </table>
  );
}

export function ScoreRow({ title, note, cells }: { title: ReactNode; note?: string; cells: (string | number)[] }) {
  return (
    <tr>
      <th scope="row" className="py-2 pl-3 text-left md:pl-4 font-medium">
        {title}
        {note && <span className="block font-normal text-muted">{note}</span>}
      </th>
      {cells.map((cell, i) => (
        <td key={i} className={`py-2 text-right align-top tabular-nums last:pr-3 md:last:pr-4 ${i === 0 ? 'font-semibold' : ''}`}>
          {cell}
        </td>
      ))}
    </tr>
  );
}
