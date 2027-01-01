"use client";

import { stillWaitingShort, typicalWords } from "@/lib/stepTimes";
import Link from "next/link";
import { CalendarCheckIcon, HourglassMediumIcon } from "@phosphor-icons/react";

import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import { InterviewEstimateAnswer } from "@/components/consular/InterviewEstimate";
import { NvcOwnMore } from "@/components/consular/NvcOwnMore";
import { keepWhole } from "@/components/ui/keep-whole";
import { useConsularScheduling, type ReportedSpan } from "@/hooks/useConsularScheduling";
import { SavedFactAsk } from "./SavedFactAsk";
import { useNvcOwnDay } from "@/hooks/useNvcOwnDay";
import { formatInt } from "@/lib/format";
import { type NvcOwnDay } from "@/lib/nvcOwnDay";
import { cn } from "@/lib/utils";
import { windowText } from "@/lib/reportedSummary";
import { estimateScheduling, ivKindOf } from "@/lib/consular/interviewEstimate";
import { IV_CATEGORY_LABEL } from "@/lib/consular/scheduling";
import { interviewsClosed } from "@/lib/consular/postStatus";
import { CONSULAR_DETAILS_OPEN } from "@/lib/perm";

import { longDate } from "@convex/lib/months";
import { postNameFromSlug } from "@convex/lib/consularReport";
import { reconsiderBy, refusalGroundLabel, refusalGroundWaivable, standingVisaRefusal } from "@convex/lib/visaRefusal";
import { easternDay } from "@convex/lib/time";

import type { CaseDetailData } from "./case-detail-types";

/**
 * A consular case's own interview estimate: the month NVC is scheduling at the case's consulate (State's IV
 * Scheduling Status Tool, read for the site's consulate pages) against the month the case became documentarily
 * complete (src/lib/consular/interviewEstimate.ts). It needs the consulate, which a case keeps only once the Privacy
 * Policy names it (CONSULAR_DETAILS_OPEN), and the documentarily complete date. Once a 221(g) has begun and no visa has
 * come, it says how long one lasted for the people who reported theirs instead, and once a visa was refused on another
 * ground, the last day new evidence makes the consulate look again (convex/lib/visaRefusal.ts). The post's history is read in the
 * browser from an aggregate route that takes no case data.
 *
 * Before the case is documentarily complete it's the National Visa Center's to move, so the card says when NVC should
 * reach the case's own day (src/lib/nvcOwnDay.ts), with or without a consulate.
 */
export function ConsularInterviewEstimateCard({ caseData }: { caseData: CaseDetailData }) {
  const post = CONSULAR_DETAILS_OPEN ? caseData.consularPost : undefined;
  const complete = caseData.nvcDocumentarilyCompleteDate;
  // A 221(g) with no visa yet: the interview is past, so the card answers the wait after it instead.
  const held = caseData.consularAdminProcessingDate && !caseData.visaIssuedDate ? caseData.consularAdminProcessingDate : null;
  const { scheduling, failed } = useConsularScheduling(post, !!complete || held !== null);

  const today = easternDay();
  const nvc = useNvcOwnDay(caseData, today);

  // Without a consulate or a documentarily complete month there's no estimate to carry the worldwide pause's line, so
  // it stands on its own until the case's interview has been held.
  const pause = !caseData.visaIssuedDate && !held && !(caseData.consularInterviewDate && caseData.consularInterviewDate < today) ? <ConsularPauseNote /> : null;
  const refused = standingVisaRefusal(caseData);
  // A later 221(g) is where the case is now.
  if (refused && !(held && held > refused)) return <VisaRefused on={refused} ground={caseData.visaRefusalGround} post={post} today={today} />;
  if (!post && !nvc.waiting) return pause;
  // A consulate holding no interviews has no wait to give; the note beside this card says where its cases go.
  if (interviewsClosed(post) && !held && !nvc.waiting) return null;
  const kind = ivKindOf(caseData);
  const caseMonth = complete ? complete.slice(0, 7) : "";
  const postHref = `/consular-posts/${post}`;
  const title = nvc.waiting ? "At the National Visa Center" : "Your interview";

  return (
    <section aria-label={title} className="detail-card">
      <div className="detail-card-head ch-consular">
        <h2 className="flex items-center gap-1.5">
          <CalendarCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {title}
        </h2>{" "}
        {post ? (
          <Link href={postHref} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
            {scheduling?.name ?? postNameFromSlug(post)}
          </Link>
        ) : null}
      </div>
      <div className="space-y-3 p-4 text-sm">
        {held ? (
          <>
            <p>{keepWhole(`The 221(g) began on ${longDate(held) ?? held}.${scheduling?.hold ? ` ${scheduling.hold}` : ""}`)}</p>{" "}
            <Link href="/221g-administrative-processing" className="link inline-flex min-h-11 items-center font-semibold">
              {keepWhole("How long a 221(g) lasts, and what to do")}
            </Link>
          </>
        ) : nvc.waiting ? (
          <>
            {nvc.own ? (
              <NvcOwnAnswer own={nvc.own} />
            ) : nvc.failed ? (
              <p className="text-data-warn-ink">The National Visa Center&rsquo;s dates couldn&rsquo;t be read just now. Try again in a minute.</p>
            ) : nvc.readings ? null : (
              <p className="text-soft">Reading the National Visa Center&rsquo;s dates&hellip;</p>
            )}{" "}
            <SavedFactAsk uses={["nvcDay"]} />{" "}
            {pause}
          </>
        ) : !complete ? (
          <>
            {pause}{" "}
            <p className="text-soft">
              {keepWhole("Add the day the case was documentarily complete in the case form to see when NVC should schedule the interview.")}
            </p>
          </>
        ) : failed ? (
          <p className="text-data-warn-ink">The consulate&rsquo;s scheduling couldn&rsquo;t be read just now. Try again in a minute.</p>
        ) : scheduling ? (
          <>
          <InterviewEstimateAnswer
            estimate={estimateScheduling(scheduling.readings[kind], caseMonth)}
            post={scheduling.name}
            kindWords={IV_CATEGORY_LABEL[kind].toLowerCase()}
            caseMonth={caseMonth}
            pausedSince={scheduling.pausedSince}
            reportsHref={`${postHref}#reported-steps-h`}
          />{" "}
          {scheduling.reported?.interview ? (
            <p>{reportedLine(scheduling.name, scheduling.reported.interview)}</p>
          ) : null}
          </>
        ) : (
          <p className="text-soft">Reading the consulate&rsquo;s scheduling&hellip;</p>
        )}
      </div>
    </section>
  );
}

