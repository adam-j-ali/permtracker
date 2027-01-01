"use client";

import { CourtContact } from "@/components/courts/CourtContact";
import { EoirCaseLookup } from "@/components/courts/EoirCaseLookup";
import Link from "next/link";
import { format } from "date-fns";
import { ArrowRightIcon, GavelIcon, PencilSimpleIcon } from "@phosphor-icons/react";

import { buildEditSectionUrl } from "@/lib/cases/editDeepLinks";
import { courtClockWords, savedCaseCourtClock } from "@/lib/courtClock";
import { useCourts, type CourtRef } from "@/lib/courtList";
import { formatInt, formatShareOf } from "@convex/lib/format";
import { COURTS_PATH } from "@/lib/eoirCourts";
import { daysBetween } from "@/lib/time";
import { adjournmentCode } from "@convex/lib/asylumCourt";
import { absentiaReopenBy, judgeOutcomeLabel, standingJudgeOutcome } from "@convex/lib/caseOutcomes";
import { HEARING_DATES_OPEN, HEARING_KIND_LABELS, upcomingHearings, type CourtHearing } from "@convex/lib/courtHearings";

import type { CaseDetailData } from "./case-detail-types";
import { fmtISODate } from "./case-detail-utils";

/** How far off a hearing is, in words. */
function whenWords(today: string, day: string): string {
  const n = daysBetween(today, day);
  if (n === 0) return "Today";
  if (n === 1) return "Tomorrow";
  return `In ${n.toLocaleString("en-US")} days`;
}

/** What a hearing's adjournment code did to the asylum work permit clock (convex/lib/asylumCourt.ts). */
const CLOCK_EFFECT = { runs: "clock runs", stops: "clock stopped", neutral: "clock unchanged" } as const;

/** One hearing's line: the day, its kind and, for one ahead, how far off it is. */
function HearingRow({ hearing, today, ahead }: { hearing: CourtHearing; today: string; ahead: boolean }) {
  const code = adjournmentCode(hearing.adjournment);
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-border px-4 py-3 first:border-t-0">
      <span className="min-w-0">
        <span className="font-semibold">{fmtISODate(hearing.date)}</span>{" "}
        <span className="text-soft">{HEARING_KIND_LABELS[hearing.kind]}</span>{" "}
        {code ? <span className="block text-soft">{`${code.code}: ${code.name} (${CLOCK_EFFECT[code.effect]})`}</span> : null}
      </span>{" "}
      {ahead ? <span className="text-sm font-semibold">{whenWords(today, hearing.date)}</span> : null}
    </li>
  );
}

/**
 * A saved case's immigration court and its hearings (convex/lib/courtHearings.ts): the court, linked to its page's
 * public figures, the hearings ahead soonest first, then the ones past. Shown only to the case's owner, and only once
 * the case has a court or a hearing, while the Privacy Policy names them (HEARING_DATES_OPEN). `onEdit` edits it in
 * place on the person's own page (OwnCourt), which never opens the case form.
 */
