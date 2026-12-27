import { Fragment } from "react";
import Link from "next/link";

import {
  CATEGORIES,
  COUNTRIES,
  DATE_FIELDS,
  DETAIL_DATES,
  METRIC_MIN_N,
  CONTACT_KINDS,
  RECENT_MIN,
  ROUTES,
  type BoardRow,
  type UpdatesSummary,
  type RfeSummary,
  type WaitingView,
  type RecentApprovals,
} from "@/lib/communityTimeline";
import { ChartTips } from "@/components/data/ChartTips";
import { FinePrint } from "@/components/data/FinePrint";
import { StepFigures } from "@/components/community/StepFigures";
import type { ReportedSummary, SideFigure } from "@/lib/reportedSummary";
import { CONSULATE_SIDE } from "@/lib/formSteps";
import { cn } from "@/lib/utils";
import { PagedTable, type PagedColumn } from "@/components/ui/paged-table";
import { PhonePart } from "@/components/ui/phone-part";
import { FoldedFigures } from "@/components/ui/phone-table";
import { ScrollBox } from "@/components/ui/scroll-box";
import { postNameFromSlug } from "@/lib/consular/postName";
import { officeByCode } from "@/lib/uscisOffices";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NOT_LISTED, accountCode, codeWithMeaning } from "@/lib/uscis/accountCodes";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The visual half of the green card timelines page, server-rendered, no
 * client code. Three pieces: the stage medians (a bar per stage, the middle
 * half drawn and the median marked), the board (one row per shared timeline,
 * each a track of dots placed by days since PERM filing), and the RFE counts.
 *
 * EVERY NUMBER CARRIES ITS COUNT, and a stage below the minimum says so in
 * words instead of drawing a bar. A median over three self-reported dates is
 * an anecdote with a decimal point.
 */

const label = <T extends { id: string; label: string }>(list: readonly T[], id: string | null) =>
  id ? (list.find((x) => x.id === id)?.label ?? id) : null;

