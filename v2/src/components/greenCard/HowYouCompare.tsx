"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { Fragment, useId, useState, type ReactNode } from "react";

import { QueueBar } from "@/components/cases/detail/QueueBar";
import { RingChart, RingFigure } from "@/components/data/RingChart";
import { StepDaysTable } from "@/components/data/StepDaysTable";
import { WaitBars } from "@/components/data/WaitBars";
import { ForCase } from "@/components/greenCard/ForCase";
import { MovedWords, movedTone } from "@/components/greenCard/LaneAnswer";
import { PeerHistogramChart } from "@/components/greenCard/PeerHistogramChart";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { LineChart } from "@/components/numbers/LineChart";
import { StepBeside, StepPosted } from "@/components/timeline/StepBeside";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { KIND_LABELS } from "@/lib/caseStepEstimates";
import { formatInt, formatWholeShare, lowerFirst } from "@/lib/format";
import { placeShows, placeWords, type HomePeers, type HomePlace } from "@/lib/greenCard/home";
import {
  cutoffLine,
  gapHistory,
  linePicture,
  lineWords,
  peerHistogram,
  spreadWords,
  type Anchor,
  type FinalActionReading,
  type PeerSpread,
} from "@/lib/greenCard/pictures";
import type { Moved } from "@/lib/greenCard/sinceLastLook";
import type { CaseName } from "@/lib/myCase/whose";
import type { HereBeside } from "@/lib/stepBesideRoad";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";
import { monthTick, monthYear, shortDate } from "@convex/lib/months";

const linesOf = (places: readonly HomePlace[], said: string | null) => places.filter((p) => !p.asks && placeShows(p, said));

/** Whether there's anything to compare: the section draws nothing without it. */
export function comparesOn(peers: HomePeers | null, here: HereBeside | null, places: readonly HomePlace[], said: string | null): boolean {
  return !!peers || !!here || linesOf(places, said).length > 0;
}

/**
 * "How you compare", straight after the answer: the person beside everyone whose case is like theirs. People's own days
 * for the step lead where there are any; otherwise DOL's line does, then their filing month. A line that only asks for a
 * fact isn't drawn here: it's asked under What's next (YourGreenCard).
 */
export function HowYouCompare({
  peers,
  here = null,
  places,
  said,
  step,
  moved,
  whose,
  headingAs: H,
  cardAs,
  more,
}: {
  peers: HomePeers | null;
  /** The step they're at, beside the people whose case is closest to theirs (src/lib/stepBesideRoad.ts). */
  here?: HereBeside | null;
  places: readonly HomePlace[];
  /** The estimate the answer card has already printed. */
  said: string | null;
  /** The step the group is at ("the I-140"). */
  step: string | null;
  /** The month's share since the person last looked. */
  moved?: Moved;
  whose?: CaseName | null;
  headingAs: "h2" | "h3";
  cardAs: "h3" | "h4";
  /** The cards of other roads, under these, so a page has one such section. */
  more?: ReactNode;
}): ReactNode {
  const headingId = useId();
  if (!comparesOn(peers, here, places, said)) return null;
  const lines = linesOf(places, said);
  const people = here ? <HereCard key="peers" here={here} peers={peers} headingAs={cardAs} moved={moved} /> : peers ? <PeersCard key="peers" peers={peers} headingAs={cardAs} moved={moved} step={step} /> : null;
  return (
    <section aria-labelledby={headingId} data-tour="gc-peers">
      <H id={headingId} className={SECTION_TITLE}>
        How you compare
      </H>{" "}
      <ForCase whose={whose} />{" "}
      {/* Two to a row on a computer; the one left over takes the row, its words beside its picture. */}
      <div className={cn("mt-5 grid grid-cols-1 gap-5 [&>*]:min-w-0", lines.length + (peers || here ? 1 : 0) > 1 && "lg:grid-cols-2", !here && "lg:[&>*:last-child:nth-child(odd)]:col-span-full", here && lines.length % 2 === 1 && "lg:[&>*:last-child]:col-span-full")}>
        {here || peers?.spread ? people : null}{" "}
        {lines.map((p) => (
          <PlaceCard key={p.key} p={p} headingAs={cardAs} said={said} aheadShown={p.key === "perm" || p.key === "pwd"} />
        ))}{" "}
        {here || peers?.spread ? null : people}
      </div>
      {more ? (
        <div data-other-roads="" className="mt-5 grid grid-cols-1 gap-5 empty:hidden [&>*]:min-w-0">
          {more}
        </div>
      ) : null}
    </section>
  );
}