export function CourtHearingsCard({ caseData, onEdit }: { caseData: CaseDetailData; onEdit?: () => void }) {
  const court = caseData.immigrationCourt;
  const hearings = caseData.courtHearings ?? [];
  const show = HEARING_DATES_OPEN && (!!court || hearings.length > 0 || !!caseData.noticeToAppearDate || !!caseData.judgeOutcome);
  const { list } = useCourts(show && !!court);
  if (!show) return null;

  const today = format(new Date(), "yyyy-MM-dd");
  const ahead = upcomingHearings(hearings, today);
  const past = hearings.filter((h) => h.date < today).sort((a, b) => b.date.localeCompare(a.date));
  const courtRef = court ? (list.find((c) => c.slug === court) ?? null) : null;
  const courtName = courtRef?.name ?? null;
  // The court clock, only when both sides are known: the Notice to Appear, or a hearing passed (the floor's start) and
  // one still ahead, and the court's median (src/lib/courtClock.ts).
  const clock = savedCaseCourtClock(caseData, today, courtRef?.medianDays);
  const clockWords = clock ? courtClockWords(clock, courtRef?.medianFy ?? null) : null;

  return (
    <section aria-label="Immigration court" className="detail-card">
      <div className="detail-card-head">
        <h2 className="flex items-center gap-1.5">
          <GavelIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Immigration court
        </h2>{" "}
        {onEdit ? (
          <button type="button" onClick={onEdit} className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4">
            <PencilSimpleIcon aria-hidden="true" className="size-4" />
            Edit<span className="sr-only"> the court and hearings</span>
          </button>
        ) : (
          <Link
            href={buildEditSectionUrl(caseData._id, "greenCard")}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
          >
            <PencilSimpleIcon aria-hidden="true" className="size-4" />
            Edit
          </Link>
        )}
      </div>
      <div className="space-y-3 p-4 text-sm">
        <p>
          <span className="font-semibold">Court:</span>{" "}
          {court ? (
            <Link href={`${COURTS_PATH}/${court}`} className="font-semibold underline underline-offset-4">
              {courtName ?? "Your court's page"}
            </Link>
          ) : (
            <span className="text-soft">Not set</span>
          )}
        </p>{" "}
        {caseData.noticeToAppearDate ? (
          <p data-private>
            <span className="font-semibold">Notice to Appear:</span> {fmtISODate(caseData.noticeToAppearDate)}
          </p>
        ) : null}{" "}
        {courtRef ? <CourtContact address={courtRef.address} phone={courtRef.phone} /> : null}{" "}
        {courtRef ? <CourtFigures court={courtRef} /> : null}{" "}
        {courtRef?.code ? (
          <p>
            <Link href={`${COURTS_PATH}/explore?court=${courtRef.code}&group_by=outcome`} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
              How cases at this court ended <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>
          </p>
        ) : null}{" "}
        {clockWords ? (
          <p>
            <span className="font-semibold">{clockWords.headline}</span>{" "}
            <span className="text-soft">{clockWords.detail}</span>
          </p>
        ) : null}{" "}
        <JudgeDecision caseData={caseData} today={today} />
      </div>{" "}
      <div className="detail-subhead" style={{ borderTop: "1px solid var(--border)" }}>
        Hearings ahead
      </div>{" "}
      {ahead.length > 0 ? (
        <ul>
          {ahead.map((h) => (
            <HearingRow key={h.id} hearing={h} today={today} ahead />
          ))}
        </ul>
      ) : standingJudgeOutcome(caseData) ? (
        <p className="px-4 py-3 text-sm text-soft">None set.</p>
      ) : (
        <p className="px-4 py-3 text-sm text-soft">None set. Add the next one when the court sends a notice.</p>
      )}{" "}
      <EoirCaseLookup className="border-t border-border px-4 py-3 text-sm text-soft" />{" "}
      {past.length > 0 ? (
        <>
          <div className="detail-subhead" style={{ borderTop: "1px solid var(--border)" }}>
            Past hearings
          </div>{" "}
          <ul>
            {past.map((h) => (
              <HearingRow key={h.id} hearing={h} today={today} ahead={false} />
            ))}
          </ul>
        </>
      ) : null}{" "}
      <div className="detail-status-bar">
        <span>
          We remind you before each hearing.{" "}
          <Link href="/settings?tab=calendar-sync" className="font-semibold underline underline-offset-4">
            Put hearings on your calendar in Settings
          </Link>
        </span>
      </div>
    </section>
  );
}

/**
 * What the judge decided and when, and for an order entered at a missed hearing the last day to ask the judge to reopen
 * the case, by the statute's own count (convex/lib/caseOutcomes.ts).
 */
function JudgeDecision({ caseData, today }: { caseData: CaseDetailData; today: string }) {
  const outcome = judgeOutcomeLabel(standingJudgeOutcome(caseData));
  if (!outcome || !caseData.asylumJudgeDecisionDate) return null;
  const by = absentiaReopenBy(caseData);
  return (
    <div data-private className="space-y-2">
      <p>
        <span className="font-semibold">{`${outcome}, ${fmtISODate(caseData.asylumJudgeDecisionDate)}.`}</span>
      </p>{" "}
      {by ? (
        <p>
          {by >= today
            ? `If something serious, such as an illness, caused the missed hearing, the motion to reopen has to be filed by ${fmtISODate(by)}, 180 days after the order.`
            : `The 180 days to ask to reopen the case, when something serious caused the missed hearing, ended ${fmtISODate(by)}.`}{" "}
          There&apos;s no time limit when the notice of the hearing never came, or when custody kept someone from the hearing through no fault of their own. Filing the motion holds the removal until the judge decides the motion.{" "}
          <a href="https://www.law.cornell.edu/uscode/text/8/1229a" target="_blank" rel="noopener noreferrer" className="link">
            The law on missed hearings, 8 U.S.C. 1229a(b)(5)
          </a>{" "}
          <a href="https://www.justice.gov/eoir/list-pro-bono-legal-service-providers" target="_blank" rel="noopener noreferrer" className="link">
            Free legal help, from the immigration courts
          </a>
        </p>
      ) : null}
    </div>
  );
}

/** Fewer asylum decisions than this and the court's grant share isn't shown: a share of a handful reads as a rate. */
const ASYLUM_SHOWN_FROM = 30;

/** The court's own figures from EOIR's records: cases waiting, the median wait for a decision, and asylum grants. */
function CourtFigures({ court }: { court: CourtRef }) {
  const parts: string[] = [];
  if (typeof court.pending === "number") parts.push(`${formatInt(court.pending)} cases are waiting at this court.`);
  if (typeof court.medianDays === "number") {
    parts.push(`Half the cases decided here waited ${Math.round(court.medianDays / 30.44)} months (${formatInt(court.medianDays)} days) or less.`);
  }
  const a = court.asylum;
  if (a && a.decided >= ASYLUM_SHOWN_FROM) {
    parts.push(`Asylum was granted in ${formatShareOf(a.granted, a.decided)} of its ${formatInt(a.decided)} asylum decisions.`);
  }
  if (parts.length === 0) return null;
  return <p className="text-soft">{`${parts.join(" ")} From EOIR's own records.`}</p>;
}
