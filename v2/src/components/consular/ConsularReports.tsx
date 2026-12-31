import { IntentLink } from "@/components/ui/intent-link";
import { PhonePart } from "@/components/ui/phone-part";
import { CalendarCheckIcon, ChatsCircleIcon, ClockCountdownIcon, FastForwardIcon, HourglassMediumIcon } from "@phosphor-icons/react/ssr";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { FinePrint } from "@/components/data/FinePrint";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { FigurePlate } from "@/components/tools/FigurePlate";
import { NoteBanner } from "@/components/ui/note";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import { MIN_REPORTS, REPORT_WEEKS, SELF_REPORTED } from "@/lib/consularReport";
import type { ExpediteView, ReportCategoryCell, ReportCount, ReportView, ReportWindow } from "@/lib/consularReportView";
import { averageWords } from "@/lib/reportedSummary";
import { formatInt, formatShareOf } from "@/lib/format";
import { cn } from "@/lib/utils";
import { monthYear, shortDate } from "@convex/lib/months";

import { ConsularReportForm } from "./ConsularReportForm";
import { ReportMonthsPick } from "./ReportMonthsPick";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { countWords } from "@convex/lib/format";

/**
 * "What people report": interviews at one consulate, as the people who went report them (sent through
 * convex/consularReports.ts), with the form to add one.
 *
 * SELF-REPORTED, AND SAID SO ONCE, BEFORE THE FIRST FIGURE. State publishes its scheduling month and, months late,
 * its issuances; nothing about last week's interviews. These figures fill that gap from visitors, so the section
 * opens by naming them as theirs, never set as State's; a chart's own tip says it again.
 *
 * THE FLOOR IS THE BUILD'S. The hourly build (scripts/lib_reported_summary.py report_view) stores every figure
 * under three reports already empty or null, and a box that got nothing isn't drawn, so this component can't
 * print a cell by mistake.
 */

const TOO_FEW = "Too few reports yet";

const OUTCOME_TONE: Record<string, BarRow["tone"]> = {
  approved: "green",
  issued: "green",
  "passport-returned": "green",
  waiting: "yellow",
  "221g": "yellow",
  rescheduled: "yellow",
  refused: "blue",
  cancelled: "blue",
};

/** Each outcome as it reads inside a sentence. */
const OUTCOME_SHORT: Record<string, string> = {
  waiting: "with no result yet",
  approved: "approved",
  issued: "issued",
  "passport-returned": "with the passport back",
  "221g": "in 221(g)",
  refused: "refused",
  cancelled: "cancelled",
  rescheduled: "rescheduled",
};

/** "2 EB-2, 1 EB-3": the exact categories people gave, in one line. */
function countLine(counts: readonly ReportCount[]): string {
  return counts.map((c) => `${formatInt(c.count)} ${c.label}`).join(", ");
}

/** "2 issued, 1 in 221(g)": a cell's outcomes in one line. */
function outcomeLine(counts: readonly ReportCount[]): string {
  return counts.map((c) => `${formatInt(c.count)} ${OUTCOME_SHORT[c.id] ?? c.label.toLowerCase()}`).join(", ");
}

function outcomeRows(counts: readonly ReportCount[], total: number): BarRow[] {
  return counts.map((c) => ({
    key: c.id,
    label: c.label,
    value: c.count,
    text: formatInt(c.count),
    tone: OUTCOME_TONE[c.id] ?? "blue",
    tip: `${c.label}\n${countWords(c.count, "report")} of ${formatInt(total)}\n${SELF_REPORTED}`,
  }));
}

function weekColumns(view: ReportView): Column[] {
  const last = view.weeks.length - 1;
  return view.weeks.map((w, i) => ({
    key: w.start,
    value: w.count ?? 0,
    gap: w.count === null,
    now: i === last,
    partial: w.partial,
    label: `Week of ${shortDate(w.start) ?? w.start}`,
    tip:
      w.count === null
        ? `Week of ${shortDate(w.start)}\n${TOO_FEW}`
        : `Week of ${shortDate(w.start)}\n${countWords(w.count, "interview")} reported held${w.partial ? ", the week still filling" : ""}\n${SELF_REPORTED}`,
  }));
}

/**
 * One kind of visa after its appointments: the median days to the approval or the visa, and the count still
 * waiting beside it. The query sends the median only with the waiting count, never alone.
 */
