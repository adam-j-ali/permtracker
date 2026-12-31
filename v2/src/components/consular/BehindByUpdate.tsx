"use client";

import { MonthFrameBoxes, useMonthFrame } from "@/components/data/MonthFrame";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { FigurePlate } from "@/components/tools/FigurePlate";

/**
 * How many months back NVC was scheduling at each of State's updates, one chart per kind of case. Every update is drawn
 * until a reader picks the months the updates came in. A column's `key` is the update's day (`YYYY-MM-DD`).
 */
export function BehindByUpdate({ categories, post }: { categories: { name: string; columns: Column[] }[]; post: string }) {
  const all = categories[0]!.columns;
  const first = all[0]!.key.slice(0, 7);
  const newest = all[all.length - 1]!.key.slice(0, 7);
  const { pick, span, set } = useMonthFrame(first, newest);
  const within = (c: Column) => !span || (c.key.slice(0, 7) >= span.from && c.key.slice(0, 7) <= span.to);
  const updates = all.filter(within);
  return (
    <FigurePlate
      title="How far back NVC was scheduling, update by update"
      subject={updates.length ? `State's updates of ${updates[0]!.label} to ${updates.at(-1)!.label}` : "No update in those months"}
      caption="Each column is one of State's monthly updates: how many months before it the cases NVC was scheduling were completed. No column means the post had no backlog on paper. The newest is lime. A dashed outline is an update with no month shown."
      source="U.S. Department of State, IV Scheduling Status Tool"
      className="mt-10"
    >
      <div className="mb-5">
        <MonthFrameBoxes pick={pick} set={set} first={first} newest={newest} usual="Every update held" label="Pick the months of State's updates" />
      </div>{" "}
      {updates.length ? (
        <div className="grid grid-cols-1 gap-8 md:grid-cols-3 [&>*]:min-w-0">
          {categories.map((c) => {
            const columns = c.columns.filter(within);
            return (
              <div key={c.name}>
                <p className="font-heading text-lg font-bold">{c.name}</p>{" "}
                {columns.every((col) => col.gap || col.value === 0) ? (
                  // A chart of nothing says so in words.
                  <p className="mt-3 text-base text-muted-foreground">
                    {columns.every((col) => col.gap) ? "State showed no month for this in these updates." : "No backlog on paper at any of these updates."}
                  </p>
                ) : (
                  <ColumnChart
                    columns={columns}
                    label={`${post}, ${c.name}: months back NVC was scheduling at each update`}
                    first={columns[0]!.label ?? ""}
                    last={columns.at(-1)!.label ?? ""}
                    unit="months back"
                    className="mt-3"
                    gapKey="No month shown"
                  />
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-base text-muted-foreground" aria-live="polite">State posted no update in those months. Pick others.</p>
      )}
    </FigurePlate>
  );
}
