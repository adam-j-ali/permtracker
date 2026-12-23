"use client";

/**
 * How many of the appeals filed in each quarter are decided so far. The reader picks the quarter they filed in, from
 * the box or a column, and whether the person is detained; both picks are in the address.
 */
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { ViewToggle } from "@/components/tools/ViewToggle";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { APPEALS_PATH, quarterCount, quarterMonths, type AppealQuarter, type Held } from "@/lib/eoirAppeals";
import { formatInt, formatShareOf } from "@/lib/format";

const HELD: { value: Held; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "not_detained", label: "Not detained" },
  { value: "detained", label: "Detained" },
];
const WHO: Record<Held, string> = { all: "", not_detained: " where the person isn't detained", detained: " where the person is detained" };

export function AppealsByQuarter({ quarters, asOf }: { quarters: AppealQuarter[]; /** The file's day, in words. */ asOf: string }) {
  const params = useUrlSearchParams();
  const held = HELD.find((h) => h.value === params.get("held"))?.value ?? "all";
  const asked = params.get("filed");
  // With no pick, the quarter that ended about a year ago: old enough for a decision to be possible.
  const picked = quarters.find((q) => q.quarter === asked) ?? quarters[Math.max(0, quarters.length - 4)];
  if (!picked) return null;
  const now = quarterCount(picked, held);
  const columnHref = (quarter: string) => {
    const to = new URLSearchParams({ filed: quarter });
    if (held !== "all") to.set("held", held);
    return `${APPEALS_PATH}?${to.toString()}#by-quarter`;
  };
  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <label className="block text-sm font-bold">
          When the appeal was filed{" "}
          <select
            value={picked.quarter}
            onChange={(e) => patchAddress({ filed: e.target.value })}
            className="mt-1 block min-h-11 border-2 border-input bg-background px-2 text-base font-normal"
          >
            {[...quarters].reverse().map((q) => (
              <option key={q.quarter} value={q.quarter}>
                {quarterMonths(q.quarter)}
              </option>
            ))}
          </select>
        </label>{" "}
        <ViewToggle label="Whose appeals to count" value={held} options={HELD} onChange={(v) => patchAddress({ held: v === "all" ? null : v })} />
      </div>{" "}
      <p className="mt-4 text-lg leading-relaxed" aria-live="polite">
        {now.filed > 0
          ? `${formatInt(now.decided)} of the ${formatInt(now.filed)} appeals filed ${quarterMonths(picked.quarter)}${WHO[held]} were decided by ${asOf}: ${formatShareOf(now.decided, now.filed)}.`
          : `No appeals${WHO[held]} were filed ${quarterMonths(picked.quarter)}.`}
      </p>{" "}
      <ColumnChart
        className="mt-5"
        tone="green"
        label="Share of each quarter's appeals decided so far"
        unit="% decided"
        showMax={false}
        scaleMax={100}
        first={quarterMonths(quarters[0]!.quarter)}
        last={quarterMonths(quarters[quarters.length - 1]!.quarter)}
        columns={quarters.map((q) => {
          const c = quarterCount(q, held);
          return {
            key: q.quarter,
            label: quarterMonths(q.quarter),
            value: c.filed > 0 ? Math.round((1000 * c.decided) / c.filed) / 10 : 0,
            now: q.quarter === picked.quarter,
            tip: `Filed ${quarterMonths(q.quarter)}\n${c.filed > 0 ? formatShareOf(c.decided, c.filed) : "None"} decided\n${formatInt(c.decided)} of ${formatInt(c.filed)}`,
            href: columnHref(q.quarter),
          };
        })}
      />
    </>
  );
}
