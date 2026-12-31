"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarCheckIcon, WarningCircleIcon } from "@phosphor-icons/react";

import { WaitBar } from "@/components/board/BoardParts";
import { MonthFollowForm } from "@/components/uscis/MonthFollowForm";
import { estimateScheduling, type SchedulingEstimate, type SchedulingReading } from "@/lib/consular/interviewEstimate";
import { IV_CATEGORIES, IV_CATEGORY_LABEL, type IvCategory } from "@/lib/consular/scheduling";
import type { MonthFollowChoice } from "@/lib/monthFollow";
import { longDate, monthYear } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

const CONTROL =
  `w-full ${FIELD_BOX}`;

/** "8 months", "1 month". */
const months = (n: number) => `${n} month${n === 1 ? "" : "s"}`;

/**
 * When NVC should schedule the interview for a case at this consulate, from the month the case became documentarily
 * complete (src/lib/consular/interviewEstimate.ts): State's monthly update says which month's cases NVC is scheduling
 * here, and how fast that month has moved here over the last 6 and 12 months gives the early and the late month.
 */
export function InterviewEstimate({
  post,
  readings,
  pausedSince = null,
  follows = [],
  className,
}: {
  post: string;
  /** The months a case here can be followed for by email, one choice per kind of case, named by the kind's label. */
  follows?: readonly MonthFollowChoice[];
  /** State's updates for this post, by kind of case, oldest first. */
  readings: Record<IvCategory, SchedulingReading[]>;
  /** When State's worldwide interview pause began, while it lasts (src/lib/consular/facts.ts), or null. */
  pausedSince?: string | null;
  className?: string;
}) {
  const id = useId();
  const [kind, setKind] = useState<IvCategory>("employment");
  const [caseMonth, setCaseMonth] = useState("");
  const estimate = caseMonth ? estimateScheduling(readings[kind], caseMonth) : null;
  const kindWords = IV_CATEGORY_LABEL[kind].toLowerCase();
  // The email follows the kind and month asked above, so the reader is asked for them once.
  const follow = follows.find((f) => f.name === IV_CATEGORY_LABEL[kind]);

  return (
    <section id="interview" aria-labelledby={`${id}-h`} className={className}>
      <h2 id={`${id}-h`} className={SECTION_TITLE}>
        When will my interview be scheduled?
      </h2>{" "}
      <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
        From the month NVC accepted your documents, and how fast {post} has worked through the months before it.
      </p>{" "}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0 max-w-2xl">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Kind of case</span>{" "}
          <select value={kind} onChange={(e) => setKind(e.target.value as IvCategory)} className={CONTROL}>
            {IV_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {IV_CATEGORY_LABEL[c]}
              </option>
            ))}
          </select>
        </label>{" "}
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Month your case was documentarily complete</span>{" "}
          <input
            type="month"
            value={caseMonth}
            onChange={(e) => setCaseMonth(e.target.value)}
            placeholder="YYYY-MM"
            className={CONTROL + " min-w-0"}
          />
        </label>
      </div>{" "}
      <div aria-live="polite" className="mt-5 max-w-3xl">
        {estimate ? (
          <InterviewEstimateAnswer estimate={estimate} post={post} kindWords={kindWords} caseMonth={caseMonth} pausedSince={pausedSince} />
        ) : null}
      </div>{" "}
      {follow?.months.includes(caseMonth) ? (
        <MonthFollowForm
          key={`${kind}:${caseMonth}`}
          forms={[follow]}
          pageMonth={caseMonth}
          source="consular-post-page"
          className="mt-5 max-w-3xl border-2 border-border bg-card p-5"
          words={{
            intro: `We'll email you once, when State's table shows NVC has reached your month for ${post}.`,
            pick: "Kind of case",
            month: "Month your case was documentarily complete",
            missing: "Pick the month your case was documentarily complete.",
            button: "Email me when NVC gets there",
            picked: `Your case, complete in ${monthYear(caseMonth)}`,
          }}
        />
      ) : follows.length > 0 && !caseMonth ? (
        <p className="mt-3 max-w-3xl text-base text-soft">Pick your month to get one email when NVC reaches it.</p>
      ) : null}
    </section>
  );
}

/**
 * The estimate in words and a picture: the consulate page's, and a saved case's own on its green card tab
 * (ConsularInterviewEstimateCard), where the reports link goes to the consulate's page.
 */
