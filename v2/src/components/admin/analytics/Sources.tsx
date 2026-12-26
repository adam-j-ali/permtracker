import type { Growth, GrowthDay, VisitFrom } from "@convex/lib/growthShape";
import { BarRows } from "@/components/data/BarRows";
import { LineChart } from "@/components/numbers/LineChart";
import { daysEnding, sumOf } from "@/lib/admin/growth";
import { formatInt } from "@/lib/format";
import { Part } from "./Part";
import { VISIT_FROM } from "./words";

/** A source's visitors over some days, leaving out the days with no visit counts. */
const fromSum = (rows: readonly GrowthDay[] | null, from: VisitFrom) => (rows ?? []).reduce((n, r) => n + (r.visits?.from[from] ?? 0), 0);

export function Sources({ growth }: { growth: Growth }) {
  const current = daysEnding(growth, 30, 1);
  const previous = daysEnding(growth, 30, 31);
  const readDays = (rows: GrowthDay[] | null) => (rows ?? []).filter((r) => r.visits).length;
  const comparable = readDays(current) === 30 && readDays(previous) === 30;
  const rows = (Object.keys(VISIT_FROM) as VisitFrom[])
    .map((from) => {
      const now = fromSum(current, from);
      return { key: from, label: VISIT_FROM[from], sub: comparable ? `${formatInt(fromSum(previous, from))} in the 30 days before` : undefined, value: now, text: formatInt(now), tone: "blue" as const };
    })
    .sort((a, b) => b.value - a.value);
  const google = growth.days.slice(-90);
  const line = (key: "googleClicks" | "googleShown") =>
    google.flatMap((d) => {
      const value = d.visits?.[key];
      return value === null || value === undefined ? [] : [{ date: d.day, value }];
    });
  const clicks = line("googleClicks");
  const shown = line("googleShown");
  const clicked = sumOf(current, (d) => d.visits?.googleClicks ?? null);
  return (
    <Part
      id="sources-h"
      title="Where visitors come from"
      note={comparable ? "The last 30 whole days." : "The last 30 whole days. There isn't a full 30 days before them to compare with yet."}
    >
      {readDays(current) === 0 ? (
        <p className="text-base text-muted-foreground">Waiting for the first visit counts.</p>
      ) : (
        <BarRows rows={rows} label="Visitors by where they came from" />
      )}{" "}
      <div className="mt-6 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
        {[
          { title: "Clicks from Google", points: clicks, noun: "clicks" },
          { title: "Times Google showed us", points: shown, noun: "showings" },
        ].map((g) => (
          <div key={g.title}>
            <h3 className="text-base font-bold">{g.title}</h3>{" "}
            {g.points.length < 2 ? (
              <p className="mt-2 text-base text-muted-foreground">Waiting for Google&apos;s figures.</p>
            ) : (
              <LineChart className="mt-2" points={g.points} label={`${g.title} by day`} noun={g.noun} surface="card" />
            )}
          </div>
        ))}
      </div>{" "}
      {clicks.length > 1 ? (
        <p className="mt-2 text-sm text-muted-foreground">
          {`Google reports a few days late, so the newest days aren't here yet.${clicked === null ? "" : ` ${formatInt(clicked)} clicks in the 30 days.`}`}
        </p>
      ) : null}
    </Part>
  );
}
