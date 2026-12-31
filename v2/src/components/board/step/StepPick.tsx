"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, Suspense, useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { ArrowRightIcon, CaretLeftIcon, CaretRightIcon, ShareNetworkIcon, CheckIcon } from "@phosphor-icons/react";

import { useSecondTap } from "@/components/data/useSecondTap";
import { useKeptInRow } from "@/hooks/useKeptInRow";
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { analytics } from "@/lib/analytics";
import { formatInt, formatDays } from "@/lib/format";
import { periodLabel, periodOf, shiftPeriod, type Period } from "@/lib/search/periods";
import {
  PICK_GRAINS,
  PICK_GRAIN_LABEL,
  VS_KINDS,
  VS_LABEL,
  againstOf,
  readPick,
  writePick,
  type Pick,
  type PickBounds,
  type PickGrain,
  type Vs,
} from "@/lib/step/pick";
import { readSeries, type SeriesWire, type StepSeries } from "@/lib/step/record";
import { casesHref, type StepScheme, type StepSeriesScheme } from "@/lib/step/schemes";
import {
  barsOf,
  changeWords,
  compareOf,
  emptyWords,
  offWords,
  soFarWords,
  viewOf,
  type Comparison,
  type StepBar,
} from "@/lib/step/summary";
import { cn } from "@/lib/utils";
import { MONTH_ABBR, monthDay, shortDate, weekdayName } from "@convex/lib/months";

import { StepBars, StepTable } from "./StepBars";
import { FoldCaret } from "@/components/data/Fold";
import { BAND_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

/**
 * A step page's pick and compare, and its pictures (U1, Dec 2026): one row of controls (a day, a week, a month, a
 * quarter, a year, a fiscal year or any range; set beside the period before, the same period a year earlier, any
 * other, or nothing), the picked period's figures with the change in words, and each record drawn as bars. Every
 * choice is in the page's address (src/lib/step/pick.ts), so a copied link opens the same view; the figures are added
 * up here from the records the page carries (src/lib/step/record.ts), with no request.
 *
 * The page is prerendered, so these read the address after it loads: on a bare address, which is most visits, the
 * server's render and the browser's are the same view and nothing moves (SearchParamsBoundary).
 */

export interface StepPickProps {
  scheme: StepScheme;
  /** Each of the scheme's records, packed, in its order; null where a record couldn't be read. */
  records: readonly (SeriesWire | null)[];
  /** DOL's day today, Eastern. */
  today: string;
  /** On a phone, pictures open from their title and total: each after the first, or every one. */
  fold?: "rest" | "all";
  /** The pictures two to a row on a computer, for a page whose records are read together. */
  beside?: boolean;
}

const pictureGrid = (beside: boolean | undefined) => cn("mt-8 grid grid-cols-1 gap-6 [&>*]:min-w-0", beside && "xl:grid-cols-2");

interface Loaded {
  pick: Pick;
  bounds: PickBounds;
  /** The scheme's records that could be read, beside their scheme. */
  series: { scheme: StepSeriesScheme; s: StepSeries }[];
  set: (next: Pick) => void;
  hrefFor: (p: Period, grain: PickGrain) => string;
  /** A tapped column's period made the pick: a step in the history, so Back returns to the view before. */
  pickBar: (p: Period, grain: PickGrain) => void;
}

/**
 * The address with the pick written in, through the browser's own history: Next syncs useSearchParams from it with no
 * request, where a router navigation would fetch the whole page's server payload again for every pick.
 */
function writeAddress(params: URLSearchParams, patch: Record<string, string | null>, mode: "replace" | "push", hash = ""): void {
  const next = new URLSearchParams(params.toString());
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) next.delete(k);
    else next.set(k, v);
  }
  const qs = next.toString();
  const url = `${window.location.pathname}${qs ? `?${qs}` : ""}${hash}`;
  // Null, never the current state: Next's patched history passes its own marked state through untouched, and only an
  // unmarked call updates useSearchParams (next/dist/client/components/app-router.js).
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

