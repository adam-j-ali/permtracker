"use client";

import { URGENCY_FILL } from "@/components/cases/DeadlineCountdown";
import { getUrgencyLevel } from "@/lib/status/urgency";
import { useState, type ReactNode } from "react";
import { offeredWageWarning } from "@convex/lib/offeredWage";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowCircleRightIcon, ArrowRightIcon, CaretDownIcon, FlagIcon } from "@phosphor-icons/react";
import type { Id } from "@convex/_generated/dataModel";
import { calculateNextAction, calculateNextDeadline, nextUpSection, withNvcDay } from "./next-up-section.utils";
import { QuickEditFields, isEditableAction, isComplexAction } from "./quick-edit";
import { InlineCaseTimeline } from "./InlineCaseTimeline";
import { CaseEstimateSection, useCaseStepEstimate } from "./CaseEstimateSection";
import { QuickStatsPanel } from "./QuickStatsPanel";
import { CaseRoadView } from "./CaseRoadView";
import { caseRoadView, needsStepFigures, roadEstimateLines, roadStepAsks, roadStepFacts, roadStepLines } from "@/lib/caseRoadView";
import { estimatePending } from "@/lib/caseStepEstimates";
import { withAccountNotices } from "@/lib/uscis/accountNotices";
import { useAccountNotices } from "@/components/cases/useAccountNotices";
import { useStepFigures } from "@/hooks/useStepFigures";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { useCaseInquiries } from "@/hooks/useCaseInquiries";
import { useNvcOwnDay } from "@/hooks/useNvcOwnDay";
import { ROAD_VIEW_STEP, waitsToAsk } from "@/lib/caseInquiry";
import { StepInquiryLines } from "./StepInquiryLines";
import { shortDate } from "@convex/lib/months";
import { RecruitmentResultsCard } from "./RecruitmentResultsCard";
import { HouseholdCard } from "./HouseholdCard";
import { ReminderRecipientCard } from "./ReminderRecipientCard";
import { ClientAccountsBesideFirm } from "@/components/cases/shared/AccountBesideFirm";
import { DatesYourClientSuggested } from "@/components/cases/shared/SuggestedDates";
import { ClientLinkCard, ShareYourCaseCard } from "./ClientLinkCard";
import { isOwnCaseMarked } from "@convex/lib/clientCaseLinks";
import { i140Filed } from "@convex/lib/perm/filed";
import { JobDescriptionCard, type JobDescEditProps } from "./JobDescriptionCard";
import { PERSONAL_ONLY_BASES } from "@convex/lib/perm/greenCard";
import { caseRoadOf, isRecruitmentComplete, petitionFormOf, type CaseBasis } from "@/lib/perm";
import { I130Card } from "./GreenCardTab";
import { I140PetitionCard } from "./I140Tab";
import { cn } from "@/lib/utils";
import { buildEditUrl, buildEditSectionUrl } from "@/lib/cases/editDeepLinks";
import type { CaseDetailData } from "./case-detail-types";
import { fmtISODate, fmtCurrency } from "./case-detail-utils";
import { PublicNumber } from "./PublicNumber";
import { PwdReviewNote } from "./PwdReviewNote";
import { CardEditLink } from "./CardEditLink";
import { Fact } from "./Fact";
import { WAGE_LEVEL_CHOICES } from "@/lib/caseChoices";
import { dolCasePageHref } from "@/lib/cases/publicLinks";
import { keepWhole } from "@/components/ui/keep-whole";
import { easternDay } from "@/lib/time";
import { pushWithProgress } from "@/lib/navigationProgress";
import { CARD_TITLE } from "@/lib/pageTitle";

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
  // The estimate under the step the case is on, from the same read as the DOL decision card below.
  const dayOf = (iso: string) => shortDate(iso) ?? iso;
  // And under a pending I-140 or I-485, its best window (the same figures as the green card tab's card).
  const stepFigures = useStepFigures(needsStepFigures(caseData as unknown as Record<string, unknown>), caseData.i485FieldOffice ?? null, caseData.caseBasis ?? null);
  // The notices the person's own USCIS account lists for this case, on the road beside its own dates.
  const accountNotices = useAccountNotices();
  // A pending I-485 is dated only while its priority date is current, so the bulletin is read for it.
  const withVisa = useVisaCurrent(estimatePending("i485", caseData) ? [caseData] : null);
  const lines: Partial<Record<string, string>> = {
    ...roadEstimateLines(useCaseStepEstimate(caseData), dayOf),
    ...roadStepAsks(withVisa(caseData)),
    ...roadStepLines(stepFigures.figures, withVisa(caseData), dayOf),
  };
  // Beside a line, USCIS's quarterly figure for the same step (roadStepFacts).
  for (const [id, fact] of Object.entries(roadStepFacts(stepFigures.figures, caseData))) lines[id] = [lines[id], fact].filter(Boolean).join(" ");
  // Whether each pending USCIS step can be asked about yet, under the step it belongs to, after that step's estimate.
  // The client's office and the dates from their receipt are marked for the privacy mask.
  const inquiries = useCaseInquiries(caseData as unknown as Record<string, unknown>);
  // When the National Visa Center should reach the case's own day, in the next step.
  const nvc = useNvcOwnDay(caseData, easternDay());
  const roadExtra: Partial<Record<string, ReactNode>> = { ...lines };
  // One question about the inquiry email, under the first step whose day to ask is still ahead.
  const waiting = caseData.isSample === true ? undefined : inquiries.find(waitsToAsk);
  for (const id of new Set(inquiries.map((q) => ROAD_VIEW_STEP[q.step]))) {
    roadExtra[id] = (
      <>
        {lines[id] ? <span className="block">{lines[id]}</span> : null}{" "}
        <StepInquiryLines
          inquiries={inquiries.filter((q) => ROAD_VIEW_STEP[q.step] === id)}
          whose="this"
          markPrivate
          asks={waiting !== undefined && ROAD_VIEW_STEP[waiting.step] === id}
          className={lines[id] ? "mt-2" : undefined}
        />
      </>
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
              <h3>{keepWhole(nextAction.action.replace("I-140", petitionFormOf(caseData)))}</h3>{" "}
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
              {nextDeadline ? (
                <div className="next-up-stat">
                  <div className={cn("big inline-flex min-w-14 justify-center px-2 py-1", urgencyClass)}>
                    {Math.abs(nextDeadline.daysUntil)}
                  </div>
                  <div className="label">
                    {late
                      ? `${Math.abs(nextDeadline.daysUntil) === 1 ? "day" : "days"} late: ${nextDeadline.label}`
                      : `${nextDeadline.daysUntil === 1 ? "day" : "days"} until ${nextDeadline.label}`}
                  </div>
                  <div className="date">{fmtISODate(nextDeadline.date)}</div>
                </div>
              ) : null}
            </div>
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

      {/* The whole road, wage request (or I-140, or I-130) to the card: across on a wide screen, down on a phone. It
          replaced the side timeline, which stopped at the I-140's approval (Wave 1 item 7). */}
      <section aria-labelledby="road-title" className="object p-4 sm:p-6">
        {/* This page is the case manager's (or the sample case's): the road is the case's, never "your" road. */}
        <h2 id="road-title" className={CARD_TITLE}>
          The road to the green card
        </h2>{" "}
        <CaseRoadView steps={caseRoadView(withAccountNotices({ ...caseData, _id: caseId }, accountNotices, true))} extra={roadExtra} className="mt-5" client notesBelow={!isMobile} />
      </section>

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
                      <div className="fc-label">Expires</div>
                      <div className={`fc-val num ${!caseData.pwdExpirationDate ? "dim" : ""}`}>
                        {caseData.pwdExpirationDate ? (
                          <span className="text-data-warn-ink">
                            {fmtISODate(caseData.pwdExpirationDate)}
                          </span>
                        ) : "-"}
                      </div>
                    </div>
                  </div>
                  <PwdReviewNote caseData={caseData} today={easternDay()} className="px-5 py-3.5" />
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

      {/* Mobile-only: QuickStats below main content */}
      {isMobile && (
        <div className="space-y-6">
          <div>
            <QuickStatsPanel caseData={caseData} />
          </div>
        </div>
      )}

      {/* Case Timeline (Gantt) */}
      <div>
        <div className="gantt-wrap">
          <div className="detail-card-head"><h2>Case timeline</h2></div>
          {/* The timeline scrolls its own months under a sticky stage column. */}
          <InlineCaseTimeline caseData={caseData} />
        </div>
      </div>

      {/* The case's deadline reminders for a second person; the sample case sends none. */}
      {caseData.isSample !== true && (
        <ReminderRecipientCard caseId={caseId} closed={caseData.caseStatus === "closed"} employer={road !== "family" && !PERSONAL_ONLY_BASES.has(road as CaseBasis)} />
      )}

      {/* The case shared with the client's own account, read-only (convex/clientCaseLinks.ts); never the sample case. A
          case marked as the account holder's own or their household's goes out as their own, behind its own switch. */}
      {caseData.isSample !== true &&
        (isOwnCaseMarked(caseData) ? (
          <ShareYourCaseCard caseId={caseId} caseData={caseData as unknown as Record<string, unknown>} />
        ) : (
          <>
            <ClientLinkCard caseId={caseId} />{" "}
            <ClientAccountsBesideFirm caseId={caseId} />
          </>
        ))}

      {/* The family's cases in one view (convex/households.ts); the sample case has none. */}
      {caseData.isSample !== true && <HouseholdCard caseId={caseId} />}

      {/* DOL decision card, at the foot of the Overview (the owner's call, Oct 30 2026). Only a PERM has a DOL step. */}
      {road !== "perm" ? null : <CaseEstimateSection caseData={caseData} />}

    </div>
  );
}
