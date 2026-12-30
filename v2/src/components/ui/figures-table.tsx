"use client";

import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { PagedTable } from "@/components/ui/paged-table";
import { FoldedFigures } from "@/components/ui/phone-table";

const FIGURE_TH = "px-3 py-3 max-[359px]:px-1.5 text-right text-sm font-bold";

/** One row: its name and one figure a column, as the value it sorts by and the words shown. */
export interface FiguresRow {
  name: string;
  href?: string;
  /** A code printed after the name. */
  note?: string;
  /** The day or month a name stands for (ISO): the names then sort by it, and stay on one line. */
  day?: string;
  figures: readonly (readonly [value: number | null, words: string])[];
}

/**
 * A long table of figures under a name, drawn in the browser from the figures alone: a server-drawn row travels
 * twice, once as markup and once as data, and a table of sixty rows and six columns is 120 KB that way. Only the page
 * shown is drawn, so a row's link that must be found by a crawler also stands elsewhere.
 */
export function FiguresTable({
  label,
  caption = label,
  noun,
  nameLabel,
  columns,
  rows,
}: {
  label: string;
  caption?: string;
  noun: string;
  nameLabel: string;
  /** `fold`: under the row's name on a phone. */
  columns: readonly { label: string; fold?: boolean }[];
  rows: readonly FiguresRow[];
}) {
  const dated = rows.some((r) => r.day);
  return (
    <PagedTable
      drawPageOnly
      label={label}
      noun={noun}
      caption={<caption className="sr-only">{caption}</caption>}
      tableClassName="w-full border-collapse text-left text-base sm:min-w-[640px]"
      headClassName="dark border-b border-black bg-[#141414] text-foreground"
      bodyClassName="figure-rows bg-card"
      boxClassName="border-t-2 border-[var(--object-border)]"
      columns={[
        { label: nameLabel, className: "px-3 py-3 max-[359px]:px-1.5 text-sm font-bold", keys: rows.map((r) => (dated ? (r.day ?? null) : r.name)), date: dated },
        ...columns.map((c, i) => ({ ...c, className: FIGURE_TH, keys: rows.map((r) => r.figures[i]![0]), descending: true })),
      ]}
      rows={rows.map((r) => (
        <tr key={r.note ?? r.name}>
          <th scope="row" className="max-sm:align-top">
            {r.href ? (
              <IntentLink href={r.href} className="link inline-flex min-h-11 items-center">
                {keepWhole(r.name)}
              </IntentLink>
            ) : r.day ? (
              <span className="whitespace-nowrap">{r.name}</span>
            ) : (
              keepWhole(r.name)
            )}{" "}
            {r.note ? <span className="whitespace-nowrap font-normal text-soft">{r.note}</span> : null}{" "}
            <FoldedFigures
              across
              wrap
              items={columns.flatMap((c, i) => (c.fold ? [{ key: c.label, label: c.label, value: r.figures[i]![1] }] : []))}
            />
          </th>
          {columns.map((c, i) => (
            <td key={c.label} className={c.fold ? "max-sm:hidden" : undefined}>
              {r.figures[i]![1]}{" "}
            </td>
          ))}
        </tr>
      ))}
    />
  );
}
