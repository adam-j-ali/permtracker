"use client";

/**
 * How many of the appeals filed in each quarter are decided so far. The reader picks the quarter they filed in, and
 * whether the person is detained; both picks are in the address.
 */
import { ListPages } from "@/components/ui/list-pages";
import { QuarterTable } from "@/components/uscis/QuarterLoadParts";
import { ViewToggle } from "@/components/tools/ViewToggle";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { quarterCount, quarterMonths, type AppealQuarter, type Held } from "@/lib/eoirAppeals";
import { formatInt, formatShareOf } from "@/lib/format";
import { FIELD_BOX } from "@/lib/fieldBox";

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
  const listed = [...quarters].reverse().map((q) => ({ q, c: quarterCount(q, held) }));
  return (
    <>
      <div className="flex flex-wrap items-end gap-4">
        <label className="block text-sm font-bold">
          When the appeal was filed{" "}
          <select
            value={picked.quarter}
            onChange={(e) => patchAddress({ filed: e.target.value })}
            className={`mt-1 block ${FIELD_BOX}`}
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
      {/* A table, not columns: a newer appeal has had less time, so columns only ever fell toward today. */}
      <QuarterTable
        label="Each quarter's appeals and how many are decided so far"
        head={["Filed", "Decided", "Appeals"]}
        bodyId="appeal-quarters"
        dates
        keys={[
          listed.map(({ q }) => q.quarter),
          listed.map(({ c }) => (c.filed > 0 ? c.decided / c.filed : null)),
          listed.map(({ c }) => c.filed),
        ]}
        rows={listed.map(({ q, c }) => {
          return (
            <tr key={q.quarter} className="border-t border-border">
              <th scope="row" className="px-2 sm:px-3 py-2 font-semibold">{quarterMonths(q.quarter)}{" "}</th>
              <td className="px-2 sm:px-3 py-2 text-right font-bold tabular-nums">{c.filed > 0 ? formatShareOf(c.decided, c.filed) : "None filed"}{" "}</td>
              <td className="px-2 sm:px-3 py-2 text-right tabular-nums">{formatInt(c.filed)}{" "}</td>
            </tr>
          );
        })}
      />{" "}
      <ListPages listId="appeal-quarters" total={quarters.length} perPage={8} phonePerPage={6} paramKey="quarters" noun="quarters" />
    </>
  );
}
