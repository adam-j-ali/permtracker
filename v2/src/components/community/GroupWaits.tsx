import { BarRows } from "@/components/data/BarRows";
import { formatInt } from "@/lib/format";
import type { GroupWait } from "@/lib/reportedSummary";

/** How long one step took, group by group, on one scale of days (scripts/lib_reported_summary.py `group_wait`). The largest group comes first, since it's the one the others are read against. */
export function GroupWaits({ label, rows }: { label: string; rows: readonly (GroupWait & { id: string; label: string })[] }) {
  return (
    <BarRows
      inline
      label={label}
      rows={[...rows]
        .sort((a, b) => b.n - a.n)
        .map((r) => ({
          key: r.id,
          label: r.label,
          sub: `${formatInt(r.n)} people, the middle half ${formatInt(r.p25)} to ${formatInt(r.p75)} days`,
          value: r.median,
          text: `${formatInt(r.median)} days`,
          tone: "blue" as const,
        }))}
    />
  );
}
