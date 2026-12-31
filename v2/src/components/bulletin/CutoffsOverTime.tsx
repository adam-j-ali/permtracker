"use client";

/**
 * Several countries' cutoffs for one category, month by month, as steps: the bulletin's month across, the cutoff date
 * up, Current on its own line at the top. The words under the drawing carry the answer: each country's cutoff now, how
 * far it moved over the period and how often it went back or shut. Nothing here says what comes next.
 *
 * The page serves the starting category's last three years; every other pick is fetched once and kept. A fetch that
 * fails says so and leaves the drawing that was there.
 */
import { useEffect, useId, useRef, useState } from "react";

import { usePickedLine } from "@/components/bulletin/PickedLine";
import { ChartTips } from "@/components/data/ChartTips";
import { TrendChip } from "@/components/data/FigureRow";
import { ChoiceRow } from "@/components/ui/choice-row";
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import {
  cellsFor,
  cellsOf,
  LINE_COUNTRIES,
  periodMove,
  stepRuns,
  timesBackOrShut,
  unpackLine,
  type BulletinLine,
  type LineCells,
  type PackedLine,
} from "@/lib/bulletinLineHistory";
import { bulletinMonthLabel, CATEGORY_LABEL, COUNTRY_LABEL } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import { spanWords } from "@/lib/dolFormat";
import { FIELD_BOX } from "@/lib/fieldBox";
import { dataFetch } from "@/lib/net/dataFetch";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { parseCutoff, type CountryKey } from "@/lib/perm";
import { cn } from "@/lib/utils";
import { MONTH_NAMES, shiftMonth } from "@convex/lib/months";
import { dayFromNumber, dayNumber } from "@convex/lib/time";

type Chart = "finalAction" | "datesForFiling";

const CHARTS: readonly { key: Chart; label: string }[] = [
  { key: "finalAction", label: "Final action" },
  { key: "datesForFiling", label: "Dates for filing" },
];

/** Years back from the newest bulletin; null is the whole archive. */
const PERIODS: readonly { years: number | null; label: string }[] = [
  { years: 1, label: "1 year" },
  { years: 3, label: "3 years" },
  { years: 10, label: "10 years" },
  { years: null, label: "All" },
];

/** Each country keeps one colour and one mark in every view; the colours are the line charts' own (SeriesLines). */
const LOOK: Record<CountryKey, { ink: string; mark: string }> = {
  worldwide: { ink: "text-foreground", mark: "rounded-full" },
  india: { ink: "text-data-info-ink", mark: "rotate-45" },
  china: { ink: "text-data-warn-ink", mark: "" },
  philippines: { ink: "text-data-purple-ink", mark: "!bg-card !border-[3px] !border-current" },
  mexico: { ink: "text-data-good-ink", mark: "rounded-full !bg-card !border-[3px] !border-current" },
};

function Mark({ country, className }: { country: CountryKey; className?: string }) {
  return <span aria-hidden="true" className={cn("block size-3 border border-current bg-current", LOOK[country].ink, LOOK[country].mark, className)} />;
}

const AND = new Intl.ListFormat("en-US");
const keyOf = (category: string, country: CountryKey) => `${category}:${country}`;

interface View {
  category: string;
  countries: readonly CountryKey[];
  chart: Chart;
  years: number | null;
}

