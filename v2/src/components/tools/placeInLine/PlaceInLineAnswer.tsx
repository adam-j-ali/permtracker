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
import { PLACE_SECTION, cutoffZones, filingVerdict, gapWords, i485LineOf, placeLineName, reachOf, type Reach } from "@/lib/placeInLine";
import { USCIS_CHARTS_URL, type UscisChart } from "@/lib/uscisCharts";
import { cn } from "@/lib/utils";
import { daysBetween } from "@convex/lib/time";

import { CutoffBar, ZONE_FILL } from "./CutoffBar";
import { usePlaceInLine } from "./PlaceInLineContext";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The answer on the place-in-line page's first screen, for the line and date asked at the top: both bulletin cutoffs
 * and the date on one bar of time, then when the date should come current, the people ahead in the whole line, whether
 * an I-485 can be filed now and the I-485s pending ahead. Without a date, the same line for somebody joining it today. Every figure comes from the engine its own section uses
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

const before = (iso: string) => `Before ${formatAsOf(iso) ?? iso}`;

/** One chart's cutoff for the line and the date against it. */
function chartTile(e: PriorityDateEstimate | null, pd: string | null): { value: string; note: string; tone: Tone } {
  const latest = e?.latest ?? null;
  if (!e || !latest) return { value: "Not printed", note: "The bulletins held here print no cutoff for this line.", tone: "plain" };
  if (latest.kind === "unavailable") return { value: "No visa numbers", note: "Printed U: no priority date is current this month.", tone: "bad" };
  if (latest.kind === "current") return { value: "Current", note: "Open to every priority date.", tone: "good" };
  if (!pd) return { value: before(latest.iso), note: "", tone: "plain" };
  if (e.isCurrent) return { value: before(latest.iso), note: "Your date is earlier: current.", tone: "good" };
  const late = e.daysFromCutoff === null ? null : -e.daysFromCutoff;
  return {
    value: before(latest.iso),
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

  // Without a date, today's: everyone in the line stands ahead of somebody joining it now.
  const line = useMemo(() => {
    if (future || !(LINE_CATEGORIES as readonly string[]).includes(category)) return null;
    return estimateLine({ category: category as LineCategory, country, priorityDate: pd ?? today }, snapshot);
  }, [pd, future, today, category, country, snapshot]);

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
    // Without a date, the line's own answer: who a green card can be approved for this month.
    const latest = fa?.latest ?? null;
    headline = !latest
      ? "The bulletin prints no final action date for this line"
      : latest.kind === "date"
        ? `Current for priority dates before ${formatAsOf(latest.iso) ?? latest.iso}`
        : latest.kind === "current"
          ? "Current for every priority date"
          : "No visa numbers in this line this month";
    tone = latest?.kind === "current" ? "good" : latest?.kind === "unavailable" ? "bad" : "plain";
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
    : future
      ? { value: "Needs your date", note: "Nothing is counted for a day that hasn't happened." }
      : !line || line.kind === "no-data"
        ? { value: "Not counted", note: line?.kind === "no-data" ? line.reason : "The line's counts couldn't be read just now." }
        : line.kind === "current"
          ? {
              value: "None",
              note: !pd
                ? "Every priority date is current on the final action chart."
                : line.cutoff.kind === "unavailable"
                  ? "Your date is earlier than the line's last final action date, but the chart shows no visa numbers this month."
                  : "Your date is current on the final action chart.",
            }
          : (() => {
              const shown = plausibleRange(line);
              return { value: rangeText(shown.low, shown.high), note: `${pd ? "" : "Ahead of somebody whose priority date is today. "}Families counted: petitions approved and waiting, petitions pending, and I-485s not finished.` };
            })();

  const asOfWords = i485AsOf ? `USCIS's count of ${formatAsOf(i485AsOf)}` : "USCIS's newest count";
  const fmt = (n: number) => n.toLocaleString("en-US");
  const span = (lo: number, hi: number) => (lo === hi ? fmt(lo) : `${fmt(lo)} to ${fmt(hi)}`);
  const filed: { value: string; note: string } = !i485
    ? { value: "Not published", note: "USCIS's inventory carries no applications for this line." }
    : !pd
      ? { value: span(i485.categoryLow, i485.categoryHigh), note: `Pending in the whole line, ${asOfWords}.` }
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
  const when: { value: string; note: string } | null = !pd
    ? null
    : {
        value: reachWords(finalReach),
        note: `${likely ? `${likely} ` : ""}${finalReach?.kind === "window" && finalReach.low !== finalReach.high ? "The final action date, at its past pace. The range is how far off that pace has run for dates this far back." : "The final action date, at its past pace."} The dates for filing chart ${filingWords}.`,
      };

  const zones = future ? null : cutoffZones(fa?.latest ?? null, dff?.latest ?? null, pd, today);
  const chartNote = uscis?.employment ? `USCIS takes the ${uscis.employment} chart in ${formatMonth(uscis.month)}.` : "";
  const said = (...notes: (string | null)[]) => notes.filter(Boolean).join(" ");
  const rows = [
    { key: "approve" as const, name: "A green card can be approved", value: faTile.value, note: said(faTile.note, moved) },
    { key: "file" as const, name: "An I-485 can be filed", value: dffTile.value, note: said(dffTile.note, pd ? null : chartNote) },
  ];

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
      <div className="border-b-2 border-border p-5 sm:p-8">
        {zones ? <CutoffBar zones={zones} label={`${name}: ${rows.map((r) => `${r.name}, ${r.value.toLowerCase()}`).join("; ")}${pd ? `; your date, ${formatAsOf(pd) ?? pd}` : ""}`} /> : null}{" "}
        <dl className={cn("grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0", zones && "mt-5")}>
          {rows.map((r) => (
            <div key={r.key}>
              <dt className="flex items-start gap-3 text-base">
                <span aria-hidden="true" className={cn("mt-1 size-5 shrink-0 border-2 border-foreground", ZONE_FILL[r.key])} />{" "}
                <span className="min-w-0">{keepWhole(r.name)}</span>
              </dt>{" "}
              <dd className="pl-8">
                <span className="block font-heading text-xl font-bold leading-tight tabular-nums">{r.value}</span>{" "}
                {r.note ? <span className="mt-1 block text-base leading-relaxed text-soft">{keepWhole(r.note)}</span> : null}
              </dd>{" "}
            </div>
          ))}
        </dl>
      </div>{" "}
      <dl className="grid grid-cols-1 gap-px bg-border sm:grid-cols-2 [&>*]:min-w-0">
        {when ? <Tile label="When it should come current" value={when.value} note={when.note} href={`#${PLACE_SECTION.bulletin}`} linkText="How the cutoff has moved" /> : null}{" "}
        <Tile
          label={pd || future ? "People ahead of you" : "People in the whole line"}
          value={people.value}
          note={people.note}
          href={isLine ? `#${PLACE_SECTION.line}` : undefined}
          linkText="Who they are and how they're counted"
        />{" "}
        {pd ? (
          <Tile
            label="Can you file an I-485 now?"
            sub={uscis?.employment ? `USCIS takes the ${uscis.employment} chart in ${formatMonth(uscis.month)}` : undefined}
            value={filing ? (filing.can ? "Yes, by the date" : "Not yet") : "Not read just now"}
            tone={filing ? (filing.can ? "good" : filing.cutoff.kind === "unavailable" ? "bad" : "wait") : "plain"}
            note={
              !filing ? (
                <>
                  USCIS names the chart each month on{" "}
                  <a href={USCIS_CHARTS_URL} className="link" target="_blank" rel="noopener noreferrer">
                    its filing charts page
                  </a>
                  .
                </>
              ) : filing.can ? (
                "Your date is current on it."
              ) : filing.cutoff.kind === "unavailable" ? (
                "No visa numbers on it this month."
              ) : filing.daysLate === 0 || filing.daysLate === null ? (
                "Your date is its cutoff day itself."
              ) : (
                `Your date is ${gapWords(filing.daysLate)} past its cutoff.`
              )
            }
          />
        ) : null}{" "}
        <Tile
          label={pd ? "I-485s pending ahead" : "I-485s pending in the whole line"}
          value={filed.value}
          note={filed.note}
          href={i485 ? `#${PLACE_SECTION.i485}` : undefined}
          linkText="The inventory, and how it moved"
        />
      </dl>{" "}
      {pd ? null : (
        <p className="border-t-2 border-border bg-soft-wait px-5 py-4 text-base font-semibold sm:px-8">
          Type your priority date above to see who&apos;s ahead of you and when it should be current.
        </p>
      )}{" "}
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
