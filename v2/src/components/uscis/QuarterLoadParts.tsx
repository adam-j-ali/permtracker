import type { ReactNode } from "react";

import { ScrollBox } from "@/components/ui/scroll-box";

/** What the three quarterly-file sections share: the empty pick and a plain table that scrolls. */
export const NO_QUARTER = "USCIS's file ends no quarter in those months. Pick others.";

export function QuarterTable({ label, head, children }: { label: string; head: string[]; children: ReactNode }) {
  return (
    <ScrollBox className="mt-4 border-2 border-border" label={label}>
      <table className="w-full min-w-[420px] border-collapse text-left text-base">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr className="border-b-2 border-border">
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 text-sm font-bold">
                {h}{" "}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-card">{children}</tbody>
      </table>
    </ScrollBox>
  );
}
