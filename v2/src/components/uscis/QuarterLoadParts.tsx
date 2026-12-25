import type { ReactNode } from "react";

import { ScrollBox } from "@/components/ui/scroll-box";

/** What the quarterly-file sections share: the empty pick and a plain table. */
export const NO_QUARTER = "USCIS's file ends no quarter in those months. Pick others.";

/** `textColumns`: how many columns from the left hold words; the headings after them sit over numbers, at the right. */
export function QuarterTable({ label, head, textColumns = 1, bodyId, children }: { label: string; head: string[]; textColumns?: number; bodyId?: string; children: ReactNode }) {
  // Two or three columns fit the narrowest phone with every number in view; only a wider table scrolls.
  const narrow = head.length <= 3;
  const pad = narrow ? "px-2 sm:px-3" : "px-3";
  return (
    <ScrollBox className="mt-4 border-2 border-border" label={label}>
      <table className={`w-full border-collapse text-left text-base ${narrow ? "" : "min-w-[420px]"}`}>
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b-2 border-border">
            {head.map((h, i) => (
              <th key={h} scope="col" className={`${pad} py-2 text-sm font-bold${i >= textColumns ? " text-right" : ""}`}>
                {h}{" "}
              </th>
            ))}
          </tr>
        </thead>
        <tbody id={bodyId} className="bg-card">{children}</tbody>
      </table>
    </ScrollBox>
  );
}