function afterRow(c: ReportCategoryCell): BarRow {
  const a = c.after;
  if (a.finished === null || a.waiting === null) {
    return { key: c.id, label: c.label, value: null, nullText: TOO_FEW, text: TOO_FEW, tone: "green" };
  }
  const counts = [`${formatInt(a.finished)} finished, ${formatInt(a.waiting)} still waiting`, averageWords(a)].filter(Boolean).join(", ");
  return {
    key: c.id,
    label: c.label,
    sub: counts,
    value: a.median,
    nullText: "Too few finished yet",
    text: a.median !== null ? countWords(a.median, "day") : "Too few finished yet",
    tone: "green",
    tip: `${c.label}\n${a.median !== null ? `Typically ${countWords(a.median, "day")} to the approval or the visa` : "Too few finished yet"}\n${counts}\n${SELF_REPORTED}`,
  };
}

/** The 221(g) share, as a figure. */
function shareValue(r: ReportView["results"]): string | null {
  return r.n !== null && r.g221 !== null ? formatShareOf(r.g221, r.n) : null;
}

/** Each expedite answer as it reads inside a sentence. */
const EXPEDITE_SHORT: Record<string, string> = { approved: "approved", refused: "refused", pending: "with no answer yet" };

/** The share of expedite requests approved, over the ones answered; null under the floor. */
function expediteShare(e: ExpediteView | null | undefined): string | null {
  if (!e || e.share === null || e.answered === 0) return null;
  return formatShareOf(e.byAnswer.find((a) => a.id === "approved")?.count || 0, e.answered);
}

/** "in the last year", or "in the last 30 days". */
function lastDays(days: number): string {
  return days === 365 ? "in the last year" : `in the last ${days} days`;
}

