import type { ReactNode } from "react";

import { keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { stackLabel, stacksOnPhone } from "@/lib/content/stackedTable";

/**
 * An article's table: headers, then rows of cells. A cell may hold a live figure (`<DolNow />`), so cells are nodes.
 * Its text arrives as props, past the MDX step that keeps form names whole, so each string cell is kept whole here.
 * A table of sentences stacks on a phone (src/lib/content/stackedTable.ts); the roles keep it a table to a screen reader.
 */
export function ComparisonTable({
  headers = [],
  rows = [],
}: {
  headers?: string[];
  // A cell may hold a live figure (<DolNow />), so cells are nodes, not strings.
  rows?: ReactNode[][];
}) {
  if (!headers.length || !rows.length) return null;

  if (process.env.NODE_ENV === "development") {
    for (let i = 0; i < rows.length; i++) {
      if (rows[i]!.length !== headers.length) {
        console.warn(`[ComparisonTable] Row ${i} has ${rows[i]!.length} cells but headers has ${headers.length}`);
      }
    }
  }

  const stack = stacksOnPhone(headers.length, rows, headers);
  const role = (name: string) => (stack ? name : undefined);
  return (
    <ScrollBox label={`Table: ${headers.join(", ")}`} className="my-6 overscroll-x-none">
      <table className="w-full border border-border text-sm" data-stack={stack ? "" : undefined} role={role("table")}>
        <thead role={role("rowgroup")}>
          <tr className="bg-muted" role={role("row")}>
            {headers.map((h, i) => (
              <th
                key={i}
                role={role("columnheader")}
                className="border border-border px-4 py-2 text-left font-heading font-bold"
              >
                {keepWhole(h)}{" "}
              </th>
            ))}
          </tr>
        </thead>
        <tbody role={role("rowgroup")}>
          {rows.map((row, ri) => (
            <tr
              key={ri}
              role={role("row")}
              className="transition-colors hover:bg-muted/50"
            >
              {row.map((cell, ci) => (
                <td
                  key={ci}
                  role={role("cell")}
                  data-label={stack ? stackLabel(headers[ci] ?? "", cell, ci) : undefined}
                  className="border border-border px-4 py-2"
                >
                  {keepWhole(cell)}{" "}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollBox>
  );
}
