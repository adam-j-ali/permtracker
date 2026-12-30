/**
 * What stands beside the N-400 estimate, all from the same counts: the offices where someone filing now waits the least
 * and the most, what one office receives against what it decides, its line month by month with the year ahead, and
 * military N-400s against everyone else's.
 */

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { SeriesLines, type SeriesDef, type SeriesPoint } from "@/components/data/SeriesLines";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import type { MilitaryRow } from "@/lib/db/n400Offices";
import { formatInt } from "@/lib/format";
import { QUARTER_MONTHS, waitingAhead, yearAhead, type N400Line, type OfficeMonth } from "@/lib/n400Line";
import { n400Place, type OfficeWait } from "@/lib/n400Offices";
import { n400OfficeHref } from "@/lib/uscisOffices";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { monthTick, monthYear } from "@convex/lib/months";

const SHOWN = 6;

/** The offices with the shortest and longest waits for someone filing now, on one scale. */
export function OfficeWaits({ waits }: { waits: readonly OfficeWait[] }) {
  const longest = waits.at(-1);
  if (!longest || waits.length < SHOWN * 2) return null;
  const row = (tone: BarRow["tone"]) => ({ code, months }: OfficeWait): BarRow => ({
    key: code, label: n400Place(code), value: months, text: monthsPhrase(months), tone, href: n400OfficeHref(code) ?? undefined,
  });
  const lists: [string, BarRow[]][] = [
    ["Shortest", waits.slice(0, SHOWN).map(row("green"))],
    ["Longest", waits.slice(-SHOWN).reverse().map(row("yellow"))],
  ];
  return (
    <div className="@container mt-4">
      <div className="grid gap-x-10 gap-y-8 @4xl:grid-cols-2">
        {lists.map(([title, rows]) => (
          <div key={title} className="min-w-0">
            <h3 className="font-heading text-lg font-bold">{title}</h3>{" "}
            <BarRows className="mt-3" rows={rows} max={longest.months} label={`${title} N-400 waits for someone filing now, by field office`} />{" "}
          </div>
        ))}
      </div>
    </div>
  );
}

/** What comes in against what's decided, a month, over the last year. */
export function LineGrowth({ line, place }: { line: N400Line; place: string }) {
  const year = yearAhead(line);
  if (!year) return null;
  const rows: BarRow[] = [
    { key: "in", label: "Received a month", value: year.received, text: formatInt(year.received), tone: "blue" },
    { key: "out", label: "Decided a month", value: year.decided, text: formatInt(year.decided), tone: "green" },
  ];
  return <BarRows className="mt-4 max-w-3xl" rows={rows} label={`N-400s received and decided a month in ${place}, over the last 12 months`} inline />;
}

const FLOW: SeriesDef[] = [
  { key: "received", label: "Received", look: "blue" },
  { key: "decided", label: "Decided", look: "green" },
];
const WAITING: SeriesDef[] = [
  { key: "waiting", label: "Waiting", look: "yellow" },
  { key: "year", label: "At the last 12 months' speed", look: "yellow", ahead: true },
  { key: "before", label: "At the speed of the year before", look: "green", ahead: true },
];
/** Fewer months than this is a point or two, no line. */
const MONTHS_TO_DRAW = 6;

const monthPoint = (month: string, values: SeriesPoint["values"]): SeriesPoint => ({ key: month, label: monthYear(month) ?? month, tick: monthTick(month) ?? month, values });

/**
 * An office's N-400s, or the whole country's (`national`), month by month: received against decided, then what's waiting,
 * carried a year ahead at two speeds.
 */
export function LineMonths({ months, line, place, national = false }: { months: readonly OfficeMonth[]; line: N400Line; place: string; national?: boolean }) {
  if (months.length < MONTHS_TO_DRAW) return null;
  const [year, before] = [waitingAhead(line, "year"), waitingAhead(line, "before")];
  const last = months.length - 1;
  const printed = monthYear(line.quarterEnd.slice(0, 7));
  const counted = national
    ? `USCIS counts what's waiting at each quarter's end. The months between, and after ${printed}, are worked out from its monthly counts.`
    : `USCIS counts each office by quarter, and we share a quarter into its months the way the whole country's fell. The months after ${printed} are worked out from the national count.`;
  const waiting = [
    // The lines ahead leave from the last month counted.
    ...months.map((m, i) => monthPoint(m.month, { waiting: m.waiting, year: i === last ? m.waiting : null, before: i === last && before.length > 0 ? m.waiting : null })),
    ...year.map((m, i) => monthPoint(m.month, { waiting: null, year: m.waiting, before: before[i]?.waiting ?? null })),
  ];
  return (
    <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-10 lg:grid-cols-2 [&>*]:min-w-0">
      <div>
        <h3 className="font-heading text-lg font-bold">Received and decided each month</h3>{" "}
        <SeriesLines className="mt-3" points={months.map((m) => monthPoint(m.month, { received: m.received, decided: m.decided }))} series={FLOW} label={`N-400s received and decided each month in ${place}`} unit="Cases a month" counts={["case", "cases"]} />
      </div>{" "}
      <div>
        <h3 className="font-heading text-lg font-bold">Waiting, and the year ahead</h3>{" "}
        <SeriesLines className="mt-3" points={waiting} series={before.length > 0 ? WAITING : WAITING.slice(0, 2)} label={`N-400s waiting in ${place} at each month's end, and a year ahead at two speeds`} unit="Cases waiting" counts={["case", "cases"]} />
      </div>{" "}
      <p className="text-base leading-relaxed text-muted-foreground lg:col-span-2">
        {keepWhole(`${counted} The dashed lines are sums, not USCIS's plans.`)}
      </p>
    </div>
  );
}

/** How many months of work a waiting count is, at the speed of its own quarter; null when a cell is withheld or none were decided. */
export function monthsOfWork(row: Pick<MilitaryRow, "pending" | "decided"> | undefined): number | null {
  return row?.pending && row.decided ? Math.round(row.pending / (row.decided / QUARTER_MONTHS)) : null;
}

/** Military N-400s against everyone else's by how long the waiting ones take to work through, then the offices holding most. */
export function MilitaryLine({ military, others, offices }: { military: number; others: number; offices: readonly MilitaryRow[] }) {
  const work: BarRow[] = [
    { key: "military", label: "Military", value: military, text: monthsPhrase(military), tone: "primary" },
    { key: "others", label: "Everyone else", value: others, text: monthsPhrase(others), tone: "blue" },
  ];
  const busiest = offices
    .filter((r) => r.pending !== null && n400OfficeHref(r.code))
    .sort((a, b) => b.pending! - a.pending!)
    .slice(0, SHOWN)
    .map((r): BarRow => ({ key: r.code, label: n400Place(r.code), value: r.pending, text: formatInt(r.pending!), tone: "primary", href: n400OfficeHref(r.code)! }));
  return (
    <>
      <BarRows className="mt-4 max-w-3xl" rows={work} label="Months of work waiting, military N-400s and everyone else's" inline />{" "}
      <h3 className="mt-8 font-heading text-lg font-bold">
        <KeepWhole>{"Where most military N-400s are waiting"}</KeepWhole>
      </h3>{" "}
      <BarRows className="mt-3 max-w-3xl" rows={busiest} label="Military N-400s waiting, by field office" inline />
    </>
  );
}