/** The pick from the address, the records, and a way to change the pick. */
function useStep({ scheme, records, today }: StepPickProps): Loaded | null {
  const params = useUrlSearchParams();
  const series = useMemo(
    () =>
      scheme.series.flatMap((sc, i) => {
        const w = records[i];
        return w ? [{ scheme: sc, s: readSeries(w) }] : [];
      }),
    [scheme, records],
  );
  const lead = series[0]?.s;
  if (!lead) return null;
  const bounds: PickBounds = { today, first: lead.first, last: lead.last };
  const pick = readPick(params, bounds);
  const hrefFor = (p: Period, grain: PickGrain) => {
    const next = new URLSearchParams(params.toString());
    const w = writePick({ ...pick, grain, period: p, other: grain === pick.grain ? pick.other : null, notes: [] }, bounds);
    for (const [k, v] of Object.entries(w)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    return `${scheme.path}${qs ? `?${qs}` : ""}#pick`;
  };
  return {
    pick,
    bounds,
    series,
    set: (next) => {
      writeAddress(params, writePick(next, bounds), "replace");
      analytics.capture("step_pick", { page: scheme.path, grain: next.grain, vs: next.vs });
    },
    hrefFor,
    pickBar: (p, grain) => {
      writeAddress(params, writePick({ ...pick, grain, period: p, other: grain === pick.grain ? pick.other : null, notes: [] }, bounds), "push", "#pick");
      const target = document.getElementById("pick");
      const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? true;
      target?.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
      analytics.capture("step_pick", { page: scheme.path, grain, vs: pick.vs, via: "bar" });
    },
  };
}

// ---------------------------------------------------------------------------
// The period controls
// ---------------------------------------------------------------------------

const years = (first: string, today: string) => {
  const out: number[] = [];
  for (let y = Number(today.slice(0, 4)); y >= Number(first.slice(0, 4)); y--) out.push(y);
  return out;
};

const fieldClass =
  FIELD_BOX;

/** The inputs for one period at a grain: a date, a month and a year, a quarter, a year, a fiscal year, or two dates. */
function PeriodFields({
  grain,
  period,
  bounds,
  onPeriod,
  name,
}: {
  grain: PickGrain;
  period: Period;
  bounds: PickBounds;
  onPeriod: (p: Period) => void;
  /** Names the fields apart for a screen reader: "The period" or "Compared with". */
  name: string;
}) {
  const { first, today } = bounds;
  const ys = years(first, today);
  const y = Number(period.start.slice(0, 4));
  const m = Number(period.start.slice(5, 7));
  const label = "block text-sm font-semibold";
  const dateField = (which: "start" | "end", text: string) => (
    <label className="flex flex-col gap-1">
      <span className={label}>{text}</span>{" "}
      <input
        type="date"
        aria-label={`${name}: ${text}`}
        className={`${fieldClass} min-w-0`}
        min={first}
        max={today}
        value={which === "start" ? period.start : period.end}
        onChange={(e) => {
          const v = e.target.value;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
          if (grain === "range") onPeriod({ grain: "range", start: which === "start" ? v : period.start, end: which === "end" ? v : period.end });
          else onPeriod(periodOf(v, grain));
        }}
      />
    </label>
  );
  const select = (text: string, value: string, options: { value: string; label: string }[], on: (v: string) => void) => (
    <label className="flex flex-col gap-1">
      <span className={label}>{text}</span>{" "}
      <select aria-label={`${name}: ${text}`} className={fieldClass} value={value} onChange={(e) => on(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  // A month or quarter the record doesn't reach in the picked year isn't offered; the one shown stays listed.
  const reached = (firstMonth: number, lastMonth: number) =>
    `${y}-${String(lastMonth).padStart(2, "0")}` >= first.slice(0, 7) && `${y}-${String(firstMonth).padStart(2, "0")}` <= today.slice(0, 7);
  const yearSelect = (on: (year: number) => void) =>
    select("Year", String(y), ys.map((x) => ({ value: String(x), label: String(x) })), (v) => on(Number(v)));

  switch (grain) {
    case "day":
      return dateField("start", "Day");
    case "week":
      return dateField("start", `Week of ${shortDate(period.start)}`);
    case "month":
      return (
        <div className="flex gap-2">
          {select(
            "Month",
            String(m),
            MONTH_ABBR.map((name_, i) => ({ value: String(i + 1), label: name_ })).filter((o) => Number(o.value) === m || reached(Number(o.value), Number(o.value))),
            (v) => onPeriod(periodOf(`${y}-${v.padStart(2, "0")}-01`, "month")),
          )}{" "}
          {yearSelect((year) => onPeriod(periodOf(`${year}-${String(m).padStart(2, "0")}-01`, "month")))}
        </div>
      );
    case "quarter": {
      const q = Math.floor((m - 1) / 3);
      return (
        <div className="flex gap-2">
          {select(
            "Quarter",
            String(q),
            [0, 1, 2, 3].filter((i) => i === q || reached(i * 3 + 1, i * 3 + 3)).map((i) => ({ value: String(i), label: `${MONTH_ABBR[i * 3]} to ${MONTH_ABBR[i * 3 + 2]}` })),
            (v) => onPeriod(periodOf(`${y}-${String(Number(v) * 3 + 1).padStart(2, "0")}-01`, "quarter")),
          )}{" "}
          {yearSelect((year) => onPeriod(periodOf(`${year}-${String(q * 3 + 1).padStart(2, "0")}-01`, "quarter")))}
        </div>
      );
    }
    case "year":
      return yearSelect((year) => onPeriod(periodOf(`${year}-01-01`, "year")));
    case "fy": {
      const fy = Number(period.end.slice(0, 4));
      const fys = [Number(today.slice(0, 4)) + (today.slice(5, 7) >= "10" ? 1 : 0), ...ys].filter((v, i, a) => a.indexOf(v) === i);
      return select(
        "Fiscal year",
        String(fy),
        fys.filter((x) => `${x}-09-30` >= first).map((x) => ({ value: String(x), label: `FY${x}, from Oct ${x - 1}` })),
        (v) => onPeriod(periodOf(`${Number(v) - 1}-10-01`, "fy")),
      );
    }
    case "range":
      return (
        <div className="flex flex-wrap gap-2">
          {dateField("start", "From")}{" "}
          {dateField("end", "To")}
        </div>
      );
  }
}

/** The arrows either side of a period: one period earlier or later, never past the record or today. */
function StepArrows({ period, bounds, onPeriod }: { period: Period; bounds: PickBounds; onPeriod: (p: Period) => void }) {
  const before = shiftPeriod(period, -1);
  const after = shiftPeriod(period, 1);
  const arrow = "inline-flex size-11 items-center justify-center border-2 border-foreground bg-card hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50";
  return (
    <div className="flex items-end gap-2">
      <button type="button" className={arrow} disabled={before.end < bounds.first} onClick={() => onPeriod(before)} aria-label={`Earlier: ${periodLabel(before)}`}>
        <CaretLeftIcon aria-hidden="true" weight="bold" className="size-5" />
      </button>{" "}
      <button type="button" className={arrow} disabled={after.start > bounds.today} onClick={() => onPeriod(after)} aria-label={`Later: ${periodLabel(after)}`}>
        <CaretRightIcon aria-hidden="true" weight="bold" className="size-5" />
      </button>
    </div>
  );
}

/** A row of choices that scrolls inside its own strip on a phone, never the page. */
function ChoiceStrip<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  useKeptInRow(strip, '[aria-pressed="true"]', value, 8);
  return (
    <div role="group" aria-label={label} className={cn("min-w-0", className)}>
      <span aria-hidden="true" className="block text-sm font-semibold">
        {label}
      </span>{" "}
      <div ref={strip} className="relative -mx-1 mt-1.5 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]">
        {options.map((o) => (
          <Fragment key={o.value}>
            <button
              type="button"
              aria-pressed={o.value === value}
              onClick={() => o.value !== value && onChange(o.value)}
              className={cn(choiceVariants({ on: o.value === value }), "shrink-0 whitespace-nowrap")}
            >
              {o.label}
            </button>{" "}
          </Fragment>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The figures
// ---------------------------------------------------------------------------

const workdayWords = (n: number) => `${formatInt(n)} working ${n === 1 ? "day" : "days"}`;

/** How two periods were set beside each other, in one sentence. */
function compareSentence(c: Comparison, s: StepSeries): string {
  if (c.kind === "refused") return c.reason;
  if (c.sameHour !== null) return `Today ${soFarWords(c.sameHour)}, against ${c.other.label} counted to the same time.`;
  // Two single days: their counts, each named by its weekday.
  if (c.base.start === c.base.end && c.other.start === c.other.end) {
    return `${weekdayName(c.base.start)}, ${c.base.label} against ${weekdayName(c.other.start)}, ${c.other.label}, each counted whole.`;
  }
  const size = (x: { workdays: number; days: number }) => (s.workdays ? workdayWords(x.workdays) : formatDays(x.days));
  const sides = `${c.base.label} (${size(c.base)}) against ${c.other.label} (${size(c.other)})`;
  return c.perUnit ? `${sides}, so each change is ${s.workdays ? "per working day" : "per day"}.` : `${sides}.`;
}

function Figures({ loaded }: { loaded: Loaded }) {
  const { pick, bounds, series } = loaded;
  const today = bounds.today;
  const lead = series[0]!;
  const leadView = viewOf(lead.s, pick.period, today);
  // One period set beside the pick for every record, by the lead record's rule, so the heading names it for every card.
  const set = againstOf(pick, lead.s.workdays);
  const leadCompare = compareOf(lead.s, pick, today, set);
  const name = periodLabel(pick.period);
  const cards: ReactNode[] = [];
  const said: string[] = [];
  const leadSentence = leadCompare ? compareSentence(leadCompare, lead.s) : null;
  for (const { scheme, s } of series) {
    const v = viewOf(s, pick.period, today);
    const c = compareOf(s, pick, today, set);
    const growing =
      scheme.growingDays !== null && s.last !== null && pick.period.end >= dayShift(s.last, -scheme.growingDays) ? scheme.growingWords : null;
    if (v.empty && !v.soFar) {
      said.push(`${scheme.measures.map((m) => m.label).join(", ")}: ${emptyWords(v.empty, name, s)}`);
      continue;
    }
    // A record compared another way (filings by calendar day) says how, once.
    const own = c && scheme !== lead.scheme ? compareSentence(c, s) : null;
    if (own && own !== leadSentence) said.push(`${scheme.measures.map((m) => m.label).join(", ")}: ${own}`);
    // Why a recent count still moves is said once under the cards.
    if (growing) said.push(`${scheme.measures.map((m) => m.label).join(", ")}: ${growing}.`);
    scheme.measures.forEach((m, i) => {
      const onlyToday = !v.tally && v.soFar;
      const value = onlyToday ? v.soFar!.values[i] ?? 0 : (v.tally?.values[i] ?? 0);
      const ch = c?.kind === "ok" ? c.changes[i] : null;
      const todays = v.soFar && v.tally && v.soFar.values.some((n) => n > 0) ? (v.soFar.values[i] ?? 0) : null;
      // Short, so the line stays one on a phone: today's count says by itself that the figure stops before today.
      const detail = [
        todays !== null ? `plus ${formatInt(todays)} today` : v.toDate && v.tally ? `through ${monthDay(v.tally.end)}` : null,
        // A count with days nobody counted says how many, so it's never read as the whole period.
        v.tally && v.tally.missing > 0
          ? `${formatInt(v.tally.missing)} ${s.workdays ? "working " : ""}${v.tally.missing === 1 ? "day" : "days"} not counted`
          : null,
      ].filter(Boolean);
      cards.push(
        <div key={`${scheme.key}-${m.key}`} className="flex-1 basis-40 bg-card px-4 py-3.5 sm:px-5 sm:py-4" data-measure={m.key}>
          <p className="flex items-center gap-2 text-sm font-bold">
            <span aria-hidden="true" className={cn("inline-block size-3 shrink-0 border border-foreground", m.fill)} />
            {m.label}{" "}
          </p>{" "}
          <p className="mt-1.5 whitespace-nowrap font-heading text-[1.75rem] font-bold leading-none tabular-nums sm:text-[2rem]">
            {formatInt(value)}
          </p>{" "}
          {onlyToday ? <p className="mt-1.5 text-sm text-muted-foreground">{keepWhole(soFarWords(v.soFar!.asOf))}</p> : null}{" "}
          {ch ? <p className="mt-1.5 text-sm font-semibold leading-snug">{keepWhole(changeWords(ch, s.workdays))}</p> : null}{" "}
          {/* Everything else about the count in one line, so a card holds two at most under its figure. */}
          {detail.length ? <p className="mt-1 text-sm leading-snug text-muted-foreground">{keepWhole(detail.join(", "))}</p> : null}
        </div>,
      );
    });
  }
  // A day DOL didn't work says so once: the refused comparison already says it.
  const offDay = leadView.day === "off" && leadCompare?.kind !== "refused";
  return (
    <div className="mt-6">
      <h3 className="font-heading text-xl font-bold sm:text-2xl" aria-live="polite">
        {keepWhole(leadCompare ? `${name}, compared with ${periodLabel(leadCompare.against)}` : name)}
      </h3>{" "}
      {offDay ? <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">{keepWhole(offWords(pick.period.start))}</p> : null}{" "}
      {cards.length ? (
        <div className="mt-4 flex flex-wrap gap-[2px] border-2 border-border bg-border shadow-hard-sm">{cards}</div>
      ) : null}
      {/* How the two periods were set side by side, under the figures it explains: the figures come first on a phone. */}
      {leadSentence ? <p className="mt-3 max-w-3xl text-sm leading-relaxed text-soft">{keepWhole(leadSentence)}</p> : null}{" "}
      {said.map((line) => (
        <Fragment key={line}>
          <p className="mt-1 max-w-3xl text-sm leading-relaxed text-soft">{keepWhole(line)}</p>{" "}
        </Fragment>
      ))}
    </div>
  );
}

const dayShift = (day: string, n: number) => {
  const t = Date.parse(`${day}T12:00:00Z`) + n * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
};

/** The pick: one row of controls, then the picked period's figures. */
export function StepPickPanel(props: StepPickProps & { heading?: string; intro?: ReactNode }) {
  const loaded = useStep(props);
  if (!loaded) {
    return (
      <section id="pick" aria-labelledby="pick-h" className="mt-12 scroll-mt-24">
        <h2 id="pick-h" className={BAND_TITLE}>
          {props.heading ?? "Pick a day, a range or a month"}
        </h2>{" "}
        <p className="mt-3 text-base">The daily counts couldn&apos;t be read just now. The figures above and below still stand.</p>
      </section>
    );
  }
  const { pick, bounds, set } = loaded;
  const setPeriod = (p: Period) => set({ ...pick, period: p });
  const setGrain = (grain: PickGrain) => {
    const anchor = pick.period.end > bounds.today ? bounds.today : pick.period.end;
    const period: Period = grain === "range" ? { grain: "range", start: pick.period.start, end: anchor } : periodOf(anchor, grain);
    set({ ...pick, grain, period, other: null });
  };
  const against = againstOf(pick, loaded.series[0]!.s.workdays);
  return (
    <section id="pick" aria-labelledby="pick-h" className="mt-12 scroll-mt-24">
      <h2 id="pick-h" className={BAND_TITLE}>
        {props.heading ?? "Pick a day, a range or a month"}
      </h2>{" "}
      {props.intro ? <div className="mt-2 max-w-3xl text-base leading-relaxed text-soft">{props.intro}</div> : null}{" "}
      {/* One row of controls where the width allows, wrapping on a narrower screen; each row of choices scrolls inside
          its own strip on a phone, never the page. */}
      <div className="mt-5 flex flex-wrap items-end gap-x-8 gap-y-4 border-2 border-border bg-card p-4 shadow-hard-sm sm:p-5">
        <ChoiceStrip<PickGrain>
          label="Pick a"
          className="w-full xl:w-auto"
          options={PICK_GRAINS.map((g) => ({ value: g, label: PICK_GRAIN_LABEL[g] }))}
          value={pick.grain}
          onChange={setGrain}
        />{" "}
        <div className="flex min-w-0 flex-wrap items-end gap-3">
          <PeriodFields grain={pick.grain} period={pick.period} bounds={bounds} onPeriod={setPeriod} name="The period" />{" "}
          {pick.grain !== "range" ? <StepArrows period={pick.period} bounds={bounds} onPeriod={setPeriod} /> : null}
        </div>{" "}
        <ChoiceStrip<Vs>
          label="Compare with"
          className="w-full sm:w-auto"
          options={VS_KINDS.map((v) => ({ value: v, label: VS_LABEL[v] }))}
          value={pick.vs}
          onChange={(vs) => set({ ...pick, vs, other: vs === "other" ? (pick.other ?? against) : pick.other })}
        />{" "}
        {pick.vs === "other" ? (
          <div className="flex min-w-0 flex-wrap items-end gap-3">
            <p className="w-full text-sm font-semibold">The other {pick.grain === "range" ? "range" : PICK_GRAIN_LABEL[pick.grain].toLowerCase()}</p>{" "}
            <PeriodFields
              grain={pick.grain}
              period={pick.other ?? against ?? pick.period}
              bounds={bounds}
              onPeriod={(p) => set({ ...pick, other: p })}
              name="Compared with"
            />
          </div>
        ) : null}
      </div>{" "}
      {pick.notes.length ? (
        <div role="status" className="mt-3 max-w-3xl border-l-4 border-foreground bg-tint px-4 py-2 text-base">
          {pick.notes.map((n) => (
            <Fragment key={n}>
              <p>{keepWhole(n)}</p>{" "}
            </Fragment>
          ))}
        </div>
      ) : null}{" "}
      <Figures loaded={loaded} />
    </section>
  );
}

// ---------------------------------------------------------------------------
// The pictures
// ---------------------------------------------------------------------------

/** Share this picture: the phone's share sheet where there is one, the link copied otherwise. */
function ShareButton({ title, text, url }: { title: string; text: string; url: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function"), []);
  useEffect(() => {
    if (state === "idle") return;
    const t = setTimeout(() => setState("idle"), state === "copied" ? 2500 : 4000);
    return () => clearTimeout(t);
  }, [state]);
  const share = async () => {
    const full = new URL(url, window.location.origin).toString();
    if (canShare) {
      try {
        await navigator.share({ title, text, url: full });
        analytics.capture("step_picture_shared", { via: "share-sheet" });
      } catch {
        // Closed without sharing.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${text} ${full}`);
      setState("copied");
      analytics.capture("step_picture_shared", { via: "copy" });
    } catch {
      setState("failed");
    }
  };
  return (
    <button type="button" onClick={share} className={cn(choiceVariants({ on: false }), "gap-2 font-semibold")}>
      {state === "copied" ? <CheckIcon aria-hidden="true" weight="bold" className="size-4" /> : <ShareNetworkIcon aria-hidden="true" weight="bold" className="size-4" />}
      <span aria-live="polite">{state === "copied" ? "Link copied" : state === "failed" ? "Copy the address bar" : "Share this picture"}</span>
    </button>
  );
}

/** The picture's numbers as a table, drawn the first time it's opened: a closed one costs the page's load nothing. */
function Numbers(props: ComponentProps<typeof StepTable>) {
  const [opened, setOpened] = useState(false);
  return (
    <details className="group/fold group mt-3" onToggle={(e) => e.currentTarget.open && setOpened(true)}>
      <summary className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-sm font-bold underline decoration-2 underline-offset-4">
        See the numbers
        {" "}
        <FoldCaret />
      </summary>{" "}
      <div className="mt-2">{opened ? <StepTable {...props} /> : null}</div>
    </details>
  );
}

const pictureTitle = (sc: StepSeriesScheme, unit: string) =>
  sc.title[(unit === "quarter" || unit === "fy" ? "month" : unit) as keyof StepSeriesScheme["title"]] ?? sc.title.day;

/**
 * The pictures, drawn in the browser: a prerendered page can't read its address, and two pictures of bars, each with
 * its table, were 70 KB of HTML that the browser drew again anyway. The page carries a frame of the same size in
 * their place, so nothing below moves when they arrive.
 */
export function StepPicturesBoundary(props: StepPickProps) {
  return (
    <Suspense
      fallback={
        <div className={pictureGrid(props.beside)} aria-busy="true">
          {props.scheme.series.map((s, i) => (
            <Fragment key={s.key}>
              <div
                className={cn(
                  "min-h-[36rem] border-2 border-border bg-card p-4 shadow-hard-sm sm:min-h-[34rem] sm:p-6",
                  folds(props.fold, i) && "max-sm:min-h-24",
                )}
              >
                <p className="font-heading text-xl font-bold sm:text-2xl">{s.title.day}</p>
              </div>{" "}
            </Fragment>
          ))}
        </div>
      }
    >
      <StepPictures {...props} />
    </Suspense>
  );
}

const folds = (fold: StepPickProps["fold"], i: number) => fold === "all" || (fold === "rest" && i > 0);

/** Each record of the pick drawn as bars, with its key, its table and the ways on. */
export function StepPictures(props: StepPickProps) {
  const loaded = useStep(props);
  const tap = useSecondTap();
  if (!loaded) return null;
  const { pick, bounds, series, hrefFor } = loaded;
  const name = periodLabel(pick.period);
  const shareUrl = (() => {
    const w = writePick(pick, bounds);
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(w)) if (v) q.set(k, v);
    const qs = q.toString();
    return `${props.scheme.path}${qs ? `?${qs}` : ""}#pick`;
  })();
  return (
    <div className={pictureGrid(props.beside)}>
      {series.map(({ scheme, s }, i) => {
        const b = barsOf(s, pick, bounds.today, againstOf(pick, series[0]!.s.workdays));
        if (b.bars.length === 0) return null;
        const title = pictureTitle(scheme, b.unit);
        const key = b.markKey;
        const soFar = s.soFar && s.soFar.day === bounds.today ? soFarWords(s.soFar.asOf) : null;
        const grain: PickGrain = b.unit === "day" ? "day" : b.unit === "week" ? "week" : b.unit === "month" ? "month" : "year";
        const shareText = `${props.scheme.name}, ${title.toLowerCase()}, ${name}. As of ${shortDate(s.last ?? bounds.today)}.`;
        const picture = (
          <figure className="m-0 border-2 border-border bg-card p-4 shadow-hard-sm sm:p-6" data-picture={scheme.key}>
            <figcaption>
              <h3 className="font-heading text-xl font-bold sm:text-2xl">{keepWhole(title)}</h3>{" "}
              <p className="mt-1 text-base text-soft">{keepWhole(periodLabel(b.window))}</p>
            </figcaption>{" "}
            {/* A column picks its period here, through the address, rather than loading the page again: a click, a
                second tap (the first shows its figures), or Enter on the column the arrow keys reached. */}
            <div
              className="mt-4"
              onPointerDownCapture={tap.land}
              onPointerUpCapture={(e) => {
                const el = e.target instanceof Element ? e.target.closest("[data-bar]") : null;
                const bar = el ? b.bars.find((x) => x.key === el.getAttribute("data-bar")) : undefined;
                if (!el || !bar) return;
                if (e.pointerType === "mouse" ? e.button !== 0 : !tap.again(el, e.clientX)) return;
                e.stopPropagation();
                loaded.pickBar(bar.period, grain);
              }}
              onKeyDownCapture={(e) => {
                if (e.key !== "Enter") return;
                const el = e.currentTarget.querySelector("[data-tip-active][data-bar]");
                const bar = el ? b.bars.find((x) => x.key === el.getAttribute("data-bar")) : undefined;
                if (!bar) return;
                e.preventDefault();
                e.stopPropagation();
                loaded.pickBar(bar.period, grain);
              }}
            >
              <StepBars
                bars={b.bars}
                measures={scheme.measures}
                label={`${title}, ${periodLabel(b.window)}`}
                markKey={key}
                soFarWords={soFar}
                hrefFor={(bar: StepBar) => hrefFor(bar.period, grain)}
              />
            </div>{" "}
            {b.notes.length ? (
              <div className="mt-3 space-y-1 text-sm text-muted-foreground">
                {b.notes.map((n) => (
                  <Fragment key={n}>
                    <p>{keepWhole(n)}</p>{" "}
                  </Fragment>
                ))}
              </div>
            ) : null}{" "}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <ShareButton title={`${title}, ${name}`} text={shareText} url={shareUrl} />{" "}
              <IntentLink href={casesHref(scheme, b.window)} className={cn(choiceVariants({ on: false }), "gap-2 font-semibold")}>
                See these cases in the full search
                <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
              </IntentLink>
            </div>{" "}
            <Numbers bars={b.bars} measures={scheme.measures} caption={`${title}, ${periodLabel(b.window)}`} markHead={key} />
          </figure>
        );
        if (!folds(props.fold, i)) return <Fragment key={scheme.key}>{picture}</Fragment>;
        const total = b.bars.reduce((sum, bar) => sum + bar.total, 0);
        return (
          <PhonePart
            key={scheme.key}
            title={title}
            line={`${formatInt(total)} ${scheme.measures[0]!.label.toLowerCase()}, ${periodLabel(b.window)}.`}
          >
            <div className="max-sm:pt-3 max-sm:[&_figcaption>h3]:sr-only">{picture}</div>
          </PhonePart>
        );
      })}
    </div>
  );
}
