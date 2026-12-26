import { Children, cloneElement, isValidElement, type ComponentProps, type ReactElement, type ReactNode } from "react";

import { ScrollBox } from "@/components/ui/scroll-box";
import { stackLabel, stacksOnPhone, textOf } from "@/lib/content/stackedTable";

type Part = ReactElement<{ children?: ReactNode; role?: string; "data-label"?: string }>;

const partsOf = (node: ReactNode): Part[] => Children.toArray(node).filter((c): c is Part => isValidElement(c));
const inside = (part: Part | undefined): Part[] => partsOf(part?.props.children);

/**
 * A table written in an article's Markdown. One of sentences stacks on a phone, as ComparisonTable's does
 * (src/lib/content/stackedTable.ts): its cells take their column's name, and the roles keep it a table to a screen reader.
 */
export function MdxTable({ children, ...props }: ComponentProps<"table">) {
  const [head, body] = partsOf(children);
  const headers = inside(inside(head)[0]).map((cell) => textOf(cell));
  const rows = inside(body);
  const stack = stacksOnPhone(headers.length, rows.map(inside), headers);
  return (
    <ScrollBox cue label="Table" className="my-6 [&>.scroll-box]:overscroll-x-none">
      <table className="w-full border border-border text-sm" {...props} data-stack={stack ? "" : undefined} role={stack ? "table" : undefined}>
        {stack && head && body ? (
          <>
            {cloneElement(
              head,
              { role: "rowgroup" },
              inside(head).map((row) => cloneElement(row, { role: "row" }, inside(row).map((cell) => cloneElement(cell, { role: "columnheader" })))),
            )}
            {cloneElement(
              body,
              { role: "rowgroup" },
              rows.map((row) =>
                cloneElement(
                  row,
                  { role: "row" },
                  inside(row).map((cell, i) => cloneElement(cell, { role: "cell", "data-label": stackLabel(headers[i] ?? "", cell, i) })),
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