/**
 * "How you compare" over the roads with no green card at their end, a card a road (HereCard). A road with nothing honest
 * to say draws no card, and the section stays away while none has one.
 */
export function RoadsCompare({ children }: { children: ReactNode }) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} data-tour="gc-peers" className="hidden has-[article]:block">
      <h2 id={headingId} className={SECTION_TITLE}>
        How you compare
      </h2>{" "}
      <div className="mt-5 grid grid-cols-1 gap-5 [&>*]:min-w-0">{children}</div>
    </section>
  );
}

/**
 * People like you, at the step they're on: the same comparison the timeline draws, across the whole row, with what the
 * agency, our count and people's reports each say kept under it.
 */
export function HereCard({ here, peers, headingAs: H, moved, whose }: { here: HereBeside; peers: HomePeers | null; headingAs: "h3" | "h4"; moved?: Moved; whose?: CaseName | null }) {
  return (
    <article className="object p-5 sm:p-6 lg:col-span-full" data-compare="peers">
      <H className="font-heading text-lg font-bold">People like you</H>{" "}
      <ForCase whose={whose} />{" "}
      <p className="mt-1 text-base text-soft">
        <KeepWhole>{`Your ${lowerFirst(here.title)}, beside ${here.beside || here.posted?.month ? "other people's" : "USCIS's posted time"}.`}</KeepWhole>
      </p>{" "}
      {here.beside ? <StepBeside c={here.beside} month={here.month} className="mt-5" /> : <StepPosted c={here.posted!} sinceFiling className="mt-5" />}{" "}
      {moved ? (
        <p className={cn("mt-4 flex items-center gap-1 text-sm font-semibold", movedTone(moved))}>
          <MovedWords moved={moved} />
        </p>
      ) : null}{" "}
      {peers && peers.rows.length > 1 ? <SourceRows rows={peers.rows} /> : null}{" "}
      <p className="mt-3 flex flex-wrap gap-x-6 text-sm">
        <IntentLink href="/timeline?view=steps" className="link inline-flex min-h-11 items-center font-semibold">
          Every step, compared
        </IntentLink>{" "}
        {peers ? (
          <IntentLink href={peers.href} className="link inline-flex min-h-11 items-center font-semibold">
            All the figures
          </IntentLink>
        ) : null}
      </p>
    </article>
  );
}

