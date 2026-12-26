import { Children, cloneElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { ScrollBox } from "@/components/ui/scroll-box";
import { stackLabel, stacksOnPhone, textOf } from "@/lib/content/stackedTable";

type Part = ReactElement<{ children?: ReactNode; role?: string; "data-label"?: string }>;

const partsOf = (node: ReactNode): Part[] => Children.toArray(node).filter((c): c is Part => isValidElement(c));
const inside = (part: Part | undefined): Part[] => partsOf(part?.props.children);

/**
 * A table written in an article's Markdown. One of sentences stacks on a phone, as ComparisonTable's does
 * (src/lib/content/stackedTable.ts): its cells take their column's name, and the roles keep it a table to a screen reader.
 * With no word over the first column, its cells are the row headings and the corner is blank, as ComparisonTable's are.
 */
export function MdxTable({ children, ...props }: ComponentProps<"table">) {
  const [head, body] = partsOf(children);
  const headers = inside(inside(head)[0]).map((cell) => (cell.props.children === undefined ? "" : textOf(cell).trim()));
  const rows = inside(body);
  const stack = stacksOnPhone(headers.length, rows.map(inside), headers);
  const namesRows = headers[0] === "";
  const role = (name: string) => (stack ? name : undefined);
  return (
    <ScrollBox cue label="Table" className="my-6 [&>.scroll-box]:overscroll-x-none">
      <table className="w-full border border-border text-sm" {...props} data-stack={stack ? "" : undefined} role={role("table")}>
        {(stack || namesRows) && head && body ? (
          <>
            {cloneElement(
              head,
              { role: role("rowgroup") },
              inside(head).map((row) =>
                cloneElement(
                  row,
                  { role: role("row") },
                  inside(row).map((cell, i) =>
                    namesRows && i === 0 ? (
                      <td key="corner" role={role("cell")} className="border border-border px-4 py-2" />
                    ) : (
                      cloneElement(cell, { role: role("columnheader") })
                    ),
                  ),
                ),
              ),
            )}
            {cloneElement(
              body,
              { role: role("rowgroup") },
              rows.map((row) =>
                cloneElement(
                  row,
                  { role: role("row") },
                  inside(row).map((cell, i) =>
                    namesRows && i === 0 ? (
                      <th key="name" scope="row" role={role("rowheader")} className="border border-border px-4 py-2 text-left font-semibold">
                        {cell.props.children}{" "}
                      </th>
                    ) : (
                      cloneElement(cell, { role: role("cell"), "data-label": stack ? stackLabel(headers[i] ?? "", cell, i) : undefined })
                    ),
                  ),
                ),
              ),
            )}
          </>
        ) : (
          children
        )}
      </table>
    </ScrollBox>
  );
}
