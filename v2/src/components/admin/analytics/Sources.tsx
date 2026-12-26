import type { Growth, GrowthDay, VisitFrom } from "@convex/lib/growthShape";
import { BarRows } from "@/components/data/BarRows";
import { LineChart } from "@/components/numbers/LineChart";
import { daysEnding } from "@/lib/admin/growth";
import type { GoogleDay } from "@/lib/db/googleDays";
import { formatMonthDay } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { Part } from "./Part";
import { VISIT_FROM } from "./words";

/** A source's page views over some days, leaving out the days with none counted. */
const fromSum = (rows: readonly GrowthDay[] | null, from: VisitFrom) => (rows ?? []).reduce((n, r) => n + (r.visits?.from[from] ?? 0), 0);

export function Sources({ growth, google }: { growth: Growth; google: readonly GoogleDay[] }) {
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
  const recent = google.slice(-90);
  const last = recent[recent.length - 1];
  const graphs = [
    { title: "Clicks from Google", noun: "clicks", points: recent.map((d) => ({ date: d.day, value: d.clicks })) },
    { title: "Times Google showed us", noun: "showings", points: recent.map((d) => ({ date: d.day, value: d.shown })) },
  ];
  return (
    <Part
      id="sources-h"
      title="Where visitors come from"
      note={`Page views in the last 30 whole days, without the ones a script makes (Chrome on Linux, coming from no link).${comparable ? "" : " There isn't a full 30 days before them to compare with yet."}`}
    >
      {readDays(current) === 0 ? (
        <p className="text-base text-muted-foreground">Waiting for the first page view counts.</p>
      ) : (
        <BarRows rows={rows} label="Page views by where they came from" />
      )}{" "}
      <div className="mt-6 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
        {graphs.map((g) => (
          <div key={g.title}>
            <h3 className="text-base font-bold">{g.title}</h3>{" "}
            {g.points.length < 2 ? (
              <p className="mt-2 text-base text-muted-foreground">Waiting for Google&apos;s figures.</p>
            ) : (
              <LineChart className="mt-2" points={g.points} label={`${g.title} by day`} noun={g.noun} />
            )}
          </div>
        ))}
      </div>{" "}
      {last && recent.length > 1 ? <p className="mt-2 text-sm text-muted-foreground">{`Google's figures run through ${formatMonthDay(last.day)}.`}</p> : null}
    </Part>
  );
}
