/**
 * The parts the three entity detail pages (employers, law firms, occupations)
 * render alike: the figure cards, the position-in-the-field plate, and the
 * notes each page closes with. Each takes the page's own nouns, so the shared
 * markup never says "firm" on an employer's page.
 *
 * @see src/lib/entityPage.ts for the metadata and structured data they share
 */

import { Fragment, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { sparkInk } from "@/lib/figureTrend";
import { formatApprovalRate, formatDays, formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { FieldDistribution } from "@/lib/db/entities";
import type { FacetRow } from "@/lib/db/entityDetail";
import { FieldPosition } from "@/components/tools/FieldPosition";
import { FigurePlate } from "@/components/tools/FigurePlate";
import {
  CheckCircleIcon,
  CurrencyDollarIcon,
  FilesIcon,
  HourglassMediumIcon,
  SealCheckIcon,
} from "@phosphor-icons/react/ssr";
import { Figure, FigureRow, type FigureTrend } from "@/components/data/FigureRow";
import {
  rateReliability,
  type RateReliability,
} from "@/components/tools/EntityContext";
import { MIN_DECIDED_FOR_MEDIAN } from "@/lib/entityPayload";
import { CURRENT_FIRST_FY } from "@/lib/permEras";
import { shownWait, sizeOf, type SizeWait, type WaitLine } from "@/lib/entityTimes";
import { andWords } from "@convex/lib/format";
import { shortDate } from "@convex/lib/months";
import { keepWhole } from "@/components/ui/keep-whole";
import { Spark, SplitBar } from "@/components/data/FigureVisual";
import { WaitBars } from "@/components/data/WaitBars";


// ============================================================================
// STANDING
// ============================================================================

export interface EntityStanding {
  reliability: RateReliability;
  /** Whether the subject is in the field the plate draws (its rate isn't withheld). */
  inCohort: boolean;
  /** Its median days minus the field's, or null when either is missing. */
  daysDelta: number | null;
  /** The field's median days, the yardstick daysDelta is measured against. */
  fieldDays: number | null;
  /** Too few decided cases for the median to mean much. */
  thinMedian: boolean;
}

/** The middle value (the upper of the two for an even count), or null for none. */
function median(xs: number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? null;
}

/**
 * How the subject stands against its field. The days card and the plate read
 * one number: the median of the cohort's own medians, which is the
 * distribution the plate draws.
 */
export function entityStanding(
  row: { certified: number; denied: number; medianDays: number | null },
  dist: FieldDistribution,
  baselineDenialPct: number,
): EntityStanding {
  const reliability = rateReliability(row.certified, row.denied, baselineDenialPct);
  const fieldDays = median(dist.medianDays);
  return {
    reliability,
    inCohort: reliability.tier !== "withheld",
    daysDelta: row.medianDays != null && fieldDays != null ? row.medianDays - fieldDays : null,
    fieldDays,
    thinMedian: reliability.decided < MIN_DECIDED_FOR_MEDIAN,
  };
}

// ============================================================================
// FIGURE CARDS
// ============================================================================

export interface StatCard {
  k: string;
  v: string;
  sub: string;
  /** What the figure is, as one icon before its label. */
  icon?: keyof typeof CARD_ICON;
  /** The figure against its yardstick: the field, or the year before. */
  trend?: FigureTrend;
  /** The decisions behind a rate, drawn as certified against denied. */
  split?: { certified: number; denied: number };
  /** A wait drawn on one scale: the subject's median over everyone's. The note says the middle half. */
  wait?: { name: string; median: number; everyone: number };
  /** A count by complete fiscal year, oldest first. */
  years?: readonly { fy: number; n: number }[];
}

/** One icon per kind of figure, the same on every entity page. */
const CARD_ICON = {
  filings: FilesIcon,
  certified: SealCheckIcon,
  approval: CheckCircleIcon,
  wage: CurrencyDollarIcon,
  days: HourglassMediumIcon,
} as const;

/** The entity's headline figures, one plain row. The page places it, below its ReliabilityBand. */
/** Certified against denied, in the status colours. */
function DecisionSplit({ certified, denied }: { certified: number; denied: number }) {
  return (
    <SplitBar
      parts={[
        { value: certified, tone: "good" },
        { value: denied, tone: "bad" },
      ]}
      label={`${formatInt(certified)} certified and ${formatInt(denied)} denied`}
    />
  );
}

/** How an entity's decided cases ended, as one bar with each part's count and name under it. */
export function OutcomeBar({ total, certified, denied }: { total: number; certified: number; denied: number }) {
  const parts = [
    { name: "certified", value: certified, tone: "good" as const, dot: "bg-data-good" },
    { name: "denied", value: denied, tone: "bad" as const, dot: "bg-data-bad" },
    { name: "withdrawn", value: Math.max(0, total - certified - denied), tone: "withdrawn" as const, dot: "bg-chart-purple" },
  ].filter((p) => p.value > 0);
  if (parts.length === 0) return null;
  return (
    <div>
      <SplitBar className="h-7 max-w-none" parts={parts} label={`How the cases ended: ${andWords(parts.map((p) => `${formatInt(p.value)} ${p.name}`))}`} />{" "}
      <ul aria-hidden="true" className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-base">
        {parts.map((p) => (
          <li key={p.name} className="flex items-center gap-2">
            <span className={cn("size-3 shrink-0 border border-foreground", p.dot)} />{" "}
            <span>
              <span className="font-semibold tabular-nums">{formatInt(p.value)}</span> {p.name}
            </span>{" "}
          </li>
        ))}
      </ul>
    </div>
  );
}

function FilingsLine({ years }: { years: readonly { fy: number; n: number }[] }) {
  return <Spark values={years.map((y) => y.n)} label="Filings each fiscal year" tips={years.map((y) => `FY${y.fy}\n${formatInt(y.n)} filings`)} className={sparkInk()} />;
}

/** The subject's wait over everyone's, each bar named and its days printed. */
function WaitAgainst({ label, name, median, everyone }: { label: string; name: string; median: number; everyone: number }) {
  return (
    <WaitBars
      className="max-w-[16rem]"
      label={label}
      rows={[
        { key: "subject", label: name, days: median, tone: "subject" },
        { key: "everyone", label: "Everyone", days: everyone },
      ]}
    />
  );
}

/** Every complete fiscal year's filings, for a card's line. */
export function filingYears(years: readonly { fy: number; certified: number; denied: number; withdrawn: number }[], partialFy: number | null) {
  return years.filter((y) => y.fy !== partialFy).map((y) => ({ fy: y.fy, n: y.certified + y.denied + y.withdrawn })).sort((a, b) => a.fy - b.fy);
}

/** What a card shows with no figure to print. */
const NO_FIGURE = "—";

export function EntityStatCards({ cards: given }: { cards: (StatCard | null)[] }) {
  const all = given.filter((c): c is StatCard => c !== null);
  // A figure there are too few cases to print isn't drawn as a dash beside ones that say something.
  const said = all.filter((c) => c.v !== NO_FIGURE);
  const cards = said.length > 0 ? said : all;
  return (
    <FigureRow>
      {cards.map((d) => {
        const Icon = d.icon ? CARD_ICON[d.icon] : null;
        return (
          <Fragment key={d.k}>
            {" "}
            <Figure kind="measured"
              label={d.k}
              value={d.v}
              note={d.sub || undefined}
              icon={Icon ? <Icon weight="bold" className="text-primary-text" /> : undefined}
              trend={d.trend}
              visual={d.split ? <DecisionSplit {...d.split} /> : d.wait ? <WaitAgainst label={d.k} {...d.wait} /> : d.years ? <FilingsLine years={d.years} /> : undefined}
            />
          </Fragment>
        );
      })}
    </FigureRow>
  );
}

/**
 * How a count moved from one complete fiscal year to the next, as a chip:
 * "Up 127% in FY2025". A change in volume is neither good nor bad, so it
 * draws in the information colour. Null without two complete years, or when
 * the earlier year is too small for a share to mean anything (under 20).
 */
export function yearTrend(years: readonly { fy: number; certified: number; denied: number; withdrawn: number }[], partialFy: number | null): FigureTrend | undefined {
  const done = years.filter((y) => y.fy !== partialFy).sort((a, b) => a.fy - b.fy);
  const last = done[done.length - 1];
  const prev = done[done.length - 2];
  if (!last || !prev || prev.fy !== last.fy - 1) return undefined;
  const a = prev.certified + prev.denied + prev.withdrawn;
  const b = last.certified + last.denied + last.withdrawn;
  if (a < 20) return undefined;
  const pct = Math.round(((b - a) / a) * 100);
  if (Math.abs(pct) < 5) return { text: `About level in FY${last.fy}`, dir: "level", tone: "neutral" };
  return { text: `${pct > 0 ? "Up" : "Down"} ${Math.abs(pct)}% in FY${last.fy}`, dir: pct > 0 ? "up" : "down", tone: "info" };
}

/** The filing count, with the rank when the kind's size is known. */
export function volumeCard(
  label: string,
  row: { total: number; rank: number },
  kindTotal: number,
): StatCard {
  return {
    k: label,
    v: formatInt(row.total),
    sub: kindTotal > 0 ? `#${formatInt(row.rank)} of ${formatInt(kindTotal)}` : "",
    icon: "filings",
  };
}

/**
 * The approval rate, or the reason it's withheld, beside the field's. Given the certified and denied counts, its
 * note carries them ("1,859 certified, 4 denied"), so a page shows three figures where it showed a certified count
 * beside the rate.
 */
export function approvalCard(
  reliability: RateReliability,
  baselineDenialPct: number,
  counts?: { certified: number; denied: number },
): StatCard {
  const field = 100 - baselineDenialPct;
  const tally = counts ? `${formatInt(counts.certified)} certified, ${formatInt(counts.denied)} denied` : null;
  if (reliability.ratePct == null) {
    return {
      k: "Approval",
      v: "Not shown",
      sub: tally ? `${tally}: too few to rate` : `withheld: ${formatInt(reliability.decided)} decided`,
      icon: "approval",
    };
  }
  // Against the field's rate: within half a point is level, above is good, below is bad. A rate whose interval still
  // holds the field's own ("soft") can't be told apart from it, so it's never coloured as better or worse.
  const gap = reliability.ratePct - field;
  const fieldText = `${field.toFixed(1)}%`;
  const trend: FigureTrend =
    reliability.tier === "soft"
      ? { text: `Can't be told apart from the field's ${fieldText}`, dir: "level", tone: "neutral" }
      : Math.abs(gap) < 0.5
      ? { text: `Level with the field's ${fieldText}`, dir: "level", tone: "neutral" }
      : { text: `${gap > 0 ? "Above" : "Below"} the field's ${fieldText}`, dir: gap > 0 ? "up" : "down", tone: gap > 0 ? "good" : "bad" };
  return {
    k: "Approval",
    v: formatApprovalRate(reliability.ratePct / 100),
    sub: tally ?? `of ${formatInt(reliability.decided)} decided`,
    icon: "approval",
    trend,
    ...(counts ? { split: counts } : {}),
  };
}

/**
 * Days against a yardstick, the one rule for every wait a figure compares: within 5% of the yardstick is level;
 * slower is bad, faster good. `delta` is the subject's days minus the yardstick's.
 */
function daysAgainst(delta: number, yardstick: number | null, mine: number | null, name: string): FigureTrend {
  const d = Math.round(delta);
  const base = yardstick && yardstick > 0 ? yardstick : mine ?? 0;
  const level = d === 0 || (base > 0 && Math.abs(d) / base < 0.05);
  return level
    ? { text: `Near ${name}`, dir: "level", tone: "neutral" }
    : { text: `${formatInt(Math.abs(d))} ${d > 0 ? "slower" : "faster"} than ${name}`, dir: d > 0 ? "up" : "down", tone: d > 0 ? "bad" : "good" };
}

/** Median days to decision, against the field's when the sample can carry it. */
export function medianDaysCard(medianDays: number | null, standing: EntityStanding): StatCard {
  const { reliability, daysDelta, thinMedian, fieldDays } = standing;
  // With nothing certified or denied there's no decision to take a middle of (a median then comes from withdrawals).
  if (reliability.decided === 0) return { k: "Median days", v: NO_FIGURE, sub: "No decisions yet", icon: "days" };
  const card: StatCard = {
    k: "Median days",
    v: medianDays == null ? NO_FIGURE : formatInt(Math.round(medianDays)),
    sub: thinMedian ? `middle of ${formatInt(reliability.decided)} decided` : "days, filing to decision",
    icon: "days",
  };
  if (thinMedian || daysDelta == null) return card;
  card.trend = daysAgainst(daysDelta, fieldDays, medianDays, fieldDays ? `the field's ${formatInt(Math.round(fieldDays))}` : "the field");
  return card;
}

/** What a page calls its own subject beside everyone else. */
export const THIS_ENTITY = { employer: "This employer", firm: "This firm", job: "This job" } as const;
export type EntityKind = keyof typeof THIS_ENTITY;

/** The two 12-month waits a page shows, PERM and the wage request (src/lib/entityTimes.ts). */
export const WAIT_LABELS = {
  perm: { k: "Days to a PERM decision", counted: "decided" },
  pwd: { k: "Days to a wage determination", counted: "issued" },
} as const;

/**
 * A 12-month wait as a figure: the median with its middle half, the count it rests on and the window's last day, and
 * against everyone's median over the same window. Under MIN_DECIDED_FOR_MEDIAN decisions, the count alone.
 */
export function waitCard(which: keyof typeof WAIT_LABELS, w: WaitLine, kind: EntityKind): StatCard {
  const { k, counted } = WAIT_LABELS[which];
  const window = `in the 12 months to ${shortDate(w.through) ?? w.through}`;
  const median = shownWait(w.own);
  if (w.own.n === 0) return { k, v: NO_FIGURE, sub: `None ${counted} ${window}`, icon: "days" };
  if (median === null) {
    return { k, v: NO_FIGURE, sub: `${formatInt(w.own.n)} ${counted} ${window}, too few to say`, icon: "days" };
  }
  const slow = w.own.p75 !== null ? `, and a quarter took over ${formatInt(w.own.p75)}` : "";
  const card: StatCard = { k, v: formatInt(median), sub: `Half took this or less${slow}. ${formatInt(w.own.n)} ${counted} ${window}`, icon: "days" };
  const theirs = shownWait(w.everyone);
  if (theirs !== null) card.trend = daysAgainst(median - theirs, theirs, median, `everyone's ${formatInt(theirs)}`);
  if (theirs !== null) card.wait = { name: THIS_ENTITY[kind], median, everyone: theirs };
  return card;
}

/**
 * An entity page's two waits over the last 12 months, PERM and the wage request, each against everyone's over the same
 * days, as one compact figure row. Nothing when the page has neither.
 */
export function EntityWaits({ waits, kind, className }: { waits: { perm: WaitLine | null; pwd: WaitLine | null }; kind: EntityKind; className?: string }) {
  if (!waits.perm && !waits.pwd) return null;
  return (
    <section aria-label="How long the cases take, over the last 12 months" className={className}>
      <EntityStatCards cards={[waits.perm ? waitCard("perm", waits.perm, kind) : null, waits.pwd ? waitCard("pwd", waits.pwd, kind) : null]} />
    </section>
  );
}

/**
 * Whether a case waits longer at an employer that files few: this employer's size against the biggest filers', over the
 * same 12 months (every employer's decided cases pooled by how many it had). Nothing without both medians.
 */
export function EmployerSizeWait({ sizes, ownCount, className }: { sizes: readonly SizeWait[] | undefined; ownCount: number; className?: string }) {
  const own = sizeOf(sizes, ownCount);
  const biggest = sizes?.[sizes.length - 1] ?? null;
  const ownDays = own ? shownWait(own) : null;
  const bigDays = biggest ? shownWait(biggest) : null;
  if (!own || !biggest || ownDays === null || bigDays === null) return null;
  const cases = (label: string) => `${label} decided ${label === "1" ? "case" : "cases"}`;
  return (
    <p className={cn("text-base leading-relaxed text-soft", className)}>
      {own === biggest
        ? `Half the cases at employers with ${cases(own.label)} in these 12 months took ${formatInt(ownDays)} days or less.`
        : `Half the cases at employers this size (${cases(own.label)} in these 12 months) took ${formatInt(ownDays)} days or less. At employers with ${cases(biggest.label)}, ${formatInt(bigDays)}.`}
    </p>
  );
}

/**
 * The note under a page's 12-month waits: where each comes from and over which days, in two or three sentences. Null
 * when the page shows neither.
 */
export function waitNote(lines: { perm: WaitLine | null; pwd: WaitLine | null }): { head: string; body: ReactNode } | null {
  const { perm, pwd } = lines;
  if (!perm && !pwd) return null;
  const day = (iso: string) => shortDate(iso) ?? iso;
  return {
    head: "Days over the last 12 months",
    body: (
      <>
        Each wait is the middle case&apos;s days from filing, with the middle half of cases beside it, and everyone&apos;s
        is every case over the same days, so a gap belongs to this page and not to the queue.{" "}
        {perm
          ? perm.sweep
            ? `PERM: decided ${day(perm.from)} to ${day(perm.through)}, from DOL's files and then the decisions this site watched DOL make.`
            : `PERM: decided ${day(perm.from)} to ${day(perm.through)}, from DOL's files alone, since DOL's live record names no law firm or job.`
          : null}{" "}
        {pwd ? `Wage requests: determined ${day(pwd.from)} to ${day(pwd.through)}, from DOL's file, withdrawals left out.` : null}{" "}
        Under {MIN_DECIDED_FOR_MEDIAN} cases there&apos;s only the count.
      </>
    ),
  };
}

// ============================================================================
// POSITION IN THE FIELD
// ============================================================================

/** A field this small is a handful of points, not a distribution, so no plate. */
const MIN_COHORT_FOR_PLATE = 8;

/**
 * Where the subject's median days sit among every entity of its kind with enough decided cases to carry a rate, plus
 * any measure the page puts `first`. Approval has no field of its own: nearly every entity is at 100%, so it was one
 * spike, and its rank read against the average beside it as a contradiction. Entities under the bar are left out of the population, and a
 * subject under it is marked but not ranked.
 */
export function FieldPositionPlate({
  singular,
  plural,
  dist,
  standing,
  medianDays,
  lead,
  inCohortNote = "The line marks this one.",
  outOfCohortNote,
  first,
}: {
  /** The kind's noun: "sponsor". */
  singular: string;
  /** Its plural: "sponsors". */
  plural: string;
  dist: FieldDistribution;
  standing: EntityStanding;
  medianDays: number | null;
  /** The caption's opening, before the line about this subject. */
  lead: ReactNode;
  inCohortNote?: string;
  outOfCohortNote: string;
  /** A measure drawn before days. */
  first?: ReactNode;
}) {
  if (dist.cohort < MIN_COHORT_FOR_PLATE) return null;
  const { reliability, inCohort } = standing;
  return (
    <FigurePlate
      title="Position in the field"
      subject={`${formatInt(dist.cohort)} ${plural} with ${dist.minDecided}+ decided since FY${CURRENT_FIRST_FY}`}
      caption={
        <>
          {lead}{" "}
          {inCohort ? inCohortNote : outOfCohortNote}{" "}
          {dist.complete
            ? ""
            : `The scan behind this cohort didn’t reach past the last qualifying ${singular}, so read it as the busiest part of the field rather than all of it. `}
        </>
      }
      source="DOL PERM disclosure files"
      className="mt-8"
    >
      <div className={`grid [&>*]:min-w-0 grid-cols-1 gap-8 ${first ? "md:grid-cols-2" : "max-w-2xl"}`}>
        {first}
        {/* The days figure is real whatever the case count is, so the
            marker is drawn even for a subject outside the population. What
            is withheld is the PERCENTILE, because a percentile is a claim
            about membership and this subject is not a member. */}
        <FieldPosition
          population={dist.medianDays}
          value={medianDays}
          subjectInPopulation={inCohort}
          valueLabel={medianDays == null ? NO_FIGURE : `${Math.round(medianDays)} days`}
          measure={`Median days to decision since FY${CURRENT_FIRST_FY}`}
          betterWhen="lower"
          format={(x) => formatDays(Math.round(x))}
          counts={plural}
          gatherEnds
          note={`middle of ${formatInt(reliability.decided)} decided, too few to rank`}
        />
      </div>
    </FigurePlate>
  );
}

// ============================================================================
// NOTES
// ============================================================================

/**
 * The limits-panel caveat that an offered wage measures the job mix rather
 * than the filer, so the page draws it against no field.
 */
export function wageIsTheJobLimit({
  topOccupation,
  total,
  filers,
}: {
  topOccupation: FacetRow | undefined;
  total: number;
  /** Who chooses the roles: "they", or "their clients" for a law firm. */
  filers: string;
}): { head: string; body: ReactNode } {
  return {
    head: "The wage follows the job",
    body: (
      <>
        {topOccupation ? (
          <>
            Their filings are led by {keepWhole(topOccupation.label)}, {formatInt(topOccupation.n)} of{" "}
            {formatInt(total)}.{" "}
          </>
        ) : null}
        {`The median offered wage moves almost entirely with what roles ${filers}`}
        {" "}
        file. A software developer and a poultry cutter are different
        numbers wherever they&apos;re filed, so this figure isn&apos;t plotted
        against the field and no percentile is given for it: that
        comparison would rank occupation mix and call it pay. Wages by
        occupation are on the{" "}
        <IntentLink href="/perm-wages" className="link">
          wages page
        </IntentLink>
        .
      </>
    ),
  };
}

/**
 * Why the newest filings are missing here: DOL names the firm and the
 * occupation only when it publishes a case, while the live list carries the
 * employer from the day of filing.
 */
export function UnpublishedFilingsNote({ subject }: { subject: string }) {
  return (
    <p className="mt-8 max-w-3xl text-sm leading-relaxed text-muted-foreground">
      {`Filings newer than DOL's last published file can't be attributed to this ${subject} until DOL publishes them. The `}
      <IntentLink href="/perm-cases#live" className="link">live list</IntentLink>
      {" on the case search page carries them by employer."}
    </p>
  );
}