export function CutoffsOverTime({
  categories,
  served,
  newest,
}: {
  categories: readonly string[];
  served: { category: string; lines: Record<CountryKey, PackedLine> };
  /** The newest bulletin's month, YYYY-MM. */
  newest: string;
}) {
  const id = useId();
  const pick = usePickedLine();
  const [lines, setLines] = useState<ReadonlyMap<string, LineCells>>(
    () => new Map(LINE_COUNTRIES.map((c) => [keyOf(served.category, c), unpackLine(served.lines[c])])),
  );
  // What this chart was given of its own; until then it follows the card above.
  const [ownCategory, setOwnCategory] = useState<string | null>(null);
  const [ownCountries, setOwnCountries] = useState<readonly CountryKey[] | null>(null);
  const [chart, setChart] = useState<Chart>("finalAction");
  const [years, setYears] = useState<number | null>(3);
  const [followed, setFollowed] = useState(`${pick.category}:${pick.country}`);
  if (followed !== `${pick.category}:${pick.country}`) {
    setFollowed(`${pick.category}:${pick.country}`);
    setOwnCategory(null);
    setOwnCountries(null);
  }
  const category = ownCategory ?? (categories.includes(pick.category) ? pick.category : served.category);
  const countries = ownCountries ?? LINE_COUNTRIES.filter((c) => c === pick.country || c === "worldwide" || c === "india");
  const want: View = { category, countries, chart, years };

  // Three years and the month before them are in the served lines; a longer view needs the line from its start.
  const missing = countries.filter((c) => {
    const held = lines.get(keyOf(category, c));
    return !held || (!held.full && (years === null || years > 3));
  });
  const [drawn, setDrawn] = useState<View>(want);
  if (missing.length === 0 && JSON.stringify(drawn) !== JSON.stringify(want)) setDrawn(want);
  const view = missing.length === 0 ? want : drawn;

  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const asked = useRef(new Set<string>());
  const wanted = missing.map((c) => keyOf(category, c)).join(" ");
  useEffect(() => {
    if (!wanted) return;
    setFailed(false);
    for (const key of wanted.split(" ")) {
      if (asked.current.has(key)) continue;
      asked.current.add(key);
      const [cat, country] = key.split(":") as [string, CountryKey];
      void (async () => {
        try {
          const res = await dataFetch(`/api/bulletin-line?set=employment&category=${cat}&country=${country}`);
          const body = (await res.json()) as { ok: boolean; line?: BulletinLine };
          if (!res.ok || !body.ok || !body.line) throw new Error("no line");
          const cells = cellsOf(body.line);
          setLines((held) => new Map(held).set(key, cells));
        } catch {
          asked.current.delete(key);
          setFailed(true);
        }
      })();
    }
  }, [wanted, attempt]);

  return (
    <section id="compare" aria-labelledby={`${id}-title`} className="mt-12 scroll-mt-24">
      <h2 id={`${id}-title`} className={SECTION_TITLE}>
        Compare countries over time
      </h2>{" "}
      <div className="mt-4 grid grid-cols-1 gap-x-6 gap-y-4 lg:grid-cols-[minmax(0,20rem)_auto] lg:items-end [&>*]:min-w-0">
        <div>
          <label htmlFor={`${id}-category`} className="text-sm font-semibold">
            Category
          </label>{" "}
          <select id={`${id}-category`} value={category} onChange={(e) => setOwnCategory(e.target.value)} className={`mt-1 block w-full ${FIELD_BOX}`}>
            {categories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c] ?? c}
              </option>
            ))}
          </select>
        </div>{" "}
        <ChoiceRow label="Chart" hideLabel options={CHARTS.map((c) => ({ value: c.key, label: c.label }))} value={chart} onChange={setChart} />
      </div>{" "}
      <div role="group" aria-label="Countries of birth" className="mt-4 flex flex-wrap gap-2">
        {LINE_COUNTRIES.map((c) => {
          const on = countries.includes(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              // The last one stays on: an empty chart says nothing.
              disabled={on && countries.length === 1}
              onClick={() => setOwnCountries(on ? countries.filter((x) => x !== c) : LINE_COUNTRIES.filter((x) => x === c || countries.includes(x)))}
              className={cn(choiceVariants({ on }), "inline-flex items-center gap-2")}
            >
              {/* The mark keeps its own ground, so its colour reads on the lime. */}
              <span className="inline-flex size-5 shrink-0 items-center justify-center bg-card">
                <Mark country={c} />
              </span>{" "}
              {COUNTRY_LABEL[c]}
            </button>
          );
        })}
      </div>{" "}
      <ChoiceRow
        label="Period"
        hideLabel
        className="mt-4"
        options={PERIODS.map((p) => ({ value: String(p.years), label: p.label }))}
        value={String(years)}
        onChange={(v) => setYears(PERIODS.find((p) => String(p.years) === v)!.years)}
      />{" "}
      <p role="status" className={cn("text-base font-semibold", missing.length > 0 ? "mt-4" : "sr-only")}>
        {missing.length === 0 ? "" : failed ? "Those cutoffs couldn't be read, so the chart still shows your last pick." : "Reading the bulletins..."}
      </p>{" "}
      {failed && missing.length > 0 ? (
        <button type="button" onClick={() => setAttempt((n) => n + 1)} className="link inline-flex min-h-11 items-center text-base">
          Try again
        </button>
      ) : null}{" "}
      <Drawing view={view} lines={lines} newest={newest} />
    </section>
  );
}