/** What each kind of source says, in its own words. */
function SourceRows({ rows }: { rows: HomePeers["rows"] }) {
  return (
    <dl className="mt-4 space-y-3">
      {rows.map((r) => (
        <div key={r.kind} data-source-kind={r.kind} className="border-l-2 border-border pl-3">
          <dt className="text-sm font-bold">{KIND_LABELS[r.kind]}</dt>{" "}
          <dd className="text-sm leading-relaxed text-muted-foreground">
            <KeepWhole>{r.text}</KeepWhole>
          </dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * People like you: for a step people reported, their days among everyone's as bars; otherwise the share of their month
 * decided, as a ring with their side of it marked. On a wide card the words sit beside the picture.
 */
function PeersCard({ peers, headingAs: H, moved, step }: { peers: HomePeers; headingAs: "h3" | "h4"; moved?: Moved; step: string | null }) {
  return (
    <article className="object @container p-5 sm:p-6" data-compare="peers">
      <H className="font-heading text-lg font-bold">People like you</H>{" "}
      <div className="grid grid-cols-1 gap-x-10 @3xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] [&>*]:min-w-0">
        {peers.spread ? <PeerSpreadChart s={peers.spread} step={step} /> : peers.share !== null ? <MonthShare decided={peers.share} standing={peers.standing} /> : null}{" "}
        <div className="mt-4">
          <p className="text-base leading-relaxed">
            <KeepWhole>{peers.line}</KeepWhole>
          </p>{" "}
          {moved ? (
            <p className={cn("mt-1 flex items-center gap-1 text-sm font-semibold", movedTone(moved))}>
              <MovedWords moved={moved} />
            </p>
          ) : null}{" "}
          {peers.rows.length > 0 ? <SourceRows rows={peers.rows} /> : null}{" "}
          <p className="mt-3 text-sm">
            <IntentLink href={peers.href} className="link inline-flex min-h-11 items-center font-semibold">
              All the figures
            </IntentLink>
          </p>
        </div>
      </div>
    </article>
  );
}

/** The filing month's cases as a ring, decided and still waiting, with the person's own side marked in the list. */
function MonthShare({ decided, standing }: { decided: number; standing: HomePeers["standing"] }) {
  const side = standing === "waiting" ? "waiting" : standing === "ahead" || standing === "decided" ? "decided" : null;
  const you = (
    <span data-peer-side={side} className="inline-block border-2 border-foreground bg-primary px-1.5 text-sm font-bold text-primary-foreground">
      You
    </span>
  );
  return (
    <RingChart
      className="mt-4"
      label="How much of your filing month is decided"
      say={formatWholeShare}
      parts={[
        { key: "decided", label: "Decided", value: decided, color: "var(--chart-green)", note: side === "decided" ? you : undefined, tip: `${formatWholeShare(decided)} decided` },
        { key: "waiting", label: "Still waiting", value: 1 - decided, color: "var(--chart-yellow)", note: side === "waiting" ? you : undefined, tip: `${formatWholeShare(1 - decided)} still waiting` },
      ]}
    >
      <RingFigure figure={formatWholeShare(decided)} words="decided" />
    </RingChart>
  );
}

/**
 * One line the person stands in, as a large figure: how many are ahead, DOL's queue month by month where it has one,
 * then the estimate and what it rests on, dated; or, with nothing to place them by, what to add.
 */
function PlaceCard({ p, headingAs: H, said, aheadShown = false }: { p: HomePlace; headingAs: "h3" | "h4"; said: string | null; aheadShown?: boolean }) {
  // The card's first line is its answer and leads; once the card above has said it, what's left isn't set in bold.
  const kept = placeWords(p).filter((l) => l !== said);
  const lead = kept[0] !== undefined && kept[0] === p.lines[0] ? kept[0] : undefined;
  const rest = lead === undefined ? kept : kept.slice(1);
  const queue = !!p.months && p.months.length > 0;
  return (
    <article className="object flex flex-col p-5 sm:p-6" data-place={p.key}>
      <H className="font-heading text-lg font-bold">
        <KeepWhole>{p.title}</KeepWhole>
      </H>{" "}
      {p.key === "line" && p.bulletin ? <LineBar r={p.bulletin} /> : null}{" "}
      {/* The answer card above already says how many are ahead: said once. */}
      {p.ahead && !queue && !aheadShown ? (
        <p className="mt-3">
          <span className="block font-heading text-4xl font-bold leading-none tabular-nums">{p.ahead.figure}</span>{" "}
          <span className="mt-2 block text-base">{p.ahead.words}</span>
        </p>
      ) : null}{" "}
      {queue ? <QueueBar rows={p.months!} perDay={p.perDay ?? null} total={!aheadShown} what={p.key === "pwd" ? "Wage requests" : undefined} className="mt-3" /> : null}{" "}
      {lead ? (
        <p className={p.ahead || p.months ? "mt-4 text-base font-semibold leading-relaxed" : "mt-3 text-base leading-relaxed"}>
          <KeepWhole>{lead}</KeepWhole>
        </p>
      ) : null}{" "}
      {rest.map((l) => (
        <Fragment key={l}>
          {" "}
          <p className="mt-2 text-sm text-muted-foreground">
            <KeepWhole>{l}</KeepWhole>
          </p>
        </Fragment>
      ))}{" "}
      <p className="mt-auto pt-3 text-sm">
        <IntentLink href={p.href} className="link inline-flex min-h-11 items-center font-semibold">
          {p.href.startsWith("/cases/")
            ? "Your case's estimate, in full"
            : p.href === "/visa-bulletin"
              ? "The visa bulletin"
              : p.href.startsWith("/visa-bulletin/")
                ? "This line in the visa bulletin"
                : "Visa availability, in full"}
        </IntentLink>
      </p>
    </article>
  );
}

/** A label pinned to its mark on a bar: from the mark rightward, centred on it, or up to it, so it stays on the bar. */
const ANCHOR: Record<Anchor, string> = { start: "", middle: "-translate-x-1/2", end: "-translate-x-full" };

/** The person's own mark on a bar: a lime post with an ink edge, taller than the bar so it reads above any band or tick. */
function YouPost({ at }: { at: number }) {
  return <span className="absolute -inset-y-2 w-1.5 -translate-x-1/2 border-2 border-foreground bg-primary" style={{ left: `${at}%` }} />;
}

/** The "You" chip, on its mark's spot above or below a bar. */
function YouChip({ at, anchor, children }: { at: number; anchor: Anchor; children?: ReactNode }) {
  return (
    <span className={cn("absolute flex items-center gap-1.5 whitespace-nowrap", ANCHOR[anchor])} style={{ left: `${at}%` }}>
      <span className="border-2 border-foreground bg-primary px-1.5 text-sm font-bold text-primary-foreground">You</span>{" "}
      {children}
    </span>
  );
}

/**
 * The person's days among the people who reported the same step: how many took how long, with the person's own bar
 * marked. A figure stored before those counts were kept draws two bars instead, the person's days and everyone's.
 */
function PeerSpreadChart({ s, step = null }: { s: PeerSpread; step?: string | null }) {
  const h = peerHistogram(s.bins, s.days);
  if (h) return <PeerHistogramChart h={h} days={s.days} step={step} />;
  return (
    <div className="mt-4">
      <p className="text-base font-semibold" data-answer="">
        {spreadWords(s)}
      </p>{" "}
      <WaitBars
        className="mt-3"
        label={`Your days so far against everyone's${step ? `, ${step}` : ""}`}
        rows={[
          { key: "you", label: "You, so far", days: s.days, tone: "own", tip: `You, so far\nDay ${formatInt(s.days)}` },
          { key: "everyone", label: "Half of everyone, by", days: s.median },
        ]}
      />{" "}
      {/* The same figures to read at a glance: the person's days so far against people's usual and slower days. */}
      <StepDaysTable
        caption={`Days from filing${step ? `, ${step}` : ""}`}
        rows={[{ name: step ? step.replace(/^the /i, "").replace(/^./, (c) => c.toUpperCase()) : "This step", days: s.days, median: s.median, p75: s.p75 }]}
      />
    </div>
  );
}

/**
 * The priority date against this month's Final Action cutoff: dates the cutoff has reached in green, dates still
 * waiting in yellow (the status colours), the cutoff as an ink tick and the person's date as a lime "You". The verdict
 * is said first, in words: current, or how far behind.
 */
function LineBar({ r }: { r: FinalActionReading }) {
  const pic = linePicture(r);
  if (!pic) return null;
  const reached = pic.kind === "open" ? 100 : pic.cutoff;
  return (
    <div className="mt-3">
      <p className={cn("font-heading text-lg font-bold", pic.current ? "text-data-good-ink" : "text-data-warn-ink")}>{pic.words}</p>{" "}
      <p className="sr-only">{lineWords(r, pic)}</p>{" "}
      <div aria-hidden="true" className="mt-1">
        <div className="relative h-7 text-sm">
          {pic.kind === "date" ? (
            <span className={cn("absolute bottom-1 whitespace-nowrap", ANCHOR[pic.cutoffAnchor])} style={{ left: `${pic.cutoff}%` }}>
              {"Cutoff "}
              <span className="font-mono">{pic.cutoffDay}</span>
            </span>
          ) : (
            <span className="absolute bottom-1 left-0">Every date is current</span>
          )}
        </div>{" "}
        <div className="relative h-5 border border-input">
          <span className="absolute inset-y-0 left-0 bg-[var(--chart-green)]" style={{ width: `${reached}%` }} />{" "}
          <span className="absolute inset-y-0 right-0 bg-[var(--chart-yellow)]" style={{ width: `${100 - reached}%` }} />{" "}
          {pic.kind === "date" ? (
            <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 bg-foreground ring-2 ring-card" style={{ left: `${pic.cutoff}%` }} />
          ) : null}{" "}
          <YouPost at={pic.you} />
        </div>{" "}
        {pic.kind === "date" ? (
          <div className="mt-1 flex justify-between gap-4 text-sm font-semibold">
            <span>Reached by the cutoff</span>{" "}
            <span>Still waiting</span>
          </div>
        ) : null}{" "}
        <div className="relative mt-3 h-7">
          <YouChip at={pic.you} anchor={pic.youAnchor}>
            <span className="font-mono text-sm">{shortDate(r.priorityDate) ?? r.priorityDate}</span>
          </YouChip>
        </div>{" "}
        <p className="mt-1 text-sm text-muted-foreground">{`Final Action chart, ${monthYear(r.bulletinMonth) ?? "newest"} bulletin`}</p>
      </div>{" "}
      <GapColumns r={r} />
    </div>
  );
}

/** The bulletins the gap's chart shows until the reader picks another span. */
const GAP_SPAN = 24;

/**
 * The gap between the priority date and the cutoff over the line's last bulletins (gapHistory): a column a bulletin,
 * its height the months still behind, so a closing gap reads as falling columns. Unavailable and missing months are
 * outlines, never zero. Said first in one sentence; the chart's own table reads every month.
 */
function GapColumns({ r }: { r: FinalActionReading }) {
  const [span, setSpan] = useState(String(GAP_SPAN));
  const all = r.history ?? [];
  // Six dated bulletins in the usual two years, or nothing to show and nothing to pick.
  if (gapHistory({ ...r, history: all.slice(-GAP_SPAN) }).filter((p) => p.behind !== null).length < 6) return null;
  const shown = span === "all" ? r : { ...r, history: all.slice(-Number(span)) };
  const points = gapHistory(shown);
  const read = points.filter((p) => p.behind !== null);
  const picker =
    all.length > 12 ? (
      <div className="flex">
        <ChoiceBox label="Time shown" value={span} onChange={setSpan}>
          <option value="12">{"Last 12 months "}</option>
          <option value={String(GAP_SPAN)}>{"Last 2 years "}</option>
          {all.length > 60 ? <option value="60">{"Last 5 years "}</option> : null}
          {all.length > GAP_SPAN ? <option value="all">{"Every bulletin we hold "}</option> : null}
        </ChoiceBox>
      </div>
    ) : null;
  if (read.length === 0) {
    return (
      <div className="mt-5 space-y-3 border-t border-border pt-4">
        {picker}{" "}
        <p className="text-base">No bulletin in that time prints a cutoff to compare.</p>
      </div>
    );
  }
  const first = read[0]!;
  const last = read[read.length - 1]!;
  const months = (n: number) => `${formatInt(Math.round(n))} ${Math.round(n) === 1 ? "month" : "months"}`;
  const change = last.behind! - first.behind!;
  const said =
    last.behind === 0
      ? `Your date is reached in the ${monthYear(last.month) ?? last.month} bulletin.`
      : Math.abs(change) < 1
        ? `The gap has held at about ${months(last.behind!)} since ${monthYear(first.month) ?? first.month}.`
        : `The gap ${change < 0 ? "closed" : "grew"} by ${months(Math.abs(change))} since ${monthYear(first.month) ?? first.month}, to ${months(last.behind!)}.`;
  const columns: Column[] = points.map((p, i) => ({
    key: p.month,
    label: monthYear(p.month) ?? p.month,
    value: Math.round(p.behind ?? 0),
    gap: p.behind === null,
    now: i === points.length - 1,
    tip: `${monthYear(p.month) ?? p.month}\n${
      p.state === "unavailable" ? "Unavailable" : p.state === "missing" ? "No cell this month" : p.behind === 0 ? "Your date is reached" : `${months(p.behind!)} behind`
    }`,
  }));
  // The cutoff date month by month, a line that climbs as the line moves: a large gap moving a little reads flat as
  // columns from zero, but a cutoff moving 14 months in two years reads as a rise. Columns when no month prints a date.
  const line = cutoffLine(shown);
  if (line) {
    return (
      <div className="mt-5 border-t border-border pt-4">
        {picker}{" "}
        <p className={cn("text-base font-semibold", picker && "mt-3")}>{said}</p>{" "}
        <LineChart
          points={line.points}
          label="The Final Action cutoff for your line, each bulletin"
          noun=""
          valueName="Cutoff"
          format={(v) => shortDate(new Date(Math.round(v) * 86_400_000).toISOString().slice(0, 10)) ?? ""}
          axisFormat={(v) => monthTick(new Date(Math.round(v) * 86_400_000).toISOString().slice(0, 7)) ?? ""}
          xTicks={3}
          dateLabel={(d) => monthTick(d.slice(0, 7)) ?? d}
          className="mt-3"
        />{" "}
        <p className="mt-2 text-sm text-muted-foreground">{line.words}</p>
      </div>
    );
  }
  return (
    <div className="mt-5 border-t border-border pt-4">
      {picker}{" "}
      <p className={cn("text-base font-semibold", picker && "mt-3")}>{said}</p>{" "}
      <ColumnChart
        columns={columns}
        label="Months your priority date sat behind the Final Action cutoff, each bulletin"
        first={monthTick(points[0]!.month) ?? points[0]!.month}
        last={monthTick(points[points.length - 1]!.month) ?? points[points.length - 1]!.month}
        unit="months behind"
        tone="yellow"
        height="h-24 sm:h-28"
        showMax={false}
        gapKey="Unavailable, or no cell, that month"
        className="mt-3"
      />
    </div>
  );
}

