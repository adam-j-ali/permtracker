import type { ReactNode } from "react";

import { ScrollBox } from "@/components/ui/scroll-box";

/** What the quarterly-file sections share: the empty pick and a plain table. */
export const NO_QUARTER = "USCIS's file ends no quarter in those months. Pick others.";

// Which columns a phone leaves out; the caller prints their figures under the row's name (FoldedFigures).
const PHONE = {
  /** Keeps the name and the first two figures. */
  two: "max-sm:[&_tr>*:nth-child(n+4)]:hidden max-sm:[&_tr>*]:align-top",
  /** Keeps the name and the last figure, a total. */
  total: "max-sm:[&_tr>*:nth-child(n+2):not(:last-child)]:hidden max-sm:[&_tr>*]:align-top",
};

/** `textColumns`: how many columns from the left hold words; the headings after them sit over numbers, at the right. */
export function QuarterTable({ label, head, textColumns = 1, bodyId, phone, children }: { label: string; head: string[]; textColumns?: number; bodyId?: string; phone?: keyof typeof PHONE; children: ReactNode }) {
  // Two or three columns fit the narrowest phone with every number in view; only a wider table scrolls.
  const narrow = head.length <= 3;
  return (
    <ScrollBox className="mt-4 border-2 border-border" label={label}>
      <table className={`w-full border-collapse text-left text-base ${phone ? `${narrow ? "" : "sm:min-w-[420px]"} ${PHONE[phone]}` : narrow ? "" : "min-w-[420px]"}`}>
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b-2 border-border">
            {head.map((h, i) => (
              <th key={h} scope="col" className={`px-2 py-2 text-sm font-bold sm:px-3 ${i >= textColumns ? "text-right" : ""} ${h.length > 16 ? (phone ? "sm:min-w-36" : "min-w-36") : ""}`}>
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