const shortMonthName = (ym: string) => `${MONTH_NAMES[Number(ym.slice(5, 7)) - 1]!.slice(0, 3)} ${ym.slice(0, 4)}`;

/** Round dates inside the range for the scale: years, or quarters when the range is under two years. */
export function dateTicks(lo: number, hi: number): { at: number; label: string }[] {
  const ym = (n: number) => dayFromNumber(n).slice(0, 7);
  const years = (hi - lo) / 365;
  const every = years > 2 ? 12 * Math.ceil(years / 5) : years > 1 ? 6 : years > 0.4 ? 3 : 1;
  const out: { at: number; label: string }[] = [];
  for (let month = shiftMonth(ym(lo), 1); dayNumber(`${month}-01`) <= hi; month = shiftMonth(month, 1)) {
    const index = Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
    if (index % every === 0) out.push({ at: dayNumber(`${month}-01`), label: every >= 12 ? month.slice(0, 4) : shortMonthName(month) });
  }
  return out;
}

/** How often the line went back and how often it shut, said apart. */
function backWords({ back, shut }: { back: number; shut: number }): string {
  const times = (n: number) => (n === 1 ? "once" : n === 2 ? "twice" : `${n} times`);
  if (back && shut) return `Went back ${times(back)} and was unavailable ${times(shut)}.`;
  if (back) return `Went back ${times(back)}.`;
  if (shut) return `Was unavailable ${times(shut)}.`;
  return "Never went back and was never unavailable.";
}