export function InterviewEstimateAnswer({
  estimate: e,
  post,
  kindWords,
  caseMonth,
  pausedSince,
  reportsHref = "#reported-steps-h",
}: {
  estimate: SchedulingEstimate;
  post: string;
  kindWords: string;
  caseMonth: string;
  pausedSince: string | null;
  reportsHref?: string;
}) {
  const update = "asOf" in e && e.asOf ? `State's update of ${longDate(e.asOf)}` : null;
  const scheduling = "scheduling" in e && e.scheduling ? monthYear(e.scheduling) : null;
  let headline: string;
  let detail: ReactNode;
  let picture: ReactNode = null;

  switch (e.kind) {
    case "now":
      headline = "Being scheduled now";
      detail = (
        <>
          NVC is scheduling {kindWords} cases complete in {scheduling} or before at {post} ({update}). Yours is among
          them.
        </>
      );
      break;
    case "current":
      headline = "As soon as it's complete";
      detail = (
        <>
          {post} is scheduling {kindWords} cases complete in its update&apos;s own month ({update}), so there&apos;s no
          backlog on paper.
        </>
      );
      break;
    case "estimate": {
      const early = monthYear(e.reach.early)!;
      const late = e.reach.late ? monthYear(e.reach.late) : null;
      headline = late === null ? `${early} or later` : late === early ? early : `${early} to ${late}`;
      // The reviewed wording (Dec 15 2026), in months: never "0 months", which the old count of months ahead could say.
      const when = late === null ? `in ${early} or later` : late === early ? `around ${early}` : `between ${early} and ${late}`;
      detail = (
        <>
          Based on current published scheduling times, the US embassy or consulate in {post} is scheduling {kindWords} immigrant
          visa interviews for cases documentarily qualified in {scheduling} ({update}). Your case is predicted to be scheduled{" "}
          {when}. You will receive an interview notice once your case is scheduled for an interview.
        </>
      );
      picture = (
        <WaitBar
          days={e.gapMonths * 30.44}
          scaleDays={Math.max(e.gapMonths, 12) * 30.44}
          from={<>{monthYear(e.scheduling)}, being scheduled</>}
          to={<>{monthYear(caseMonth)}, yours</>}
          words={`${months(e.gapMonths)} of cases before yours`}
          label={`From ${monthYear(e.scheduling)}, being scheduled, to ${monthYear(caseMonth)}, yours`}
        />
      );
      break;
    }
    case "stalled":
      headline = "No estimate: the queue hasn't moved";
      detail = (
        <>
          NVC has scheduled {kindWords} cases complete in {scheduling} at {post} for {months(e.sinceMonths)} ({update}), so
          there&apos;s no pace to measure a wait from.
        </>
      );
      break;
    case "beyond":
      headline = "Over ten years at this pace";
      detail = (
        <>
          NVC is scheduling {kindWords} cases complete in {scheduling} at {post} ({update}), {months(e.gapMonths)} before
          yours, and it has moved slowly enough that the wait would pass ten years.
        </>
      );
      break;
    default:
      headline = scheduling ? "Too few updates to measure" : "No month shown";
      detail = scheduling ? (
        <>
          NVC is scheduling {kindWords} cases complete in {scheduling} at {post} ({update}), but there aren&apos;t enough of
          State&apos;s updates yet to measure how fast it moves.
        </>
      ) : (
        <>State shows no scheduling month for {kindWords} cases at {post}, so there&apos;s nothing to measure from.</>
      );
  }

  return (
    <div className="object p-4 sm:p-6">
      {pausedSince ? (
        <p className="mb-4 flex items-start gap-2 border-l-4 border-data-warn-ink bg-soft-warn px-3 py-2 text-base leading-relaxed">
          <WarningCircleIcon aria-hidden="true" weight="bold" className="mt-1 size-4 shrink-0 text-data-warn-ink" />{" "}
          <span>
            Interviews have been paused at most consulates since {pausedSince}, with no end date named. This is when NVC
            should schedule yours once they resume.
          </span>
        </p>
      ) : null}{" "}
      <p className="flex items-center gap-2 text-sm font-bold text-soft">
        <CalendarCheckIcon aria-hidden="true" weight="bold" className="size-4" />
        NVC should schedule your interview
      </p>{" "}
      <p className="mt-1 font-heading text-3xl font-bold leading-tight sm:text-4xl">{headline}</p>{" "}
      {picture ? <div className="mt-4">{picture}</div> : null}{" "}
      <p className="mt-4 text-base leading-relaxed">{detail}</p>{" "}
      <p className="mt-3 text-sm leading-relaxed text-soft">
        This is when NVC should schedule the interview. The consulate sets its day. A preference case also needs a
        current priority date in the{" "}
        <Link href="/visa-bulletin" className="link">
          visa bulletin
        </Link>
        . How long people waited here, from complete to interview, is{" "}
        <Link href={reportsHref} className="link">
          in their reports below
        </Link>
        .
      </p>
    </div>
  );
}
