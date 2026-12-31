import { TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formatInt, formatWholeShare } from "@/lib/format";
import { yearMove } from "@/lib/officeWait";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { monthsPhrase, quarterMonths } from "@/lib/uscisQuarterlyShape";

/** One quarter's figure, oldest first; null where USCIS gave none. */
export interface YearPoint {
  fy: number;
  quarter: number;
  value: number | null;
}

const QUARTERS_DRAWN = 8;

/** The newest quarter with a figure and the same quarter a year before. */
function yearApart(points: readonly YearPoint[]) {
  const newest = [...points].reverse().find((p) => p.value !== null);
  const earlier = newest && points.find((p) => p.fy === newest.fy - 1 && p.quarter === newest.quarter);
  return { newest, earlier };
}

function Picture({ title, trend, points, words, label, unit, footer, tone }: { tone: "green" | "yellow"; title: string; trend: FigureTrend | null; points: readonly YearPoint[]; words: (n: number) => string; label: string; unit: string; footer: string }) {
  const columns: Column[] = points.slice(-QUARTERS_DRAWN).map((p, i, all) => {
    const months = quarterMonths(p.fy, p.quarter);
    return p.value === null
      ? { key: months, value: 0, gap: true, label: months, tip: `${months}\nNo figure from USCIS` }
      : { key: months, value: p.value, label: months, tip: `${months}\n${words(p.value)}`, now: tone === "green" && i === all.length - 1 };
  });
  if (columns.filter((c) => !c.gap).length < 2) return null;
  return (
    <div>
      <h3 className={CARD_TITLE}>{title}</h3>{" "}
      {trend ? <TrendChip className="mt-2" trend={trend} /> : null}{" "}
      <ColumnChartClient className="mt-4" columns={columns} tone={tone} label={label} unit={unit} first={columns[0]!.label} last={columns.at(-1)!.label} gapKey="No figure" height="h-40 sm:h-48" />{" "}
      <p className="mt-3 text-base leading-relaxed text-soft">
        <KeepWhole>{footer}</KeepWhole>
      </p>
    </div>
  );
}

/** Faster or slower than a year ago, and whether the pile grew: one picture each, the direction in colour and words. */
export function FormYear({ form, times, waiting }: { form: string; /** Months half were decided within. */ times: readonly YearPoint[]; waiting: readonly YearPoint[] }) {
  const t = yearApart(times);
  const w = yearApart(waiting);
  const timeGap = t.newest && t.earlier?.value != null ? Math.round((t.newest.value! - t.earlier.value) * 10) / 10 : null;
  const pile = yearMove(w.newest?.value, w.earlier?.value);
  const time = (
    t.newest ? (
      <Picture
        title={timeGap === null ? "Time to decide" : timeGap === 0 ? "About as fast as a year ago" : timeGap < 0 ? "Faster than a year ago" : "Slower than a year ago"}
        trend={timeGap === null || timeGap === 0 ? null : { dir: timeGap > 0 ? "up" : "down", tone: timeGap > 0 ? "bad" : "good", text: `${monthsPhrase(Math.abs(timeGap))} ${timeGap > 0 ? "longer" : "shorter"}` }}
        tone="green"
        points={times}
        words={(n) => `Half done within ${monthsPhrase(n)}`}
        label={`${form}: months half were decided within, each quarter`}
        unit="months"
        footer={`Half were done within ${monthsPhrase(t.newest.value!)} in ${quarterMonths(t.newest.fy, t.newest.quarter)}${t.earlier?.value != null ? `, ${monthsPhrase(t.earlier.value)} a year earlier` : ""}.`}
      />
    ) : null
  );
  const piles = (
    w.newest ? (
      <Picture
        title={!pile ? "Cases waiting" : pile.dir === "same" ? "The pile is about the same" : pile.dir === "up" ? "The pile is growing" : "The pile is shrinking"}
        trend={!pile || pile.dir === "same" ? null : { dir: pile.dir, tone: pile.dir === "up" ? "bad" : "good", text: `${formatWholeShare(pile.share)} ${pile.dir === "up" ? "more" : "fewer"} than a year ago` }}
        tone="yellow"
        points={waiting}
        words={(n) => `${formatInt(n)} waiting`}
        label={`${form}s waiting at each quarter's end`}
        unit="waiting"
        footer={`${formatInt(w.newest.value!)} were waiting at the end of ${quarterMonths(w.newest.fy, w.newest.quarter)}.`}
      />
    ) : null
  );
  if (!t.newest && !w.newest) return null;
  return (
    <section id="right-now" aria-labelledby="right-now-h" className="mt-12 scroll-mt-24">
      <h2 id="right-now-h" className={SECTION_TITLE}>
        Is it getting faster?
      </h2>{" "}
      <div className="mt-4 grid grid-cols-1 gap-10 [&>*]:min-w-0 md:grid-cols-2">
        {time} {piles}
      </div>
    </section>
  );
}