export function ConsularReports({
  name,
  post,
  view,
  all,
  extrasOpen = false,
  petitionOpen = false,
  immigrant = true,
  className,
  foldOnWide = false,
}: {
  name: string;
  /** The consulate page's slug: what the form saves under. */
  post: string;
  /** This consulate's figures; null when they couldn't be read. */
  view: ReportView | null;
  /** Every consulate's figures together, for comparison; null when they couldn't be read. */
  all: ReportView | null;
  /** Whether the form offers an open slot seen and an expedite request (CONSULAR_REPORT_EXTRAS_OPEN). */
  extrasOpen?: boolean;
  /** Whether the form asks a K-1 for its I-129F's days (K1_PETITION_DATES_OPEN). */
  petitionOpen?: boolean;
  /** Whether the consulate issues immigrant visas: one that doesn't has no NVC wait and no green card in its form. */
  immigrant?: boolean;
  className?: string;
  /** Shut on a computer under the count of reports; a link to it, or to its form, opens it. */
  foldOnWide?: boolean;
}) {
  const w30 = view?.windows.find((w) => w.days === 30);
  const w90 = view?.windows.find((w) => w.days === 90);
  const share = view ? shareValue(view.results) : null;
  const allShare = all ? shareValue(all.results) : null;
  const weeks = view ? weekColumns(view) : [];
  const anyWeek = view?.weeks.some((w) => w.count !== null) ?? false;
  // A breakdown lists the kinds of visa past the floor, and says in one line that the rest have too few.
  const openKinds = view?.categories.filter((c) => c.open) ?? [];
  const afterKinds = view?.categories.filter((c) => c.after.finished !== null) ?? [];
  const openWindows = [w30, w90].filter((w) => w?.open) as ReportWindow[];
  const floor = view?.floor ?? MIN_REPORTS;
  // What a consulate with too few to show says, in the section and on its closed line.
  const sparse =
    view && w90 && w90.total < floor
      ? w90.total === 0
        ? `Nobody has reported an interview in ${name} in the last 90 days yet.`
        : `Fewer than ${floor} people have reported an interview in ${name} in the last 90 days, too few to show.`
      : null;
  const said = view?.answers;
  const saidMore = !!said && said.grounds.length + said.slips.length + said.emailDocs.length > 0;
  // Nothing here holds anything, so no box is drawn at all.
  const nothing =
    sparse !== null &&
    view !== null &&
    !anyWeek &&
    !openKinds.length &&
    !afterKinds.length &&
    !openWindows.length &&
    share === null &&
    view.wait.median === null &&
    !view.months.length &&
    !view.slots &&
    !view.expedites &&
    !view.results.holdReasons.length &&
    !saidMore;
  // On a computer a folded section's closed line carries the sentence, so it isn't printed again under it.
  const sparseLine = sparse ? <p className={cn("mt-2 max-w-3xl text-base leading-relaxed", foldOnWide && "sm:hidden")}>{sparse}</p> : null;
  const search = (
    <IntentLink href="/case-search?programs=consulate-reports" className="link mt-3 inline-flex min-h-11 items-center font-semibold">
      Search the interviews people posted in public, at every consulate
    </IntentLink>
  );

  const reports = (
    <section id="reports" aria-labelledby="reports-h" className={className}>
      <h2 id="reports-h" className={`flex items-center gap-2 ${SECTION_TITLE}`}>
        <ChatsCircleIcon aria-hidden="true" weight="bold" className="size-6 shrink-0" /> What people report
      </h2>{" "}
      {nothing ? null : (
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
          What people who had an appointment in {name} report, for any visa. {SELF_REPORTED}. A figure shows once{" "}
          {MIN_REPORTS} people have reported.
        </p>
      )}{" "}
      {sparseLine}

      {nothing ? (
        search
      ) : view && w30 && w90 ? (
        <>
          <FigureRow className="mt-6">
            {sparse ? null : <Figure kind="community"
              icon={<ChatsCircleIcon weight="bold" />}
              label="Reports, last 30 days"
              value={formatInt(w30.total)}
              note={`${formatInt(w90.total)} in the last 90 days, every kind of visa.`}
            />}{" "}
            {share !== null ? <Figure kind="community"
              icon={<HourglassMediumIcon weight="bold" />}
              label="Ended in 221(g)"
              value={share}
              note={`${formatInt(view.results.g221!)} of ${countWords(view.results.n!, "interview")} with a result, last ${view.results.days} days${allShare ? `. Every consulate: ${allShare}` : ""}.`}
            /> : null}{" "}
            {immigrant && view.wait.median !== null ? <Figure kind="community"
              icon={<ClockCountdownIcon weight="bold" />}
              label="NVC complete to interview, in reports here"
              value={`${formatInt(view.wait.median)} days`}
              note={`Typical over ${countWords(view.wait.n!, "immigrant visa interview")} in the last six months, from the middle of NVC's month${averageWords(view.wait) ? `: ${averageWords(view.wait)}` : ""}${all && all.wait.median !== null ? `. Every consulate: ${formatInt(all.wait.median)} days` : ""}.`}
            /> : null}
          </FigureRow>

          {view.months.length ? (
            <SearchParamsBoundary>
              <ReportMonthsPick months={view.months} today={view.today} />
            </SearchParamsBoundary>
          ) : null}

          {view.slots || view.expedites ? (
            <FigureRow className="mt-4">
              {view.slots ? (
                <Figure
                  kind="community"
                  icon={<CalendarCheckIcon weight="bold" />}
                  label="Newest open appointment slot reported"
                  value={monthYear(view.slots.newest.slice(0, 7)) ?? ""}
                  note={view.slots.count > 0 ? `${countWords(view.slots.count, "report")} of an open slot ${lastDays(view.slots.days)}.` : ""}
                />
              ) : null}{" "}
              {view.expedites ? (
                <Figure
                  kind="community"
                  icon={<FastForwardIcon weight="bold" />}
                  label="Expedited appointments approved"
                  value={expediteShare(view.expedites) || "Not yet"}
                  note={[
                    `Of ${countWords(view.expedites.asked, "request")} ${lastDays(view.expedites.days)}: ${view.expedites.byAnswer.map((a) => `${formatInt(a.count)} ${EXPEDITE_SHORT[a.id] || a.label.toLowerCase()}`).join(", ")}.`,
                    expediteShare(view.expedites) !== null
                      ? `The share is over the ${formatInt(view.expedites.answered)} answered.${expediteShare(all?.expedites) ? ` Every consulate: ${expediteShare(all?.expedites)}.` : ""}`
                      : `The share shows once ${MIN_REPORTS} requests have an answer.`,
                  ].join(" ")}
                />
              ) : null}
            </FigureRow>
          ) : null}

          {anyWeek ? (
            <FigurePlate
              title="Interviews held, week by week"
              subject={`The last ${REPORT_WEEKS} weeks, every kind of visa`}
              caption={`Each column is a week of interviews people reported held. Cancelled and moved interviews and drop boxes are left out. The newest is lime and hatched while it's still filling. A dashed outline is a week with fewer than ${MIN_REPORTS} reports.`}
              className="mt-10"
            >
              <ColumnChart
                columns={weeks}
                label={`Interviews people reported held in ${name}, week by week`}
                first={shortDate(view.weeks[0]!.start) ?? ""}
                last={shortDate(view.weeks.at(-1)!.start) ?? ""}
                unit="interviews"
                gapKey={TOO_FEW}
              />{" "}
              {/* Never a week's own list: a report made here is counted in its column and never shown alone. */}
              {search}
            </FigurePlate>
          ) : (
            <p className="mt-4">{search}</p>
          )}{" "}

          {openWindows.length || view.moved.n !== null ? (
          <FigurePlate
            title="How reports ended"
            subject="The last 30 and 90 days, every kind of visa"
            caption="Each report counts on the day of its newest step: the visa, the approval, the interview or the letter. A 221(g) that later cleared still counts as a 221(g)."
            className="mt-10"
          >
            <div className="grid grid-cols-1 gap-8 md:grid-cols-2 [&>*]:min-w-0">
              {openWindows.map((w) => (
                <div key={w.days}>
                  {" "}
                  <p className="font-heading text-lg font-bold">Last {w.days} days</p>{" "}
                  <BarRows
                    className="mt-3"
                    rows={outcomeRows(w.byOutcome, w.total)}
                    label={`How reports from ${name} ended in the last ${w.days} days`}
                  />
                </div>
              ))}
            </div>
            {view.moved.n !== null && view.moved.byWho.length ? (
              <p className="mt-6 text-base">
                Of {countWords(view.moved.n, "interview")} cancelled or moved in the last {view.moved.days} days,{" "}
                {view.moved.byWho.map((c) => `${formatInt(c.count)} by ${c.id === "me" ? "the applicant" : "the consulate"}`).join(" and ")}
                {view.moved.byWho.reduce((t, c) => t + c.count, 0) < view.moved.n ? "; the rest didn't say" : ""}.
              </p>
            ) : null}
          </FigurePlate>
          ) : null}

          {view.results.holdReasons.length ? (
            <FigurePlate
              title="Why the 221(g)"
              subject={`Interviews that ended in 221(g), last ${view.results.days} days`}
              caption={`What the officer said, as the people who got a 221(g) report it. It shows once ${MIN_REPORTS} people report a 221(g); a report that didn't say isn't counted.`}
              className="mt-10"
            >
              <BarRows
                inline
                rows={view.results.holdReasons.map((c) => ({
                  key: c.id,
                  label: c.label,
                  value: c.count,
                  text: countWords(c.count, "report"),
                  tone: c.id === "public-charge" ? "blue" : "yellow",
                  tip: `${c.label}\n${countWords(c.count, "report")} of ${formatInt(view.results.g221!)} 221(g)\n${SELF_REPORTED}`,
                }))}
                label={`Why interviews in ${name} ended in 221(g), last ${view.results.days} days`}
              />
            </FigurePlate>
          ) : null}

          {said && saidMore ? (
            <FigurePlate
              title="What the refusal or the 221(g) slip said"
              subject={`Interviews with a result, last ${said.days} days`}
              caption={`As the people who got one report it. An answer shows once ${MIN_REPORTS} people give it.`}
              className="mt-10"
            >
              <div className="grid grid-cols-1 gap-8 md:grid-cols-2 [&>*]:min-w-0">
                {said.grounds.length ? (
                  <div>
                    <p className="font-heading text-lg font-bold">Why a visa was refused</p>{" "}
                    <BarRows
                      className="mt-3"
                      rows={said.grounds.map((c) => ({ key: c.id, label: c.label, value: c.count, text: countWords(c.count, "report"), sub: c.kinds.map((k) => `${k.label} ${formatInt(k.count)}`).join(", ") || undefined, tone: "red" as const, tip: `${c.label}\n${countWords(c.count, "report")}\n${SELF_REPORTED}` }))}
                      label={`Why visas were refused in ${name}, last ${said.days} days`}
                    />
                  </div>
                ) : null}{" "}
                {said.slips.length ? (
                  <div>
                    <p className="font-heading text-lg font-bold">The colour of the 221(g) slip</p>{" "}
                    <BarRows
                      className="mt-3"
                      rows={said.slips.map((c) => ({ key: c.id, label: c.label, value: c.count, text: countWords(c.count, "report"), sub: `${formatInt(c.cleared)} cleared so far`, tone: "yellow" as const, tip: `${c.label}\n${countWords(c.count, "report")}, ${formatInt(c.cleared)} cleared so far\n${SELF_REPORTED}` }))}
                      label={`221(g) slip colours in ${name}, last ${said.days} days`}
                    />
                  </div>
                ) : null}
              </div>{" "}
              {said.emailDocs.length ? (
                <p className="mt-6 text-base">
                  {`Asked to email documents after a 221(g): ${said.emailDocs.map((c) => `${c.label.toLowerCase()} ${formatInt(c.count)}`).join(", ")}.`}
                </p>
              ) : null}
            </FigurePlate>
          ) : null}

          {openKinds.length ? (
            <FigurePlate
              title="By kind of visa"
              subject="The last 90 days"
              caption={`Employment and the work visas first. A kind of visa shows once ${MIN_REPORTS} people have reported one, so no row is one person's outcome.`}
              className="mt-10"
            >
              <BarRows
                inline
                rows={openKinds.map((c) => ({
                  key: c.id,
                  label: c.label,
                  value: c.count,
                  text: countWords(c.count ?? 0, "report"),
                  sub: [
                    outcomeLine(c.byOutcome),
                    c.byLine.length ? `By category: ${countLine(c.byLine)}` : null,
                    c.waitMedian !== null ? `NVC to interview: ${formatInt(c.waitMedian)} days` : null,
                  ]
                    .filter(Boolean)
                    .join(". "),
                  tone: "primary",
                }))}
                label={`Reports from ${name} by kind of visa, last 90 days`}
              />
              {openKinds.length < view.categories.length ? (
                <p className="mt-4 text-base text-muted-foreground">{`${TOO_FEW} for every other kind of visa.`}</p>
              ) : null}
            </FigurePlate>
          ) : null}

          {afterKinds.length ? (
            <FigurePlate
              title="From the interview to the visa"
              subject="Appointments in the last six months"
              caption={`Days from the interview or the drop box to the approval or the visa, the typical time of the reports that finished, always beside the count still waiting: a typical time over the finished alone looks quicker than the wait is. A row shows once ${MIN_REPORTS} people have reported an appointment, and its median once ${MIN_REPORTS} have finished.`}
              className="mt-10"
            >
              <BarRows
                inline
                rows={afterKinds.map((c) => afterRow(c))}
                label={`Days from the interview to the visa in ${name}, by kind of visa`}
              />
              {afterKinds.length < view.categories.length ? (
                <p className="mt-4 text-base text-muted-foreground">{`${TOO_FEW} for every other kind of visa.`}</p>
              ) : null}
            </FigurePlate>
          ) : null}
        </>
      ) : (
        <NoteBanner alert className="mt-6 max-w-2xl">
          <p>The reports can&apos;t be read right now. Try again in a few minutes.</p>
        </NoteBanner>
      )}

      <ConsularReportForm startOpen={nothing} post={post} name={name} extrasOpen={extrasOpen} petitionOpen={petitionOpen} immigrant={immigrant} className="mt-10" />

      <FinePrint summary="What these reports can't tell you" className="mt-8">
        <div className="max-w-3xl space-y-3 text-base leading-relaxed">
          <p>
            <b>They don&apos;t speak for everyone.</b> People with a 221(g) or a refusal are likelier to say so than
            people whose visa came the next week. A share here is what the people who reported saw. It isn&apos;t the
            post&apos;s rate.
          </p>{" "}
          <p>
            <b>Nobody can check them.</b> There&apos;s no case number, by design, so a report can&apos;t be tied to a
            case. State&apos;s own figures for this consulate are above this section.
          </p>
        </div>
      </FinePrint>
    </section>
  );
  if (!foldOnWide) return reports;
  return (
    <PhonePart
      shutOn="wide"
      title="What people report"
      line={sparse ?? (w30 && w90 ? `${formatInt(w30.total)} reports in the last 30 days, ${formatInt(w90.total)} in the last 90.` : "Appointments people had here, and the box to add yours.")}
    >
      <div className="sm:[&>section]:mt-4 sm:[&>section]:border-t-0 sm:[&>section]:pt-0 sm:[&>section>h2]:sr-only">{reports}</div>
    </PhonePart>
  );
}
