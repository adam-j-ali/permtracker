"use client";

import { MoreText } from "@/components/data/MoreText";
import { useMemo, type ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { missFrom } from "@/lib/bulletinCheck";
import type { BulletinCheck } from "@/lib/bulletinCheck";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { monthWindow } from "@/lib/greenCard/home";
import { LINE_CATEGORIES, estimateLine, rangeText, type LineCategory, type LineSnapshot } from "@/lib/greenCardLine";
import { plausibleRange } from "@/lib/greenCardLineCompare";
import { computeI485Position, type I485CellTable } from "@/lib/i485/position";
import { estimatePriorityDate, type BulletinMonth, type ChartKind, type PaceBasis, type PriorityDateEstimate } from "@/lib/perm";
import { PLACE_SECTION, filingVerdict, gapWords, i485LineOf, placeLineName, reachOf, type Reach } from "@/lib/placeInLine";
import { USCIS_CHARTS_URL, type UscisChart } from "@/lib/uscisCharts";
import { cn } from "@/lib/utils";
import { daysBetween } from "@convex/lib/time";

import { usePlaceInLine } from "./PlaceInLineContext";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The answer on the place-in-line page's first screen, for the line and date asked at the top: where the date stands
 * on both bulletin charts, the chart USCIS takes I-485s by this month, the people ahead in the whole line, the I-485s
 * pending ahead, and when the date should come current. Every figure comes from the engine its own section uses
 * (estimatePriorityDate, estimateLine, computeI485Position, the planner's bulletinReach), so the top and the section
 * below it can't disagree; each tile links the section that shows its working.
 */

export interface PlaceInLineAnswerProps {
  bulletins: readonly BulletinMonth[];
  /** USCIS's month and the chart it takes employment-based I-485s by; null when its notice couldn't be read. */
  uscis: { month: string; employment: UscisChart | null } | null;
  /** Each line's final action pace and its dates for filing pace, keyed `${category}|${country}` in bulletin keys. */
  pace: Record<string, PaceBasis>;
  filingPace: Record<string, PaceBasis>;
  /** The newest bulletin both paces end at, `YYYY-MM`. */
  paceMonth: string | null;
  check: BulletinCheck | null;
  snapshot: LineSnapshot;
  cells: I485CellTable;
  /** USCIS's as-of day for the I-485 inventory, `YYYY-MM-DD`. */
  i485AsOf: string | null;
  /** `YYYY-MM-DD`, decided on the server so the client renders the same day. */
  today: string;
}

type Tone = "good" | "wait" | "bad" | "plain";

const TONE_BAR: Record<Tone, string> = {
  good: "border-t-data-good-ink",
  wait: "border-t-data-warn",
  bad: "border-t-data-bad-ink",
  plain: "border-t-border",
};

const HEAD_BG: Record<Tone, string> = {
  good: "bg-soft-good",
  wait: "bg-soft-wait",
  bad: "bg-soft-bad",
  plain: "bg-sage",
};

const CHART_WORDS: Record<ChartKind, { name: string; does: string }> = {
  finalAction: { name: "Final action date", does: "When a green card can be approved" },
  datesForFiling: { name: "Dates for filing", does: "When an I-485 can be filed, in months USCIS takes this chart" },
};

/** One chart's cutoff for the line and the date against it. */
function chartTile(e: PriorityDateEstimate | null, pd: string | null): { value: string; note: string; tone: Tone } {
  const latest = e?.latest ?? null;
  if (!e || !latest) return { value: "Not printed", note: "The bulletins held here print no cutoff for this line.", tone: "plain" };
  if (latest.kind === "unavailable") return { value: "No visa numbers", note: "Printed U: no priority date is current this month.", tone: "bad" };
  if (latest.kind === "current") return { value: "Current", note: "Open to every priority date.", tone: "good" };
  if (!pd) return { value: formatAsOf(latest.iso) ?? latest.iso, note: "Priority dates earlier than this are current.", tone: "plain" };
  if (e.isCurrent) return { value: formatAsOf(latest.iso) ?? latest.iso, note: "Your date is earlier: current.", tone: "good" };
  const late = e.daysFromCutoff === null ? null : -e.daysFromCutoff;
  return {
    value: formatAsOf(latest.iso) ?? latest.iso,
    note: late === 0 ? "Your date is the cutoff day itself, which isn't current yet." : late === null ? "Not current yet." : `Your date is ${gapWords(late)} later: not current yet.`,
    tone: "wait",
  };
}

/**
 * How far the newest cutoff moved from the bulletin before it, both as State printed them. Null unless both are dates.
 */
function movedWords(e: PriorityDateEstimate | null): string | null {
  const [before, latest] = e?.history.slice(-2) ?? [];
  if (!before || !latest || before.cutoff.kind !== "date" || latest.cutoff.kind !== "date") return null;
  const moved = daysBetween(before.cutoff.iso, latest.cutoff.iso);
  const since = `the ${formatMonth(before.bulletinMonth)} bulletin`;
  if (moved === 0) return `It didn't move from ${since}.`;
  return `It moved ${moved > 0 ? "forward" : "back"} ${gapWords(Math.abs(moved))} from ${since}.`;
}

/** The middle of the range, as one month and how many months past the newest bulletin it falls. */
function likelyWords(r: Reach | null, paceMonth: string | null): string | null {
  if (r?.kind !== "window" || !paceMonth) return null;
  const months = Math.max(1, Math.round(r.months.mid));
  return `Most likely ${monthWindow(r.mid, r.mid)}, about ${months.toLocaleString("en-US")} ${months === 1 ? "month" : "months"} after the ${formatMonth(paceMonth)} bulletin.`;
}

function reachWords(r: Reach | null): string {
  if (!r) return "No pace for this line";
  if (r.kind === "now") return "Now";
  if (r.kind === "shut") return "When numbers return";
  if (r.kind === "stalled") return "Barely moving";
  return monthWindow(r.low, r.high);
}

function Tile({
  label,
  sub,
  value,
  note,
  tone = "plain",
  href,
  linkText,
}: {
  label: string;
  sub?: string;
  value: ReactNode;
  note: ReactNode;
  tone?: Tone;
  href?: string;
  linkText?: string;
}) {
  return (
    <div className={cn("border-t-4 bg-card p-4 sm:p-5", TONE_BAR[tone])}>
      <dt className="text-sm">
        <span className="block font-bold">{keepWhole(label)}</span>
        {sub ? (
          <>
            {" "}
            <span className="block text-soft">{keepWhole(sub)}</span>
          </>
        ) : null}
      </dt>{" "}
      <dd className="mt-2">
        <span className="block font-heading text-2xl font-bold leading-tight tabular-nums">{value}</span>{" "}
        <span className="mt-1 block text-base leading-relaxed text-soft">{typeof note === "string" ? keepWhole(note) : note}</span>
        {href ? (
          <>
            {" "}
            <a href={href} className="link mt-1 inline-flex min-h-11 items-center font-semibold">
              {linkText}
            </a>
          </>
        ) : null}
      </dd>
    </div>
  );
}

export function PlaceInLineAnswer({
  bulletins,
  uscis,
  pace,
  filingPace,
  paceMonth,
  check,
  snapshot,
  cells,
  i485AsOf,
  today,
}: PlaceInLineAnswerProps) {
  const linked = usePlaceInLine();
  const category = linked?.category ?? "EB2";
  const country = linked?.country ?? "india";
  const asked = linked?.priorityDate ?? "";
  const wellFormed = /^\d{4}-\d{2}-\d{2}$/.test(asked);
  // A priority date is a day that has happened: one in the future is withheld, never compared.
  const future = wellFormed && asked > today;
  const pd = wellFormed && !future ? asked : null;

  const [fa, dff] = useMemo(() => {
    const read = (chart: ChartKind) => {
      try {
        // Without a date, today's stands in: only the newest cutoff is read, which doesn't depend on the date.
        return estimatePriorityDate({ priorityDate: pd ?? today, category, country, chart, bulletins });
      } catch {
        return null;
      }
    };
    return [read("finalAction"), read("datesForFiling")] as const;
  }, [pd, today, category, country, bulletins]);

  const filing = pd ? filingVerdict(bulletins, uscis?.month ?? null, uscis?.employment ?? null, category, country, pd) : null;

  const line = useMemo(() => {
    if (!pd || !(LINE_CATEGORIES as readonly string[]).includes(category)) return null;
    return estimateLine({ category: category as LineCategory, country, priorityDate: pd }, snapshot);
  }, [pd, category, country, snapshot]);

  const i485 = useMemo(() => {
    const pair = i485LineOf(category, country);
    const year = pd ? Number(pd.slice(0, 4)) : 0;
    const month = pd ? Number(pd.slice(5, 7)) : 1;
    return computeI485Position(cells, pair.country, pair.category, year, month);
  }, [pd, category, country, cells]);

  const key = `${category}|${country}`;
  const finalReach = pd && paceMonth ? reachOf(pace[key], pd, paceMonth, missFrom(check)) : null;
  // The backtest measured the final action chart's pace only, so the filing chart's month carries no range.
  const filingReach = pd && paceMonth ? reachOf(filingPace[key], pd, paceMonth, null) : null;

  const name = placeLineName(category, country);
  const bulletinMonth = fa?.asOfBulletin ?? dff?.asOfBulletin ?? null;
  const faTile = chartTile(fa, pd);
  const moved = movedWords(fa);
  const dffTile = chartTile(dff, pd);

  // The headline: the final action chart decides when the green card can be approved.
  let headline: string;
  let tone: Tone;
  if (future) {
    headline = "That priority date is in the future";
    tone = "wait";
  } else if (!pd) {
    headline = "Add your priority date to place it in this line";
    tone = "plain";
  } else if (!fa?.latest) {
    headline = "The bulletin prints no final action date for this line";
    tone = "plain";
  } else if (fa.latest.kind === "unavailable") {
    headline = "No visa numbers in this line this month";
    tone = "bad";
  } else if (fa.isCurrent) {
    headline = "Your priority date is current";
    tone = "good";
  } else {
    const late = fa.daysFromCutoff === null ? null : -fa.daysFromCutoff;
    headline = late === 0 || late === null ? "Not current yet" : `Not current yet: ${gapWords(late)} behind the final action date`;
    tone = "wait";
  }

  const isLine = (LINE_CATEGORIES as readonly string[]).includes(category);
  const people: { value: string; note: string } = !isLine
    ? { value: "Not counted here", note: "The count covers EB-2, EB-3 and EB-3 Other Workers, the lines USCIS publishes enough to count." }
    : !pd
      ? { value: "Needs your date", note: "Families counted, in the whole line: petitions approved and waiting, petitions pending, and I-485s not finished." }
      : !line || line.kind === "no-data"
        ? { value: "Not counted", note: line?.kind === "no-data" ? line.reason : "The line's counts couldn't be read just now." }
        : line.kind === "current"
          ? {
              value: "None",
              note:
                line.cutoff.kind === "unavailable"
                  ? "Your date is earlier than the line's last final action date, but the chart shows no visa numbers this month."
                  : "Your date is current on the final action chart.",
            }
          : (() => {
              const shown = plausibleRange(line);
              return { value: rangeText(shown.low, shown.high), note: "Families counted, in the whole line: petitions approved and waiting, petitions pending, and I-485s not finished." };
            })();

  const asOfWords = i485AsOf ? `USCIS's count of ${formatAsOf(i485AsOf)}` : "USCIS's newest count";
  const fmt = (n: number) => n.toLocaleString("en-US");
  const span = (lo: number, hi: number) => (lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`);
  const filed: { value: string; note: string } = !i485
    ? { value: "Not published", note: "USCIS's inventory carries no applications for this line." }
    : !pd
      ? { value: span(i485.categoryLow, i485.categoryHigh), note: `Pending in the whole line, ${asOfWords}. Add your date to count the ones ahead of it.` }
      : i485.beyondPublished
        ? {
            value: span(i485.categoryLow, i485.categoryHigh),
            note: `All of them: USCIS publishes this line through ${formatMonth(`${i485.latestPublished[0]}-${String(i485.latestPublished[1]).padStart(2, "0")}`) ?? i485.latestPublished[0]}, earlier than your date (${asOfWords}).`,
          }
        : { value: span(i485.low, i485.high), note: `Filed and pending with an earlier priority date, ${asOfWords}. Each family member files one.` };

  const filingWords = !filingReach
    ? "has no pace to date it"
    : filingReach.kind === "now"
      ? "is there now"
      : filingReach.kind === "shut"
        ? "shows no numbers this month"
        : filingReach.kind === "stalled"
          ? "hasn't moved enough to date it"
          : `should reach it about ${monthWindow(filingReach.mid, filingReach.mid)}`;
  const likely = likelyWords(finalReach, paceMonth);
  const when: { value: string; note: string } = !pd
    ? { value: "Needs your date", note: "Each chart's past pace, carried on from the newest bulletin." }
    : {
        value: reachWords(finalReach),
        note: `${likely ? `${likely} ` : ""}${finalReach?.kind === "window" && finalReach.low !== finalReach.high ? "The final action date, at its past pace. The range is how far off that pace has run for dates this far back." : "The final action date, at its past pace."} The dates for filing chart ${filingWords}.`,
      };

  return (
    <div className="object" data-answer="">
      <div className={cn("border-b-2 border-border p-6 sm:p-8", HEAD_BG[tone])}>
        <p className="text-sm font-semibold text-muted-foreground">
          {keepWhole(name)}
          {pd ? `, priority date ${formatAsOf(pd)}` : ""}
          {bulletinMonth ? `, the ${formatMonth(bulletinMonth)} bulletin` : ""}
        </p>{" "}
        <h2 className={`mt-2 ${SECTION_TITLE}`} aria-live="polite">
          {headline}
        </h2>
        {future ? (
          <p className="mt-3 flex items-start gap-2 text-base font-bold leading-relaxed" role="alert">
            <WarningIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />{" "}
            <span>
              <KeepWhole>{`${formatAsOf(asked) ?? asked} hasn't happened yet. The priority date is the day DOL received the PERM, or USCIS the I-140, so nothing is compared until it's corrected.`}</KeepWhole>
            </span>
          </p>
        ) : null}
      </div>{" "}
      <dl className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
        <Tile label={CHART_WORDS.finalAction.name} sub={CHART_WORDS.finalAction.does} value={faTile.value} note={moved ? `${faTile.note} ${moved}` : faTile.note} tone={faTile.tone} />{" "}
        <Tile label={CHART_WORDS.datesForFiling.name} sub={CHART_WORDS.datesForFiling.does} value={dffTile.value} note={dffTile.note} tone={dffTile.tone} />{" "}
        <Tile
          label="The chart USCIS takes I-485s by"
          sub={uscis ? `For ${formatMonth(uscis.month)}` : undefined}
          value={uscis?.employment ?? "Not read just now"}
          tone={filing ? (filing.can ? "good" : filing.cutoff.kind === "unavailable" ? "bad" : "wait") : "plain"}
          note={
            filing ? (
              filing.can ? (
                <KeepWhole>{"Your date is current on it: an I-485 can be filed now, by the date."}</KeepWhole>
              ) : filing.cutoff.kind === "unavailable" ? (
                "No visa numbers on it this month."
              ) : (
                <KeepWhole>
                  {filing.daysLate === 0 || filing.daysLate === null
                    ? "Not yet: your date is its cutoff day itself."
                    : `Not yet: your date is ${gapWords(filing.daysLate)} past its cutoff.`}
                </KeepWhole>
              )
            ) : uscis?.employment ? (
              "USCIS names the chart each month on its own page."
            ) : (
              <>
                USCIS names it each month on{" "}
                <a href={USCIS_CHARTS_URL} className="link" target="_blank" rel="noopener noreferrer">
                  its filing charts page
                </a>
                .
              </>
            )
          }
        />{" "}
        <Tile
          label="People ahead of you"
          value={people.value}
          note={people.note}
          href={isLine ? `#${PLACE_SECTION.line}` : undefined}
          linkText="Who they are and how they're counted"
        />{" "}
        <Tile
          label="I-485s pending ahead"
          value={filed.value}
          note={filed.note}
          href={i485 ? `#${PLACE_SECTION.i485}` : undefined}
          linkText="The inventory, and how it moved"
        />{" "}
        <Tile label="When it should come current" value={when.value} note={when.note} href={`#${PLACE_SECTION.bulletin}`} linkText="How the cutoff has moved" />
      </dl>{" "}
      <div className="border-t-2 border-border px-6 py-3 sm:px-8">
        <MoreText gist="A current date isn't enough on its own." size="sm">
          <p className="text-sm leading-relaxed text-soft">
            <KeepWhole>
              {"The date is the part this answers. An I-485 also needs the I-140 filed or approved, and the person in the United States in a status that allows adjusting. Every cutoff can stand still or move back."}
            </KeepWhole>
          </p>
        </MoreText>
      </div>
    </div>
  );
}
