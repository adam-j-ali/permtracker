"use client";

import { URGENCY_FILL } from "@/components/cases/DeadlineCountdown";
import { getUrgencyLevel } from "@/lib/status/urgency";
import { useState, type ReactNode } from "react";
import { offeredWageWarning } from "@convex/lib/offeredWage";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowCircleRightIcon, ArrowRightIcon, CaretDownIcon, ChartBarHorizontalIcon, FlagIcon } from "@phosphor-icons/react";
import type { Id } from "@convex/_generated/dataModel";
import { calculateNextAction, calculateNextDeadline, nextUpSection, withNvcDay } from "./next-up-section.utils";
import { QuickEditFields, isEditableAction, isComplexAction } from "./quick-edit";
import { InlineCaseTimeline } from "./InlineCaseTimeline";
import { CaseEstimateSection, DOL_CARD_ID, useCaseStepEstimate } from "./CaseEstimateSection";
import { QuickStatsPanel } from "./QuickStatsPanel";
import { RoadNow } from "./RoadNow";
import { caseRoadView, needsStepFigures, roadEstimateLines, roadEstimateWindow, roadStepAsks, roadStepFacts, roadStepLines } from "@/lib/caseRoadView";
import { estimatePending } from "@/lib/caseStepEstimates";
import { longWait } from "@/lib/greenCard/answer";
import { withAccountNotices } from "@/lib/uscis/accountNotices";
import { useAccountNotices } from "@/components/cases/useAccountNotices";
import { useStepFigures } from "@/hooks/useStepFigures";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { useCaseInquiries } from "@/hooks/useCaseInquiries";
import { useNvcOwnDay } from "@/hooks/useNvcOwnDay";
import { ROAD_VIEW_STEP, waitsToAsk } from "@/lib/caseInquiry";
import { StepInquiryLines } from "./StepInquiryLines";
import { lowerFirst } from "@convex/lib/format";
import { shortDate } from "@convex/lib/months";
import { RecruitmentResultsCard } from "./RecruitmentResultsCard";
import { HouseholdCard } from "./HouseholdCard";
import { ReminderRecipientCard } from "./ReminderRecipientCard";
import { ClientAccountsBesideFirm } from "@/components/cases/shared/AccountBesideFirm";
import { AskYourClient } from "@/components/cases/shared/ClientAsks";
import { DatesYourClientSuggested } from "@/components/cases/shared/SuggestedDates";
import { ClientLinkCard, ShareYourCaseCard } from "./ClientLinkCard";
import { isOwnCaseMarked } from "@convex/lib/caseWhose";
import { i140Filed } from "@convex/lib/perm/filed";
import { JobDescriptionCard, type JobDescEditProps } from "./JobDescriptionCard";
import { PERSONAL_ONLY_BASES } from "@convex/lib/perm/greenCard";
import { caseRoadOf, isRecruitmentComplete, petitionFormOf, type CaseBasis } from "@/lib/perm";
import { I130Card } from "./GreenCardTab";
import { I140PetitionCard } from "./I140Tab";
import { cn } from "@/lib/utils";
import { buildEditUrl, buildEditSectionUrl } from "@/lib/cases/editDeepLinks";
import type { CaseDetailData } from "./case-detail-types";
import { fmtISODate, fmtCurrency, windowUse } from "./case-detail-utils";
import { WindowGauge } from "./WindowGauge";
import { PublicNumber } from "./PublicNumber";
import { PwdReviewNote } from "./PwdReviewNote";
import { pwdExpiry } from "./pwdExpiry";
import { CardEditLink } from "./CardEditLink";
import { Fact } from "./Fact";
import { WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";
import { dolCasePageHref } from "@/lib/cases/publicLinks";
import { myTimeline } from "@/lib/myCase/timeline";
import { plainLegs } from "@/components/timeline/useRoadLegs";
import { keepWhole } from "@/components/ui/keep-whole";
import { PhonePart } from "@/components/ui/phone-part";
import { easternDay } from "@/lib/time";
import { pushWithProgress } from "@/lib/navigationProgress";

export type { JobDescEditProps } from "./JobDescriptionCard";

interface OverviewTabProps {
  caseData: CaseDetailData;
  caseId: Id<"cases">;
  isMobile: boolean;
  onSaveRecruitmentText?: (text: string | null) => Promise<void>;
  jobDescProps?: JobDescEditProps;
  /** Whether an EB-4 case may keep its kind of petition yet (usePetitionKindOpen). */
  kindOpen?: boolean;
}

export function OverviewTab({
  caseData,
  caseId,
  isMobile,
  onSaveRecruitmentText,
  jobDescProps,
  kindOpen = false,
}: OverviewTabProps) {
  const router = useRouter();
  const [isNextUpExpanded, setIsNextUpExpanded] = useState(false);
  // A PERM, the petition alone (a category that needs no labor certification), or a relative's I-130.
  const road = caseRoadOf(caseData);
  // A PERM's road past its petition with nothing saved of its wage request: the petition leads, and the wage request is
  // one link instead of a box of dashes.
  const wageUnsaved =
    road === "perm" &&
    i140Filed(caseData) &&
    ![caseData.pwdCaseNumber, caseData.pwdFilingDate, caseData.pwdDeterminationDate, caseData.pwdExpirationDate, caseData.pwdWageLevel, caseData.pwdRfiReceivedDate].some(Boolean) &&
    caseData.pwdWageAmount === undefined &&
    caseData.offeredWageAmount === undefined;
  // When the step the case is on should end, from the same read as the DOL decision card at the foot.
  const today = easternDay();
  const expiry = pwdExpiry(caseData as Parameters<typeof pwdExpiry>[0]);
  const estimate = useCaseStepEstimate(caseData);
  const dayOf = (iso: string) => shortDate(iso) ?? iso;
  // And for a pending I-140 or I-485, its best window (the same figures as the green card tab's card).
  const { figures } = useStepFigures(needsStepFigures(caseData as unknown as Record<string, unknown>), caseData.i485FieldOffice ?? null, caseData.caseBasis ?? null, caseData);
  // The notices the person's own USCIS account lists for this case, on the road beside its own dates.
  const accountNotices = useAccountNotices();
  const withNotices = withAccountNotices({ ...caseData, _id: caseId }, accountNotices, true);
  const steps = caseRoadView(withNotices);
  // A pending I-485 is dated only while its priority date is current, so the bulletin is read for it.
  const withVisa = useVisaCurrent(estimatePending("i485", caseData) ? [caseData] : null)(caseData);
  const when = roadEstimateWindow(estimate, figures, withVisa);
  const lines: Partial<Record<string, string>> = {
    ...roadEstimateLines(estimate, dayOf),
    ...roadStepAsks(withVisa),
    ...roadStepLines(figures, withVisa, dayOf),
  };
  // Beside a line, USCIS's quarterly figure for the same step (roadStepFacts).
  for (const [id, fact] of Object.entries(roadStepFacts(figures, caseData))) lines[id] = [lines[id], fact].filter(Boolean).join(" ");
  // Whether each pending USCIS step can be asked about yet, under the step it belongs to, after that step's estimate.
  // The client's office and the dates from their receipt are marked for the privacy mask.
  const inquiries = useCaseInquiries(caseData as unknown as Record<string, unknown>);
  // When the National Visa Center should reach the case's own day, in the next step.
  const nvc = useNvcOwnDay(caseData, today);
  const under: Partial<Record<string, ReactNode>> = {};
  // One question about the inquiry email, under the first step whose day to ask is still ahead.
  const waiting = caseData.isSample === true ? undefined : inquiries.find(waitsToAsk);
  for (const id of new Set(inquiries.map((q) => ROAD_VIEW_STEP[q.step]))) {
    under[id] = (
      <StepInquiryLines
        inquiries={inquiries.filter((q) => ROAD_VIEW_STEP[q.step] === id)}
        whose="this"
        markPrivate
        asks={waiting !== undefined && ROAD_VIEW_STEP[waiting.step] === id}
      />
    );
  }
  // At the visa bulletin with a fact missing: what to add, and where.
  const visaAsk = steps.find((s) => s.id === "visa" && s.state === "now")?.note;
  if (visaAsk) {
    lines.visa = visaAsk;
    under.visa = (
      <Link href={buildEditSectionUrl(caseId, "greenCard")} className="link inline-flex min-h-11 items-center text-base font-semibold">
        Add what&apos;s missing
      </Link>
    );
  }

  return (
    <div className="space-y-8">
      {/* A date the client suggested waits for an answer, so it comes first; nothing is drawn while none does. */}
      {caseData.isSample === true || isOwnCaseMarked(caseData) ? null : <DatesYourClientSuggested caseId={caseId} />}

      {/* Next Up — expandable with quick-edit */}
      {caseData.caseStatus !== "closed" && (() => {
        const nextAction = withNvcDay(calculateNextAction(caseData), nvc.own);
        const nextDeadline = calculateNextDeadline(caseData);
        if (!nextAction) return null;
        const canExpand = isEditableAction(nextAction.action);
        const navigateUrl = isComplexAction(nextAction.action)
          ? buildEditSectionUrl(caseId, nextUpSection(nextAction.action, caseData))
          : null;
        const use = nextDeadline?.window ? windowUse(nextDeadline.window.opens, nextDeadline.date, nextDeadline.daysUntil) : null;
        const late = nextDeadline ? nextDeadline.daysUntil < 0 : false;
        // The same urgency colours as the case folders and the dashboard.
        const urgencyClass = nextDeadline ? URGENCY_FILL[getUrgencyLevel(nextDeadline.daysUntil)] : "";
        const isInteractive = !!navigateUrl || canExpand;
        const mainContent = (
          <>
            <span className="next-up-icon" aria-hidden="true">
              <ArrowCircleRightIcon className="size-6" />
            </span>{" "}
            <span className="min-w-0 flex-1 max-[359px]:basis-32">
              <span className="next-up-label block">Next up</span>{" "}
              <h2>{keepWhole(nextAction.action.replace("I-140", petitionFormOf(caseData)))}</h2>{" "}
              <p>{keepWhole(nextAction.description)}</p>
            </span>{" "}
            {canExpand ? (
              <CaretDownIcon
                className={"fold-caret size-5 shrink-0 text-muted-foreground"}
                aria-hidden="true"
              />
            ) : navigateUrl ? (
              <ArrowRightIcon className="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            ) : null}
          </>
        );
        return (
          <section aria-label="Next up">
            <div className="next-up">
              {isInteractive ? (
                <button
                  type="button"
                  className="next-up-main w-full cursor-pointer max-[359px]:flex-wrap text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  onClick={navigateUrl ? () => pushWithProgress(router, navigateUrl) : () => setIsNextUpExpanded((v) => !v)}
                  aria-expanded={canExpand ? isNextUpExpanded : undefined}
                >
                  {mainContent}
                </button>
              ) : (
                <div className="next-up-main max-[359px]:flex-wrap">{mainContent}</div>
              )}
              {nextDeadline?.window && use ? (
                <WindowGauge use={use} to={nextDeadline.window.to} className="px-5 pb-4 sm:py-4 sm:pl-0" />
              ) : nextDeadline ? (
                <div className="next-up-stat">
                  <div className={cn("big inline-flex min-w-14 justify-center px-2 py-1", urgencyClass)}>
                    {Math.abs(nextDeadline.daysUntil)}
                  </div>
                  <div className="label">
                    {late
                      ? `${Math.abs(nextDeadline.daysUntil) === 1 ? "day" : "days"} late: ${lowerFirst(nextDeadline.label)}`
                      : `${nextDeadline.daysUntil === 1 ? "day" : "days"} until ${lowerFirst(nextDeadline.label)}`}
                  </div>
                  <div className="date">{fmtISODate(nextDeadline.date)}</div>
                </div>
              ) : null}
            </div>
            {nextDeadline?.note ? <p className="border border-t-0 border-border bg-card px-5 py-3 text-base">{keepWhole(nextDeadline.note)}</p> : null}
            {isNextUpExpanded && canExpand ? (
              <div className="border border-t-0 border-border bg-card p-4">
                <QuickEditFields
                  actionName={nextAction.action}
                  caseId={caseId}
                  caseData={caseData}
                  onComplete={() => setIsNextUpExpanded(false)}
                  onNavigateToForm={() => {}}
                />
              </div>
            ) : null}
          </section>
        );
      })()}

      {/* Where the case is, said once: the road in pictures, when this step should end, and every step's dates in a fold. */}
      <RoadNow
        title="The road to the green card"
        steps={steps}
        legs={plainLegs(myTimeline(withNotices as unknown as Record<string, unknown>, today), today)}
        window={when}
        lines={lines}
        long={longWait(estimate, today)}
        under={under}
        today={today}
        workedOut={road === "perm" && estimate.step !== null ? `#${DOL_CARD_ID}` : undefined}
      />

      {/* On a phone the figures follow the road; on a computer they sit beside the wage request. */}
      {isMobile ? <QuickStatsPanel caseData={caseData} /> : null}

      <div className="grid [&>*]:min-w-0 grid-cols-1 gap-6">
        {/* Main column */}
        <div className="space-y-6">
          {/* PWD (a family case's I-130, a no-PERM case's I-140) + Quick Stats side by side (mockup: 1.8fr 1fr) */}
          <div className="grid [&>*]:min-w-0 grid-cols-1 gap-6 md:grid-cols-[1.8fr_1fr]">
            <div>
              {road === "family" ? (
                <I130Card caseData={caseData} />
              ) : road === "petition" ? (
                <I140PetitionCard caseData={caseData} kindOpen={kindOpen} />
              ) : wageUnsaved ? (
                <>
                  <I140PetitionCard caseData={caseData} kindOpen={kindOpen} />{" "}
                  <Link href={buildEditUrl(caseData._id, "pwdFilingDate")} className="link mt-2 inline-flex min-h-11 items-center text-base">
                    Add the wage request
                  </Link>
                </>
              ) : (
              <CardEditLink href={buildEditUrl(caseData._id, "pwdFilingDate")} label="Edit the wage request">
                <div className="detail-card">
                  <div className="detail-card-head ch-pwd">
                    <h2 className="flex items-center gap-1.5">
                      <FlagIcon className="h-3.5 w-3.5" />
                      Prevailing wage
                    </h2>
                    {caseData.pwdDeterminationDate && (
                      <span className="head-badge">Complete</span>
                    )}
                  </div>
                  <div className="field-grid">
                    <Fact caseData={caseData} field="pwdCaseNumber" label="PWD Case #" kind="number">
                      <div className={`fc-val mono ${!caseData.pwdCaseNumber ? "dim" : ""}`} title={caseData.pwdCaseNumber || undefined} data-private>
                        <PublicNumber isPrivate value={caseData.pwdCaseNumber} href={dolCasePageHref(caseData.pwdCaseNumber)} />
                      </div>
                    </Fact>
                    <Fact caseData={caseData} field="pwdFilingDate" label="Filed">
                      <div className={`fc-val num ${!caseData.pwdFilingDate ? "dim" : ""}`}>
                        {fmtISODate(caseData.pwdFilingDate)}
                      </div>
                    </Fact>
                    <Fact caseData={caseData} field="pwdDeterminationDate" label="Determined">
                      <div className={`fc-val num ${!caseData.pwdDeterminationDate ? "dim" : ""}`}>
                        {fmtISODate(caseData.pwdDeterminationDate)}
                      </div>
                    </Fact>
                    {caseData.pwdRfiReceivedDate || caseData.pwdRfiDueDate ? (
                      <div className="field-cell">
                        <div className="fc-label">{caseData.pwdRfiSubmittedDate ? "RFI answered" : "RFI answer due"}</div>{" "}
                        <div className="fc-val num">{fmtISODate(caseData.pwdRfiSubmittedDate || caseData.pwdRfiDueDate)}</div>
                      </div>
                    ) : null}
                    <Fact caseData={caseData} field="pwdWageLevel" label="Wage level" kind={WAGE_LEVEL_CHOICES}>
                      <div className={`fc-val ${!caseData.pwdWageLevel ? "dim" : ""}`}>
                        {caseData.pwdWageLevel || "-"}
                      </div>
                    </Fact>
                    <Fact caseData={caseData} field="pwdWageAmount" label="PWD amount" kind="money">
                      <div className={`fc-val ${caseData.pwdWageAmount === undefined ? "dim" : ""}`}>
                        {caseData.pwdWageAmount !== undefined
                          ? `${fmtCurrency(caseData.pwdWageAmount)} / yr`
                          : "-"}
                      </div>
                    </Fact>
                    {caseData.offeredWageAmount !== undefined ? (
                      <Fact caseData={caseData} field="offeredWageAmount" label="Offered wage" kind="money">
                        <div className="min-w-0">
                        <div className="fc-val">{`${fmtCurrency(caseData.offeredWageAmount)} / yr`}</div>{" "}
                        {offeredWageWarning(caseData) ? (
                          <p className="mt-1 text-sm font-semibold text-data-bad-ink">{offeredWageWarning(caseData)}</p>
                        ) : null}
                        </div>
                      </Fact>
                    ) : null}
                    <div className="field-cell">
                      <div className="fc-label">{expiry && expiry.days < 0 ? "Expired" : "Expires"}</div>
                      <div className={`fc-val num ${!caseData.pwdExpirationDate ? "dim" : ""}`}>
                        {caseData.pwdExpirationDate ? (
                          <span className={expiry?.ink === "late" ? "text-destructive-text" : expiry?.ink === "soon" ? "text-data-warn-ink" : undefined}>
                            {fmtISODate(caseData.pwdExpirationDate)}
                          </span>
                        ) : "-"}
                      </div>
                    </div>
                  </div>
                  <PwdReviewNote caseData={caseData} today={today} className="px-5 py-3.5" />
                </div>
              </CardEditLink>
              )}
            </div>

            {!isMobile && (
              <div>
                <QuickStatsPanel caseData={caseData} />
              </div>
            )}
          </div>

          {/* A PERM posting's job description: only a PERM case has one. */}
          {road !== "perm" ? null : <JobDescriptionCard caseData={caseData} jobDescProps={jobDescProps} />}

          {/* Recruitment Results — only after all recruitment is complete, and only on a PERM's road */}
          {onSaveRecruitmentText && road === "perm" && isRecruitmentComplete(caseData) && (
            <div>
              <RecruitmentResultsCard
                caseData={caseData}
                onSaveCustomText={onSaveRecruitmentText}
              />
            </div>
          )}
        </div>
      </div>

      {/* Case Timeline (Gantt) */}
      <div>
        <div className="gantt-wrap">
          <div className="detail-card-head">
            <h2>
              <ChartBarHorizontalIcon aria-hidden="true" />
              Case timeline
            </h2>
          </div>
          {/* The timeline scrolls its own months under a sticky stage column. */}
          <InlineCaseTimeline caseData={caseData} />
        </div>
      </div>

      {/* Who else is on the case, one handle on a phone: the deadline reminders for a second person, the client's own
          read-only view (convex/clientCaseLinks.ts) and the family's cases in one view (convex/households.ts). The sample
          case has none, and a colleague's page doesn't either: they stay with the account holder (convex/team.ts). A case marked as the account holder's own or their household's goes out as their own, behind its
          own switch. */}
      {caseData.isSample !== true && !caseData.colleague ? (
        <PhonePart title="People on this case" line="Reminders for someone else, who can see the case, and the family's cases">
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
            <ReminderRecipientCard caseId={caseId} closed={caseData.caseStatus === "closed"} employer={road !== "family" && !PERSONAL_ONLY_BASES.has(road as CaseBasis)} />{" "}
            {isOwnCaseMarked(caseData) ? (
              <ShareYourCaseCard caseId={caseId} caseData={caseData as unknown as Record<string, unknown>} />
            ) : (
              <ClientLinkCard caseId={caseId} />
            )}{" "}
            <div className="space-y-6 empty:hidden lg:col-span-2">
              {isOwnCaseMarked(caseData) ? null : <ClientAccountsBesideFirm caseId={caseId} />}{" "}
              <HouseholdCard caseId={caseId} />
            </div>
          </div>
        </PhonePart>
      ) : null}

      {/* What the firm asks its client for: a colleague may ask too, and nothing is drawn until a client accepted. */}
      {caseData.isSample === true || isOwnCaseMarked(caseData) ? null : <AskYourClient caseId={caseId} />}

      {/* DOL decision card, at the foot of the Overview (the owner's call, Oct 30 2026). Only a PERM has a DOL step. */}
      {road !== "perm" ? null : <CaseEstimateSection caseData={caseData} />}

    </div>
  );
}