const monthName = (ym: string) =>
  new Date(`${ym}-15T12:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" });

const days = (n: number) => `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"}`;

/** The stops a board row can show, in order, with a short name for the key. */
const STOPS = [
  { id: "permFiledOn", short: "PERM filed" },
  { id: "permCertifiedOn", short: "PERM certified" },
  ...DATE_FIELDS.map((f) => ({ id: f.id as string, short: f.short as string })),
  ...DETAIL_DATES.map((f) => ({ id: f.id as string, short: f.short as string })),
  { id: "i140DeniedOn", short: "I-140 denied" },
  { id: "i485DeniedOn", short: "I-485 denied" },
  { id: "i130InterviewOn", short: "I-130 interview" },
  { id: "interviewScheduledOn", short: "Interview scheduled" },
  // A case finishing abroad: the National Visa Center's steps, then what comes after the interview (the visa's own mark is the green card's).
  { id: "nvcReceivedOn", short: "NVC case created" },
  { id: "nvcWelcomeLetterOn", short: "Welcome letter" },
  { id: "nvcFeesPaidOn", short: "NVC fees paid" },
  { id: "ds260SubmittedOn", short: "DS-260 submitted" },
  { id: "nvcDocumentarilyCompleteOn", short: "Documentarily complete" },
  { id: "consularAdminProcessingOn", short: "On hold under 221(g)" },
  { id: "consularDocumentsSentOn", short: "Documents sent" },
  { id: "passportReturnedOn", short: "Passport back" },
  { id: "usEntryOn", short: "Entered the US" },
] as const;

/**
 * Tones by stage family (round 3, Oct 15 2026: no black or grey marks). A
 * decision is green, dark for DOL's certification and lime for USCIS's
 * approvals, and a denial red; a filing is the waiting yellow; the work and travel papers are
 * blue; the interview stays an open ring and biometrics an open square. The
 * key names every one, and the green card is a diamond, so no mark depends on
 * its colour alone.
 */
const DOT: Record<string, string> = {
  permFiledOn: "bg-chart-yellow",
  i130FiledOn: "bg-chart-yellow",
  i130ApprovedOn: "bg-primary",
  permCertifiedOn: "bg-data-good-ink",
  i140FiledOn: "bg-chart-yellow",
  i140ApprovedOn: "bg-primary",
  i485FiledOn: "bg-chart-yellow",
  biometricsOn: "bg-card",
  eadOn: "bg-chart-blue",
  apOn: "bg-chart-blue",
  i485jApprovedOn: "bg-chart-blue",
  interviewOn: "bg-card",
  greenCardOn: "bg-primary",
  premiumOn: "bg-chart-yellow",
  officeMovedOn: "bg-chart-blue",
  cardArrivedOn: "bg-data-good-ink",
  i140DeniedOn: "bg-data-bad",
  i485DeniedOn: "bg-data-bad",
  i130InterviewOn: "bg-card",
  interviewScheduledOn: "bg-chart-blue",
  nvcReceivedOn: "bg-chart-yellow",
  nvcWelcomeLetterOn: "bg-chart-blue",
  nvcFeesPaidOn: "bg-chart-blue",
  ds260SubmittedOn: "bg-chart-yellow",
  nvcDocumentarilyCompleteOn: "bg-primary",
  consularAdminProcessingOn: "bg-chart-yellow",
  consularDocumentsSentOn: "bg-chart-blue",
  passportReturnedOn: "bg-chart-blue",
  usEntryOn: "bg-data-good-ink",
};

/** A mark's outline: the green card a diamond, biometrics and a denial a square, every other step a circle. */
const shape = (id: string) => (id === "greenCardOn" ? "rotate-45" : id === "biometricsOn" || id.endsWith("DeniedOn") ? "" : "rounded-full");

/** One step's mark, by the step's id: the same on every list of shared timelines. */
export const markLook = (id: string) => cn(DOT[id], shape(id));

/** How many days a list's tracks run to: past its longest case, in whole quarters of a year, never under one year. */
export const trackSpan = (days: readonly number[]) => Math.ceil(Math.max(365, ...days) / 90) * 90;

/** One case as marks on a line, each placed by its days from the first step. A picture of the words beside it, so hidden from a screen reader. */
export function StepTrack({ marks, span }: { marks: readonly { id: string; day: number; look: string; tip: string }[]; span: number }) {
  return (
    <div className="relative mx-1.5 h-5" aria-hidden="true">
      <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 bg-chart-sage" />
      {marks.map((m) => (
        <span
          key={m.id}
          data-tip={m.tip}
          className={cn("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 border-input border", m.look)}
          style={{ left: `${Math.max(0, Math.min(100, (m.day / span) * 100))}%` }}
        />
      ))}
    </div>
  );
}

/** What each mark on a list's tracks means. */
export function MarkKey({ marks }: { marks: readonly { id: string; look: string; words: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm" aria-label="What each mark means">
      {marks.map((m) => (
        <Fragment key={m.id}>
          {" "}
          <li className="inline-flex items-center gap-2">
            <span className={cn("inline-block size-3 border-input border", m.look)} aria-hidden="true" /> {keepWhole(m.words)}
          </li>
        </Fragment>
      ))}
    </ul>
  );
}

/**
 * The figures beside the case: each form's RFEs, the I-485's Supplement J, a student's OPT work permits and the I-539s,
 * from every source that reports one, and a spouse's H-4 papers, which only the timelines saved on PERM Tracker carry
 * (the summary's `side`, D7). Drawn under the steps with the steps' own cards. Nothing until one of them has a figure,
 * and a step nobody has reported isn't named: a list of "too few" would only repeat that.
 */
export function BesideTheCase({
  side,
  title = "Beside the case: RFEs, Supplement J, H-4 and student papers, the I-140 window, denials",
}: {
  side: readonly SideFigure[] | undefined;
  /** The heading, where only some of the figures are drawn. */
  title?: string;
}) {
  const all = side ?? [];
  const measured = all.filter((s) => s.median !== null);
  if (measured.length === 0) return null;
  const waiting = all.filter((s) => s.median === null && s.allTime > 0);
  return (
    <div className="mt-8">
      <h3 className="font-heading text-xl font-bold">
        <KeepWhole>{title}</KeepWhole>
      </h3>{" "}
      <StepFigures steps={measured} className="mt-4" />{" "}
      {waiting.length ? (
        <div className="mt-3 max-w-3xl text-base text-muted-foreground">
          <p>Too few cases yet for a figure:</p>{" "}
          <ul className="mt-1 list-disc pl-5">
            {waiting.map((s) => (
              <li key={s.id}>
                <KeepWhole>{s.label}</KeepWhole>{" "}
              </li>
            ))}
          </ul>
        </div>
      ) : null}{" "}
      {/* Where each figure's cases come from sits under the figures, folded. */}
      <FinePrint summary="How these are counted" className="mt-3">
        <p>
          <KeepWhole>
            {(all.some((s) => s.id.includes("rfe-")) ? "Each RFE counts on its own form, the I-140 or the I-485, from every source that reports one. " : "") +
              (all.some((s) => CONSULATE_SIDE.has(s.id) && s.id !== "consular-notice") ? "What comes after the interview is counted only from the timelines people saved here. " : "") +
              (all.some((s) => s.id.startsWith("h4-")) ? "The H-4 dates come only from the timelines people saved here. " : "") +
              "Each figure counts the last 6 months, or 12 when 6 hold too few."}
          </KeepWhole>
        </p>
      </FinePrint>
    </div>
  );
}

/** The marks the board draws: only the steps somebody listed here has. */
export function BoardKey({ rows }: { rows: readonly BoardRow[] }) {
  const drawn = new Set(rows.flatMap((r) => rowMarks(r).map((m) => m.id)));
  return <MarkKey marks={STOPS.filter((s) => drawn.has(s.id)).map((s) => ({ id: s.id, look: markLook(s.id), words: s.short }))} />;
}

const dayName = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/**
 * The approvals people reported this week, so a day like a wave of work permits shows as a count. Each step prints
 * once RECENT_MIN people report it in the week; below that it reads "fewer than" the floor, never one person's date.
 */
/** The week's approvals: the shared timelines' (Convex) or every reported case's (the summary), one shape. */
export function RecentApprovals({
  recent,
  month,
  links,
  atLeast = false,
}: {
  recent: Pick<RecentApprovals, "from" | "through"> & { steps: readonly { id: string; label: string; count: number | null }[] };
  /** The last 30 days' decisions from every source, said under the week's (the summary's headline). */
  month?: ThirtyDays | null;
  links?: ThirtyDayLinks;
  /** The counts are whole groups of five (the board's own week): "5 or more". */
  atLeast?: boolean;
}) {
  const counted = recent.steps.filter((s) => s.count !== null);
  const few = recent.steps.filter((s) => s.count === null);
  return (
    <section className="mt-8" aria-labelledby="recent-h">
      <h2 id="recent-h" className={SECTION_TITLE}>
        Approvals reported this week
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base text-muted-foreground">
        {`${dayName(recent.from)} to ${dayName(recent.through)}, by the dates people added.`}
      </p>{" "}
      {counted.length > 0 ? (
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
          {counted.map((s) => (
            <li key={s.id} className="flex items-baseline justify-between gap-3 border-2 border-border px-4 py-3">
              <span>{keepWhole(s.label)}</span>{" "}
              <span className="font-heading text-xl font-bold tabular-nums">{`${s.count!.toLocaleString("en-US")}${atLeast ? " or more" : ""}`}</span>{" "}
            </li>
          ))}
        </ul>
      ) : null}{" "}
      {few.length > 0 ? (
        <p className="mt-3 text-base text-muted-foreground">
          {keepWhole(`${counted.length > 0 ? "Fewer" : "So far, fewer"} than ${RECENT_MIN} people each: ${few.map((s) => s.label).join(", ")}.`)}
        </p>
      ) : null}{" "}
      {month ? <ThirtyDayLine month={month} links={links} className="mt-3" /> : null}{" "}
      {counted.length === 0 ? (
        <p className="mt-3 text-base text-soft">Got a work permit, a travel document or a green card this week? Adding the date is how a wave shows here.</p>
      ) : null}
    </section>
  );
}

/** The last 30 days' green cards, I-140 and PERM decisions, as people reported them (`headline` of the summary). */
export interface ThirtyDays {
  greenCards: number;
  i140s: number;
  perm: number;
}

/** Where "how soon" opens on the step a word names, over the last month. */
export interface ThirtyDayLinks {
  greenCards?: string;
  perm?: string;
}

const linked = (href: string | undefined, words: string) =>
  href ? (
    <Link href={href} className="link">
      {words}
    </Link>
  ) : (
    words
  );

/**
 * The last 30 days in one line under the week's approvals: a wave this week reads against the month around it. It was
 * a fifth figure in the page's top row (Nov 23 2026), where it crowded out the step durations.
 */
export function ThirtyDayLine({ month, links, className }: { month: ThirtyDays; links?: ThirtyDayLinks; className?: string }) {
  const f = (n: number) => n.toLocaleString("en-US");
  return (
    <p className={cn("text-base leading-relaxed", className)}>
      In the last 30 days: <b className="font-heading text-xl font-bold tabular-nums">{f(month.greenCards)}</b>{" "}
      {linked(links?.greenCards, month.greenCards === 1 ? "green card" : "green cards")}, with {f(month.i140s)}<KeepWhole>{" I-140 and "}</KeepWhole>{f(month.perm)} {linked(links?.perm, "PERM decisions")},
      reported by the people who got them.
    </p>
  );
}

const stopName = (id: string, route: string | null = null): string =>
  id === "greenCardOn" && route === "consular" ? "Visa issued" : (STOPS.find((s) => s.id === id)?.short ?? id);

/** The first step a row's days count from. A backend older than Dec 26 2026 names only the PERM filing. */
const rowStart = (r: BoardRow) => r.start ?? (r.filedMonth ? { id: "permFiledOn" as const, month: r.filedMonth } : null);

/** A row's dated steps in the order they happened, each with its days from the row's first one. */
function rowMarks(r: BoardRow): { id: string; day: number }[] {
  const start = rowStart(r);
  if (!start) return [];
  const dated = r.stops.flatMap((s) => {
    const day = s.fromStart === undefined ? s.day : s.fromStart;
    return day !== null && day >= 0 ? [{ id: s.id as string, day }] : [];
  });
  // The PERM filing is a row's start and never one of its stops.
  return [...(start.id === "permFiledOn" ? [{ id: "permFiledOn", day: 0 }] : []), ...dated].sort((a, b) => a.day - b.day);
}

/** The row's one month: the I-485's where it has one that shows, else its start's (convex/lib/communityTimeline.ts settled). */
const rowMonth = (r: BoardRow) => {
  const start = rowStart(r);
  if (start?.month) return { id: start.id as string, month: start.month };
  const stands = start ? r.stops.find((s) => s.month && (s.fromStart ?? null) !== null) : undefined;
  return stands ? { id: stands.id as string, month: stands.month! } : null;
};

/** "I-485 filed, Jul 2026", or "I-140 filed (I-485 filed Jul 2026)". */
const startText = (r: BoardRow) => {
  const start = rowStart(r);
  const at = rowMonth(r);
  if (!start) return "No month yet";
  if (!at) return stopName(start.id);
  return at.id === start.id ? `${stopName(start.id)}, ${monthName(at.month)}` : `${stopName(start.id)} (${stopName(at.id)} ${monthName(at.month)})`;
};

export function BoardTable({ rows }: { rows: readonly BoardRow[] }) {
  const marks = rows.map(rowMarks);
  const span = trackSpan(marks.flatMap((m) => m.map((s) => s.day)));
  const routeName = (r: BoardRow) => (r.route ? (label(ROUTES, r.route) ?? "").replace(/ \(.*\)$/, "") : "");
  // Said on a row only where the rows differ: one route for everybody is no news on each.
  const routes = new Set(rows.map(routeName));
  const cell = "px-3 py-3 max-sm:px-2 align-top";
  const columns: PagedColumn[] = [
    { label: "Case", className: "px-3 py-2 max-sm:px-2 font-bold", keys: rows.map((r) => label(CATEGORIES, r.category)) },
    { label: "Country", className: "px-3 py-2 font-bold", keys: rows.map((r) => label(COUNTRIES, r.country)), fold: true },
    { label: "Started with", className: "px-3 py-2 font-bold", keys: rows.map((r) => rowMonth(r)?.month ?? null), descending: true, date: true, fold: true },
    {
      label: `Days since, 0 to ${span.toLocaleString("en-US")}`,
      sortLabel: "Days since the first step",
      className: "w-1/2 px-3 py-2 max-sm:px-2 font-bold",
      // Ordered by the furthest step each case has reached.
      keys: marks.map((m) => m.at(-1)?.day ?? null),
      descending: true,
    },
  ];
  return (
    <ChartTips label="Shared timelines, each step by days from the first one">
      <PagedTable
        label="Shared timelines"
        noun="timelines"
        perPage={10}
        phonePerPage={5}
        columns={columns}
        headClassName="bg-sage text-left"
        tableClassName="w-full border-collapse text-left text-base"
        boxClassName="border-t-2 border-[var(--object-border)]"
        rows={rows.map((r, i) => {
          const shown = marks[i]!;
          const later = shown.filter((s) => s.id !== rowStart(r)?.id);
          const rfes = r.rfes?.length ? r.rfes : r.rfe ? [r.rfe] : [];
          const country = label(COUNTRIES, r.country) ?? "Not given";
          return (
            <tr key={i} className="border-t-2 border-border/40">
              <th scope="row" className={cn(cell, "text-left font-normal")}>
                <span className="font-semibold">{keepWhole(label(CATEGORIES, r.category) ?? "Category not given")}</span>{" "}
                {routes.size > 1 ? <span className="block text-sm text-muted-foreground">{routeName(r)}</span> : null}{" "}
                {r.premium ? <span className="block text-sm text-muted-foreground"><KeepWhole>{"premium I-140"}</KeepWhole></span> : null}{" "}
                {r.applicant === "dependent" ? <span className="block text-sm text-muted-foreground">a dependent&apos;s case</span> : null}{" "}
                {r.interview === "waived" ? <span className="block text-sm text-muted-foreground">interview waived</span> : null}{" "}
                {r.covered ? <span className="block text-sm text-muted-foreground"><KeepWhole>{"one interview for the I-130 and the I-485"}</KeepWhole></span> : null}{" "}
                {r.contacts ? <span className="block text-sm text-muted-foreground">{`${contactsText(r.contacts)} `}</span> : null}{" "}
                {/* Optional: a backend older than Nov 18 2026 sends no H-4. */}
                {r.h4 ? <span className="block text-sm text-muted-foreground">{keepWhole(`${h4Text(r.h4)} `)}</span> : null}{" "}
                {/* Optional: a backend older than Nov 11 2026 sends no office. */}
                {r.office && officeByCode(r.office) ? (
                  <span className="block text-sm text-muted-foreground"><KeepWhole>{`I-485 at ${officeByCode(r.office)!.name}`}</KeepWhole></span>
                ) : null}{" "}
                {/* Optional: a backend older than Nov 17 2026 sends no center. */}
                {r.center && officeByCode(r.center) ? (
                  <span className="block text-sm text-muted-foreground">{`Taken in at the ${officeByCode(r.center)!.name}`}</span>
                ) : null}{" "}
                {/* Optional: only once enough listed timelines name it. */}
                {r.consulate ? (
                  <span className="block text-sm text-muted-foreground"><KeepWhole>{`At the consulate in ${postNameFromSlug(r.consulate)}`}</KeepWhole></span>
                ) : null}{" "}
                <FoldedFigures
                  wrap
                  className="font-normal"
                  items={[
                    { key: "country", label: "Country", value: country },
                    { key: "start", label: "Started with", value: keepWhole(startText(r)) },
                  ]}
                />
              </th>
              <td className={cn(cell, "max-sm:hidden")}>{country}{" "}</td>
              <td className={cn(cell, "max-sm:hidden")}>{keepWhole(startText(r))}{" "}</td>
              <td className={cell}>
                {shown.length > 0 ? (
                  <StepTrack
                    span={span}
                    marks={shown.map((s) => ({
                      ...s,
                      look: markLook(s.id),
                      tip: `${stopName(s.id, r.route)}\n${s.day === 0 ? "The first step" : `Day ${s.day.toLocaleString("en-US")} from the first step`}`,
                    }))}
                  />
                ) : null}{" "}
                <span className="block text-sm">
                  {later.length
                    ? keepWhole(later.map((s) => `${stopName(s.id, r.route)} ${s.day === 0 ? "the same day" : `day ${s.day.toLocaleString("en-US")}`}`).join(", "))
                    : "No later step yet"}{" "}
                </span>{" "}
                {/* Optional: a backend older than Nov 18 2026 sends only the first RFE. */}
                {rfes.map((e, j) => (
                  <span key={`${e.form}-${j}`} className="mt-1 block text-sm text-muted-foreground">
                    {keepWhole(`${rfeText(e)} `)}
                  </span>
                ))}{" "}
                {r.updates ? <span className="mt-1 block text-sm text-muted-foreground">{keepWhole(`${updatesText(r.updates, "PERM filing")} `)}</span> : null}
              </td>
            </tr>
          );
        })}
      />
    </ChartTips>
  );
}

/**
 * How notices of intent to deny ended, from every source, under the requests for evidence and never among them. Counts, no
 * share: the people who kept their case are likelier to say so.
 */
export function NoidLine({ r }: { r: ReportedSummary["noids"] }) {
  if (!r) return null;
  const n = (x: number) => x.toLocaleString("en-US");
  return (
    <div className="mt-6 max-w-3xl border-l-4 border-data-info-ink bg-tint px-4 py-3">
      <p className="text-base font-semibold">A notice of intent to deny (NOID) is counted apart</p>{" "}
      <p className="mt-1 text-base leading-relaxed">
        <KeepWhole>
          {`It means USCIS plans to deny the case unless your answer changes that. People have reported ${n(r.reported)} on an I-140 or an I-485.` +
            (r.decided === null || r.approved === null
              ? " Too few have a decision since to say how they end."
              : ` Of the ${n(r.decided)} with a decision since, ${r.approved === r.decided ? "every one" : n(r.approved)} ${r.approved === 1 || r.approved === r.decided ? "was" : "were"} approved.`)}
        </KeepWhole>
      </p>
    </div>
  );
}

/** "RFE on the I-140 day 120, answered day 160, approved after it", or "Notice of intent to deny on the ..." where the person said so. A row has no days while RFE_DAYS_OPEN is off, and a backend older than Dec 26 2026 sends none. */
export function rfeText(e: { notice?: string | null; form: string; outcome: string | null; issuedDay?: number | null; answeredDay?: number | null }): string {
  const day = (n: number | null | undefined) => (n === null || n === undefined ? "" : ` day ${n.toLocaleString("en-US")}`);
  const answered = day(e.answeredDay);
  const end = e.outcome === "approved" ? ", approved after it" : e.outcome === "denied" ? ", denied" : "";
  return `${e.notice === "noid" ? "Notice of intent to deny" : "RFE"} on the ${e.form === "i140" ? "I-140" : "I-485"}${day(e.issuedDay)}${answered ? `, answered${answered}` : ""}${end}`;
}

/**
 * "Account updates: 2 (IAF, receipt letter emailed; FTA0, database checks received), the newest on day 124 from the
 * I-485 filing": a row's updates, each code with its meaning, or nothing.
 */
export function updatesText(u: UpdatesSummary | null | undefined, from = "the I-485 filing"): string {
  if (!u || u.count === 0) return "";
  const codes = u.codes.length > 0 ? ` (${u.codes.map((c) => codeWithMeaning(c, ", ")).join("; ")})` : "";
  const when = u.lastDay !== null ? `, the newest on day ${u.lastDay.toLocaleString("en-US")} from ${from}` : "";
  return `Account updates: ${u.count}${codes}${when}`;
}

/**
 * What people saw in their USCIS accounts: how many timelines report each code. The query prints a code only once
 * METRIC_MIN_N timelines report it. Blue, the colour for information: a count is never a pick or an action.
 */
export function AccountCodes({
  codes,
  where,
  className,
}: {
  codes: readonly { code: string; timelines: number; listed: boolean }[];
  /** "shared timelines", "timelines from the Hartford office": whose reports these are. */
  where: string;
  className?: string;
}) {
  if (codes.length === 0) return null;
  const most = Math.max(...codes.map((c) => c.timelines), 1);
  return (
    <figure className={cn("m-0 max-w-3xl", className)}>
      <figcaption>
        <span className="block text-base font-semibold">What people saw in their USCIS accounts</span>{" "}
        <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
          How many {where} report each code, and what it means. A code shows here once {METRIC_MIN_N} timelines report
          it, and a code is never a decision.{" "}
          <Link href="/uscis-account-reader#codes" className="link">
            Look up any code
          </Link>
        </span>
      </figcaption>{" "}
      <ChartTips label="Account codes people reported" className="mt-3">
        <ul className="grid grid-cols-1 gap-3">
          {codes.map((c) => {
            const meaning = accountCode(c.code)?.short ?? NOT_LISTED;
            return (
              <Fragment key={c.code}>
                {" "}
                <li
                  data-tip={`${c.code}, ${meaning}\n${c.timelines.toLocaleString("en-US")} timelines report it${c.listed ? "" : "\nTyped in by the people who reported it"}`}
                  className="grid grid-cols-[5rem_1fr_auto] items-center gap-x-3 gap-y-0.5 text-sm"
                >
                  <span className="font-mono font-bold">{c.code}</span>{" "}
                  <span className="h-4 border border-input bg-background" aria-hidden="true">
                    <span className="block h-full border-r-2 border-data-info-ink bg-chart-blue" style={{ width: `${(c.timelines / most) * 100}%` }} />
                  </span>{" "}
                  <span className="tabular-nums">{c.timelines.toLocaleString("en-US")}</span>{" "}
                  <span className="col-span-2 col-start-2 text-muted-foreground">{keepWhole(meaning)}</span>
                </li>
              </Fragment>
            );
          })}
        </ul>
      </ChartTips>
    </figure>
  );
}

/**
 * After a third FTA0: both halves, the cards and the still waiting. Counts always; a median only from METRIC_MIN_N.
 * What these people saw, never a forecast for anyone else's case.
 */
/** A row's contacts in words: "2 contacts: an Emma chat, a congressional inquiry". */
/** A row's H-4 papers in words, durations only: "H-4 extension in 181 days, H-4 work permit in 162 days, filed with the I-539". */
export function h4Text(h: { extensionDays: number | null; workPermitDays: number | null; together: boolean }): string {
  return [
    h.extensionDays !== null ? `H-4 extension in ${days(h.extensionDays)}` : null,
    h.workPermitDays !== null ? `H-4 work permit in ${days(h.workPermitDays)}${h.together ? ", filed with the I-539" : ""}` : null,
  ]
    .filter(Boolean)
    .join(", ");
}

export function contactsText(c: { count: number; kinds: readonly string[] }): string {
  const names = c.kinds.map((k) => CONTACT_KINDS.find((x) => x.id === k)?.short ?? k);
  return `${c.count} ${c.count === 1 ? "contact" : "contacts"}: ${names.join(", ")}`;
}

type Outcome = { kind: string; label: string; reported: number; withCard: number; medianToCard: number | null; waiting: number };

/**
 * After each kind of contact, how many got a green card and how soon. Only kinds someone reported show. A median
 * needs METRIC_MIN_N cards. It reports what these people saw, never what a contact will do.
 */
export function ContactOutcomes({ outcomes }: { outcomes: readonly Outcome[] }) {
  const shown = outcomes.filter((o) => o.reported > 0);
  if (shown.length === 0) return null;
  const n = (x: number, one: string, many: string) => `${x.toLocaleString("en-US")} ${x === 1 ? one : many}`;
  return (
    <div className="max-w-3xl border-l-4 border-data-info-ink bg-tint px-4 py-3">
      <p className="text-base font-semibold">After a contact</p>{" "}
      <ul className="mt-1 space-y-1 text-base leading-relaxed">
        {shown.map((o) => (
          <li key={o.kind}>
            <KeepWhole>{`After ${/^[aeiou]/i.test(o.label) ? "an" : "a"} ${o.label}: ${n(o.reported, "timeline", "timelines")}, ${o.withCard === 0 ? "too few green cards to count yet" : `${o.withCard.toLocaleString("en-US")} with a green card${o.medianToCard !== null ? `, a median of ${days(o.medianToCard)} later` : ""}`}${o.waiting ? `, ${o.waiting.toLocaleString("en-US")} still waiting` : ""}.`}</KeepWhole>{" "}
          </li>
        ))}
      </ul>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        Self-reported. A median shows from {METRIC_MIN_N} green cards. It says what these people saw, not what a contact
        will do for a case.
      </p>
    </div>
  );
}

/** Of the I-485s that say how biometrics went, how many had none taken, once METRIC_MIN_N say. */
export function BiometricsLine({ r }: { r: { answered: number; reused: number; waived: number } }) {
  if (r.answered < METRIC_MIN_N) return null;
  const n = (x: number) => x.toLocaleString("en-US");
  return (
    <p className="mt-3 max-w-3xl text-base leading-relaxed">
      <KeepWhole>{`Of the ${n(r.answered)} I-485 timelines that say how biometrics went, USCIS reused earlier biometrics for ${n(r.reused)} and waived them for ${n(r.waived)}.`}</KeepWhole>
    </p>
  );
}

/** Of the held interviews that say who they were for, how many saw a whole family at once, once METRIC_MIN_N say. */
export function FamilyInterviewLine({ r }: { r: { answered: number; family: number } | undefined }) {
  if (!r || r.answered < METRIC_MIN_N) return null;
  const n = (x: number) => x.toLocaleString("en-US");
  return (
    <p className="mt-3 max-w-3xl text-base leading-relaxed">
      {`Of the ${n(r.answered)} interviews whose timelines say who they were for, ${n(r.family)} saw a whole family at one appointment.`}
    </p>
  );
}

/** How many timelines say one interview covered the I-130 and the I-485, once METRIC_MIN_N do. */
export function CoveredInterviewLine({ n }: { n: number | undefined }) {
  if (!n || n < METRIC_MIN_N) return null;
  return (
    <p className="mt-3 max-w-3xl text-base leading-relaxed">
      {keepWhole(`On ${n.toLocaleString("en-US")} family-based timelines, one interview covered both the I-130 and the I-485.`)}
    </p>
  );
}

/** Of the green cards that say how the interview went, how many came without one, once METRIC_MIN_N say. */
export function InterviewLine({ r }: { r: { answered: number; waived: number } | null }) {
  if (!r || r.answered < METRIC_MIN_N) return null;
  return (
    <p className="max-w-3xl text-base leading-relaxed">
      {`Of the ${r.answered.toLocaleString("en-US")} green cards whose timelines say how the interview went, ${r.waived.toLocaleString("en-US")} came without one.`}
    </p>
  );
}

export function ThirdFta0Line({ r }: { r: { reported: number; withCard: number; medianToCard: number | null; waiting: number } }) {
  if (r.reported === 0) return null;
  const n = (x: number, one: string, many: string) => `${x.toLocaleString("en-US")} ${x === 1 ? one : many}`;
  const card =
    r.withCard === 0
      ? "too few have a green card after it to count yet."
      : `${n(r.withCard, "has", "have")} a green card${r.medianToCard !== null ? `, a median of ${days(r.medianToCard)} after it` : ""}.`;
  const wait = r.waiting === 0 ? "" : ` ${n(r.waiting, "is", "are")} still waiting.`;
  return (
    <div className="max-w-3xl border-l-4 border-data-info-ink bg-tint px-4 py-3">
      <p className="text-base font-semibold">After a third FTA0</p>{" "}
      <p className="mt-1 text-base leading-relaxed">
        <KeepWhole>{`Of the ${n(r.reported, "timeline", "timelines")} reporting a third FTA0 on the I-485, ${card}${wait}`}</KeepWhole>
      </p>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        Self-reported, and counted only from timelines updated in the last 60 days for the still waiting. A median shows
        from {METRIC_MIN_N} timelines. It says what these people saw, not what will happen to a case.
      </p>
    </div>
  );
}

export function RfeBars({ rfe }: { rfe: RfeSummary }) {
  if (rfe.total === 0) {
    return <p className="text-base text-muted-foreground">Too few RFEs reported to count yet.</p>;
  }
  const most = Math.max(...rfe.byReason.map((r) => r.count), 1);
  return (
    <div className={cn("grid grid-cols-1 gap-6 [&>*]:min-w-0", rfe.byReason.length > 0 ? "lg:grid-cols-[2fr_1fr]" : "max-w-md")}>
      {rfe.byReason.length > 0 ? (
      <ChartTips label="RFEs reported, by reason">
      <ul className="grid grid-cols-1 gap-2">
        {rfe.byReason.map((r) => (
          <Fragment key={r.id}>
            {" "}
            <li
              data-tip={`${r.label}\n${r.count.toLocaleString("en-US")} of ${rfe.total.toLocaleString("en-US")} RFEs reported`}
              className="grid grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-3 text-sm"
            >
              <span className="font-bold">{keepWhole(r.label)}</span>{" "}
              <span className="h-4 border-input bg-background border" aria-hidden="true">
                <span className="block h-full bg-primary" style={{ width: `${(r.count / most) * 100}%` }} />
              </span>{" "}
              <span className="tabular-nums">{r.count}</span>
            </li>
          </Fragment>
        ))}
      </ul>
      </ChartTips>
      ) : null}{" "}
      <dl className="grid grid-cols-1 gap-2 self-start bg-soft-wait p-4 text-sm border-2 border-border">
        {rfe.byForm.map((f) => (
          <Fragment key={f.id}>
            {" "}
            <div className="flex justify-between gap-4">
              <dt>RFEs on the {keepWhole(f.label)}</dt>{" "}
              <dd className="font-bold tabular-nums">{f.count}</dd>
            </div>
          </Fragment>
        ))}{" "}
        {rfe.byOutcome.map((o) => (
          <Fragment key={o.id}>
            {" "}
            <div className="flex justify-between gap-4 border-t border-border/40 pt-2">
              <dt>{keepWhole(o.label)}</dt>{" "}
              <dd className="font-bold tabular-nums">{o.count}</dd>
            </div>
          </Fragment>
        ))}
      </dl>
    </div>
  );
}

/**
 * Where the people who shared a timeline are now: a bar per step, then a
 * table of category and country lines. A cell under the minimum reads "under
 * 5" rather than a count, and a line too small to show is counted in words.
 */
/** The shape both counts share: the shared timelines' (Convex) and every reported case's (the summary). */
type WaitingCounts = Pick<WaitingView, "unlisted"> & {
  byStage: readonly { id: string; label: string; count: number }[];
  lines: readonly { category: string; country: string; counts: readonly (number | null)[]; total: number }[];
  /** The people no line shows, by step; the summary's, not the board's. */
  unlistedCounts?: readonly (number | null)[];
};

/** A hidden count (null, 1 to 4 people) reads "under 5"; only a step the counts don't carry is zero. */
const cellText = (c: number | null | undefined) => (c === null ? "under 5 " : `${(c ?? 0).toLocaleString("en-US")} `);

export function WhoIsWaiting({
  waiting,
  total,
  noun = ["timeline", "timelines"],
}: {
  waiting: WaitingCounts;
  total: number;
  /** What one count is: a shared timeline, or a person who reported a case. */
  noun?: readonly [string, string];
}) {
  const [one, many] = noun;
  // A step nobody is at here drops out of the bars and the table (an office's people are past the steps before the
  // I-485, so those columns could only read 0); the counts keep their own step by index.
  const kept = waiting.byStage.flatMap((s, i) => (s.count > 0 ? [{ ...s, i }] : []));
  const stages = kept.length ? kept : waiting.byStage.map((s, i) => ({ ...s, i }));
  const most = Math.max(...stages.map((s) => s.count), 1);
  // The closed table's own answer on a computer: its fullest line.
  const top = waiting.lines
    .map((l) => ({ name: `${l.category}, ${l.country}`, n: l.counts.reduce<number>((a, c) => a + (c ?? 0), 0) }))
    .sort((a, b) => b.n - a.n)[0];
  return (
    <div className="grid grid-cols-1 gap-6 [&>*]:min-w-0">
      <ChartTips label={`${many[0]!.toUpperCase()}${many.slice(1)} by the step they've reached`}>
        <ul className="grid grid-cols-1 gap-2">
          {stages.map((s) => (
            <Fragment key={s.id}>
              {" "}
              <li
                data-tip={`${s.label}\n${s.count.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${many}`}
                className="grid grid-cols-[minmax(0,15rem)_1fr_auto] items-center gap-3 text-sm"
              >
                <span className="font-bold">{keepWhole(s.label)}</span>{" "}
                <span className="h-4 border-input bg-background border" aria-hidden="true">
                  <span className="block h-full bg-primary" style={{ width: `${(s.count / most) * 100}%` }} />
                </span>{" "}
                <span className="tabular-nums">{s.count.toLocaleString("en-US")}</span>
              </li>
            </Fragment>
          ))}
        </ul>
      </ChartTips>{" "}
      {waiting.lines.length ? (
        <PhonePart
          title="By category and country"
          line={top ? `The most: ${top.name}, ${top.n.toLocaleString("en-US")} ${top.n === 1 ? one : many}.` : undefined}
          shutOn="wide"
        >
        <ScrollBox cue label={`${many[0]!.toUpperCase()}${many.slice(1)} by category, country and step`} className="border-t-2 border-[var(--object-border)]">
          <table className="pin-first w-full min-w-[720px] border-collapse text-sm">
            <caption className="sr-only">{`${many[0]!.toUpperCase()}${many.slice(1)} by category, country and step`}</caption>
            <thead>
              <tr className="border-b-2 border-border bg-sage text-left">
                <th scope="col" className="p-2 font-bold">
                  Category and country{" "}
                </th>
                {stages.map((s) => (
                  <th key={s.id} scope="col" className="p-2 text-right font-bold">
                    <KeepWhole>{`${s.label} `}</KeepWhole>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* Everyone first, so each step's column carries its real count even where people gave no category
                  or country (most at PERM and before, when neither is known yet). */}
              {waiting.unlistedCounts ? (
                <tr className="border-b-2 border-border font-bold">
                  <th scope="row" className="p-2 text-left font-bold">
                    {`Everyone heard from `}
                  </th>
                  {stages.map((s) => (
                    <td key={s.id} className="p-2 text-right tabular-nums">
                      {`${s.count.toLocaleString("en-US")} `}
                    </td>
                  ))}
                </tr>
              ) : null}
              {waiting.lines.map((l) => (
                <tr key={`${l.category}|${l.country}`} className="border-b border-border/50">
                  <th scope="row" className="p-2 text-left font-bold">
                    {`${l.category}, ${l.country} `}
                  </th>
                  {stages.map((s) => (
                    <td key={s.id} className="p-2 text-right tabular-nums">
                      {cellText(l.counts[s.i])}
                    </td>
                  ))}
                </tr>
              ))}
              {waiting.unlistedCounts ? (
                <tr className="border-t-2 border-border">
                  <th scope="row" className="p-2 text-left font-bold">
                    {`No category or country given, or a line under 5 `}
                  </th>
                  {stages.map((s) => (
                    <td key={s.id} className="p-2 text-right tabular-nums">
                      {cellText(waiting.unlistedCounts?.[s.i])}
                    </td>
                  ))}
                </tr>
              ) : null}
            </tbody>
          </table>
        </ScrollBox>
        </PhonePart>
      ) : null}{" "}
      {waiting.unlisted && (!waiting.unlistedCounts || !waiting.lines.length) ? (
        <p className="text-sm text-muted-foreground">
          {`${waiting.unlisted.toLocaleString("en-US")} more ${waiting.unlisted === 1 ? `${one} sits` : `${many} sit`} on a category and country with fewer than 5 ${many}, or gave neither, so ${waiting.unlisted === 1 ? "it isn't" : "they aren't"} listed by line.`}
        </p>
      ) : null}
    </div>
  );
}