function Drawing({ view, lines, newest }: { view: View; lines: ReadonlyMap<string, LineCells>; newest: string }) {
  const held = view.countries.map((c) => ({ country: c, line: lines.get(keyOf(view.category, c))! }));
  // All runs from the oldest bulletin that lists one of these lines.
  const listedFrom = held.map(({ line }) => line.from).sort()[0]!;
  const from = view.years === null ? listedFrom : shiftMonth(newest, -view.years * 12);
  const months: string[] = [];
  for (let m = from; m <= newest; m = shiftMonth(m, 1)) months.push(m);
  const n = months.length;

  const rows = held.map(({ country, line }) => {
    const cells = cellsFor(line, view.chart, months);
    // Over the whole archive a line is measured from the first bulletin that lists it.
    const start = view.years === null ? Math.max(0, cells.findIndex((c) => c !== "")) : 0;
    return { country, cells, start, span: cells.slice(start) };
  });

  const dates = rows.flatMap((r) => r.cells.flatMap((c) => {
    const p = parseCutoff(c);
    return p?.kind === "date" ? [dayNumber(p.iso)] : [];
  }));
  const anyCurrent = rows.some((r) => r.cells.includes("C"));
  const low = dates.length > 0 ? Math.min(...dates) : 0;
  const high = dates.length > 0 ? Math.max(...dates) : 0;
  const pad = Math.max(30, (high - low) * 0.06);
  const lo = low - pad;
  const hi = high + pad;
  const CURRENT_AT = 6;
  const top = anyCurrent ? 18 : 2;
  const x = (i: number) => Math.round((i / n) * 10_000) / 100;
  const y = (iso: string | null) => (iso === null ? CURRENT_AT : Math.round((top + (1 - (dayNumber(iso) - lo) / (hi - lo)) * (98 - top)) * 100) / 100);
  const yTicks = dates.length > 0 ? dateTicks(lo, hi) : [];
  const xTicks = [...new Set([0, Math.round((n - 1) / 3), Math.round(((n - 1) * 2) / 3), n - 1])];
  const word = (cell: string) => cutoffLabel(parseCutoff(cell));
  // Countries whose line is the same in every month drawn: only the last one painted can be seen.
  // Not Map.groupBy: older Chrome has none.
  const same = new Map<string, typeof rows>();
  for (const r of rows) same.set(r.cells.join(), [...(same.get(r.cells.join()) ?? []), r]);
  const stacked = [...same.values()].filter((g) => g.length > 1);
  const chartName = CHARTS.find((c) => c.key === view.chart)!.label;
  const label = `${CATEGORY_LABEL[view.category] ?? view.category}, ${chartName.toLowerCase()} cutoffs by country, ${bulletinMonthLabel(from)} to ${bulletinMonthLabel(newest)}`;

  return (
    <div className="mt-6">
      <p className="text-sm text-soft">{`${chartName} cutoff date, by bulletin month`}</p>{" "}
      <div className="mt-2 grid grid-cols-[4.75rem_minmax(0,1fr)] gap-x-2 [&>*]:min-w-0">
        <div aria-hidden="true" className="relative h-64 text-sm tabular-nums text-soft">
          {anyCurrent ? (
            <span className="absolute right-2 -translate-y-1/2 font-semibold text-foreground" style={{ top: `${CURRENT_AT}%` }}>
              Current{" "}
            </span>
          ) : null}
          {yTicks.map((t) => (
            <span key={t.at} className="absolute right-2 -translate-y-1/2 whitespace-nowrap" style={{ top: `${top + (1 - (t.at - lo) / (hi - lo)) * (98 - top)}%` }}>
              {t.label}{" "}
            </span>
          ))}
        </div>{" "}
        <ChartTips label={label}>
          <div className="relative h-64 border-b-2 border-foreground">
            {anyCurrent ? <span aria-hidden="true" className="absolute inset-x-0 border-t-2 border-dashed border-foreground" style={{ top: `${CURRENT_AT}%` }} /> : null}
            {yTicks.map((t) => (
              <span key={t.at} aria-hidden="true" className="absolute inset-x-0 border-t border-foreground/15" style={{ top: `${top + (1 - (t.at - lo) / (hi - lo)) * (98 - top)}%` }} />
            ))}
            <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              {rows.map((r) => (
                <path
                  key={r.country}
                  data-country={r.country}
                  d={stepRuns(r.cells)
                    .map((run) => run.map((s, i) => `${i === 0 ? `M${x(s.start)} ${y(s.iso)}` : `V${y(s.iso)}`}H${x(s.end)}`).join(""))
                    .join("")}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3"
                  vectorEffect="non-scaling-stroke"
                  className={LOOK[r.country].ink}
                />
              ))}
            </svg>
            {/* A mark where a run of the line starts and on the newest bulletin: between them the steps speak. Over a
                long view those starts pile up, so each line gets a few, set apart from the other countries'. */}
            {rows.flatMap((r, k) => {
              const runs = stepRuns(r.cells);
              const newestDrawn = runs.at(-1)?.at(-1);
              const every = Math.ceil(n / 4);
              const at =
                n <= 40
                  ? runs.map((run) => ({ i: run[0]!.start, iso: run[0]!.iso }))
                  : runs.flat().flatMap((s) => {
                      const first = Math.round((every * (k + 1)) / (rows.length + 1));
                      const out: { i: number; iso: string | null }[] = [];
                      for (let i = first; i < n - 1; i += every) if (i >= s.start && i < s.end) out.push({ i, iso: s.iso });
                      return out;
                    });
              if (newestDrawn?.end === n && !at.some((m) => m.i === n - 1)) at.push({ i: n - 1, iso: newestDrawn.iso });
              return at.map(({ i, iso }) => (
                <span key={`${r.country}-${months[i]}`} data-mark={r.country} className="absolute -ml-1.5 -mt-1.5" style={{ left: `${x(i)}%`, top: `${y(iso)}%` }}>
                  <Mark country={r.country} />
                </span>
              ));
            })}
            {/* One full-height target a bulletin, over the lines. */}
            <div className="absolute inset-0 flex">
              {months.map((m, i) => (
                <span
                  key={m}
                  data-tip={[`${bulletinMonthLabel(m)} bulletin`, ...rows.map((r) => `${COUNTRY_LABEL[r.country]}: ${word(r.cells[i]!)}`)].join("\n")}
                  data-href={`/visa-bulletin/${m}`}
                  data-open={bulletinMonthLabel(m)}
                  className="min-w-0 flex-1 cursor-pointer"
                />
              ))}
            </div>
          </div>
          <div aria-hidden="true" className="relative h-7 text-sm text-soft">
            {xTicks.map((i, k) => (
              <span
                key={i}
                className={cn("absolute top-1 whitespace-nowrap", k === 0 ? "" : k === xTicks.length - 1 ? "-translate-x-full" : "-translate-x-1/2 max-sm:hidden")}
                style={{ left: `${k === xTicks.length - 1 ? 100 : x(i)}%` }}
              >
                {shortMonthName(months[i]!)}{" "}
              </span>
            ))}
          </div>
        </ChartTips>
      </div>{" "}
      {stacked.map((g) => (
        <p key={g[0]!.country} className="mt-2 text-base text-soft">
          {`${AND.format(g.map((r) => COUNTRY_LABEL[r.country]))} had the same dates in every month shown, so their lines lie on each other.`}
        </p>
      ))}{" "}
      <ul className="mt-6 border-t-2 border-border">
        {rows.map((r) => {
          const moved = periodMove(r.span);
          const since = shortMonthName(months[r.start]!);
          const ends = [parseCutoff(r.span[0]), parseCutoff(r.span.at(-1))].map((c) => (c?.kind === "date" ? c.iso : ""));
          const trend =
            moved === null || moved === 0
              ? null
              : {
                  dir: moved > 0 ? ("up" as const) : ("down" as const),
                  tone: moved > 0 ? ("good" as const) : ("bad" as const),
                  text: `Moved ${moved > 0 ? "forward" : "back"} ${spanWords(ends[0]!, ends[1]!)}`,
                };
          return (
            <li key={r.country} data-row={r.country} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border py-3">
              <span className="flex min-w-48 items-center gap-2 text-base font-bold">
                <Mark country={r.country} /> {COUNTRY_LABEL[r.country]}
              </span>{" "}
              <span className="min-w-28 font-mono text-base font-bold tabular-nums">{word(r.cells[n - 1]!)}</span>{" "}
              <span className="flex flex-wrap items-center gap-2 text-base">
                {trend ? <TrendChip trend={trend} /> : null}{" "}
                <span>
                  {keepWhole(
                    moved === null
                      ? `It was ${word(r.span[0] ?? "")} in the ${since} bulletin and is ${word(r.cells[n - 1]!)} now.`
                      : moved === 0
                        ? `Same date as in the ${since} bulletin.`
                        : `since the ${since} bulletin.`,
                  )}
                </span>{" "}
                <span className="text-soft">{backWords(timesBackOrShut(r.span))}</span>
              </span>
            </li>
          );
        })}
      </ul>{" "}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Bulletin{" "}</th>
              {rows.map((r) => (
                <th key={r.country} scope="col">{COUNTRY_LABEL[r.country]}{" "}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {months.map((m, i) => (
              <tr key={m}>
                <th scope="row">{bulletinMonthLabel(m)}{" "}</th>
                {rows.map((r) => (
                  <td key={r.country}>{word(r.cells[i]!)}{" "}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
