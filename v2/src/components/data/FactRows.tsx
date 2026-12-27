import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export interface FactRow {
  label: string;
  body: ReactNode;
}

/** Short facts, each beside its own label, where a page had paragraphs to read through: a source, a rule, a difference. */
export function FactRows({ rows, className }: { rows: readonly FactRow[]; className?: string }) {
  return (
    <dl className={cn("border-border divide-border divide-y border-y", className)}>
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-1 gap-x-6 gap-y-0.5 py-3 text-base leading-relaxed sm:grid-cols-[10rem_minmax(0,1fr)] [&>*]:min-w-0">
          <dt className="font-bold">{r.label}</dt>{" "}
          <dd className="text-soft">{r.body}</dd>{" "}
        </div>
      ))}
    </dl>
  );
}