/** When NVC should reach the case's own day, or that it has, with whether that step is getting faster or slower. */
function NvcOwnAnswer({ own }: { own: NvcOwnDay }) {
  const Icon = own.reach.reached ? CalendarCheckIcon : HourglassMediumIcon;
  return (
    <>
      <div className={cn("flex flex-wrap items-center gap-3 border-2 border-foreground p-3 sm:flex-nowrap sm:p-4", own.reach.reached ? "bg-soft-good" : "bg-soft-warn")}>
        <Icon weight="fill" aria-hidden="true" className="size-8 shrink-0 sm:size-9" />{" "}
        <p className="min-w-0 basis-full font-heading text-lg font-bold sm:basis-auto">{keepWhole(own.line)}</p>
      </div>{" "}
      <p className="text-base">{keepWhole(own.more)}</p>{" "}
      <NvcOwnMore own={own} />
    </>
  );
}

/** A refusal on a ground other than 221(g): the ground, the year the law gives to answer it, and where a waiver starts. */
function VisaRefused({ on, ground, post, today }: { on: string; ground: string | undefined; post: string | undefined; today: string }) {
  const by = reconsiderBy(on);
  const named = refusalGroundLabel(ground);
  return (
    <section aria-label="Your visa refusal" data-private className="detail-card">
      <div className="detail-card-head ch-consular">
        <h2 className="flex items-center gap-1.5">
          <CalendarCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Visa refused
        </h2>{" "}
        {post ? (
          <Link href={`/consular-posts/${post}`} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4">
            The consulate&apos;s page
          </Link>
        ) : null}
      </div>
      <div className="space-y-3 p-4 text-sm">
        <p>
          <span className="font-semibold">{keepWhole(`Refused ${longDate(on)}${named ? `: ${named}` : ""}.`)}</span>{" "}
          {by >= today
            ? `If new evidence answers the ground, get the evidence to the consulate by ${longDate(by)}. Within a year of the refusal the consulate has to look at the case again, with no new application fee.`
            : `The year to send new evidence without a new application fee ended ${longDate(by)}.`}{" "}
          <a href="https://www.ecfr.gov/current/title-22/section-42.81" target="_blank" rel="noopener noreferrer" className="link">
            The rule, 22 CFR 42.81(e)
          </a>
        </p>{" "}
        {refusalGroundWaivable(ground) ? (
          <p>
            Some people can ask for a waiver of this ground, with{" "}
            <a href="https://www.uscis.gov/i-601" target="_blank" rel="noopener noreferrer" className="link">
              {keepWhole("USCIS's Form I-601")}
            </a>
            . An immigration attorney can say whether the case fits.
          </p>
        ) : null}{" "}
        <Link href="/visa-refusals" className="link inline-flex min-h-11 items-center font-semibold">
          How often each ground is overcome
        </Link>
      </div>
    </section>
  );
}

/** What people at this consulate reported, in one sentence: documents accepted to the interview. */
function reportedLine(post: string, r: ReportedSpan): string {
  const middle = r.p25 !== null && r.p75 !== null ? `, ${typicalWords(r.p25, r.p75)}` : "";
  const waiting = stillWaitingShort(r.open);
  return `People who reported at ${post}: from documents accepted to the interview took ${formatInt(r.median)} days${middle}, from ${formatInt(r.n)} ${r.n === 1 ? "person" : "people"} in ${windowText(r.windowDays)}.${waiting ? ` ${waiting}.` : ""}`;
}
