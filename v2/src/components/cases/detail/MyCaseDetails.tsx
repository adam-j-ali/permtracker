"use client";

import { BALCA_DECIDED } from "@convex/lib/perm/calculators/denialReview";
import { laterDenialOn } from "@convex/lib/laterDecisions";
import { pushWithProgress } from "@/lib/navigationProgress";
import { useCitizenshipOpen } from "@/hooks/useCitizenshipOpen";
import { denialStanding, type DenialReviewInput, type DolReviewInput } from "@convex/lib/perm/calculators/denialReview";
import type { PwdReviewInput } from "@convex/lib/perm/calculators/pwdReview";
import { openAudit } from "@convex/lib/perm/deadlines/auditAnswer";
import { useI539Open } from "@/hooks/useI539Open";
import { usePersonalDocDatesOpen } from "@/hooks/usePersonalDocDatesOpen";
import { useI485jReceiptsOpen } from "@/hooks/useI485jReceiptsOpen";
import { usePremiumFormsOpen } from "@/hooks/usePremiumFormsOpen";
import { useStemReportsOpen } from "@/hooks/useStemReportsOpen";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import { ShareYourCaseCard } from "./ClientLinkCard";
import { useUnsavedEdit } from "./UnsavedEdits";
import { holdsI539, I539_LABELS, I539_RECEIPT_FIELD, I539_RFE_DAYS, I539_RFE_MAIL_DAYS, i539Decided, i539Filed, type I539Facts, type I539Field } from "@convex/lib/i539";
import { isPermanentResident } from "@convex/lib/perm/deadlines/personalDocDeadlines";
import type { PersonalDocDateField } from "@convex/lib/personalDocDates";
import { caseRoadView, datedByEstimate, isH4StatusOnly, OWN_ROAD_ESTIMATED_STEPS, roadStepLines, type CaseRoadStepId, stepAt } from "@/lib/caseRoadView";
import { MilestoneCard, useMilestone } from "@/components/greenCard/MilestoneCard";
import type { GreenCardFields } from "@convex/lib/perm/greenCard";
import { DacaInitialNote, DacaRenewalNote } from "./DacaNote";
import { H4RenewalNote } from "./H4Note";
import { I485DeniedNote } from "./I485DeniedNote";
import { filingRejected } from "@/lib/uscis/statusGroups";
import { FilingDeniedNote } from "./FilingDeniedNote";
import { PetitionDeniedNote } from "./PetitionDeniedNote";
import { I751WindowNote } from "./I751Note";
import { K1MarryNote } from "./K1Note";
import { N400EligibilityNote } from "./N400Note";
import { O1PeriodNote, O1RfeNote } from "./O1Note";
import { PremiumNote, premiumWords } from "./PremiumNote";
import { OptPeriodNote } from "./OptNote";
import { o1RfeWaiting } from "@convex/lib/o1Road";
import type { CaseWithDates } from "@/lib/timeline";
import { CaseNumberPost } from "@/components/consular/CaseNumberPost";
import { I485_PERMIT_FORMS, PendingFormShares } from "./FormShares";
import { RoadStepEstimate } from "./RoadStepEstimate";
import { PlaceStepsForCase } from "./PlaceStepsForCase";
import { StepAnswerCard, StepAnswerRoom } from "./StepAnswerCard";
import { StepEmail } from "./StepEmail";
import { StepEstimatesCard } from "./StepEstimatesCard";
import { AfterVisaNote } from "./AfterVisaNote";
import { CardMailNote, CardTracking } from "./CardMailNote";
import { StepWordsNote } from "./StepWordsNote";
import { PetitionKindTime } from "./PetitionKindTime";
import { DolStepNow, dolStepStatus } from "./DolStepNow";
import { PermReviewsAsk } from "./PermReviewsAsk";
import { PermStepRows } from "./PermStepRows";
import { PwdReviewNote } from "./PwdReviewNote";
import { ConsularInterviewEstimateCard } from "./ConsularInterviewEstimateCard";
import { VisaStatusCard } from "./VisaStatusCard";
import { AsylumCourtClockNote } from "./AsylumCourtClockNote";
import { OwnCourt } from "./OwnCourt";
import { SavedFactAsk } from "./SavedFactAsk";
import { InvestorConditionsNote } from "./InvestorConditionsNote";
import { TpsDesignationNote } from "./TpsDesignationNote";
import { PausedCountNote } from "./PausedCountNote";
import { TravelBanNote } from "./TravelBanNote";
import { BulletinLineCard } from "./GreenCardTab";
import { casePlaceHref } from "@/lib/placeInLine";
import type { CaseDetailData } from "./case-detail-types";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { AddToMyRoad } from "@/components/dashboard/AddToMyRoad";
import { useEditJump } from "@/hooks/useEditJump";
import { ArrowRightIcon, PencilSimpleIcon, PlusIcon, CaretDownIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { whoseWord } from "@convex/lib/caseLabel";
import { formOfReceiptField, receiptsOfCase, type CaseReceiptField } from "@convex/lib/caseReceipts";
import { watchableReceipt } from "@convex/lib/uscisWatch";
import type { ReceiptCheck, ReceiptChecks } from "@convex/lib/receiptReconcile";
import { longDate } from "@convex/lib/months";
import { ProgressStrip } from "@/components/ui/progress-strip";
import { Button } from "@/components/ui/button";
import { GoalPicker } from "@/components/onboarding/GoalPicker";
import { KeepWhole } from "@/components/ui/keep-whole";
import { toast } from "@/lib/toast";
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import { receiptThing, savedForCase, type SavedByField, type UpdateDoors } from "@/lib/uscis/accountUpdates";
import { AccountUpdateList } from "@/components/uscis/AccountUpdateList";
import { filedWithOf } from "@/lib/i485FiledWith";
import { ReceiptStanding } from "@/components/receipts/ReceiptStanding";
import { useReceiptFigures } from "@/components/receipts/useReceiptFigures";
import type { MyReceiptsPayload } from "@/lib/myReceipts";
import { SavedEstimate } from "@/components/uscis/SavedEstimate";
import { AccountPasteButton } from "@/components/cases/AccountPasteButton";
import { useAccountUpdates } from "@/components/cases/useAccountUpdates";
import { CHROME_STORE_URL } from "@/lib/extensionStore";
import { tileId, type MyCaseField } from "@/lib/myCase/fields";
import type { LookupEmployer } from "@/lib/api/employerLookup";
import { END, myCaseRoad, stepStarted, type MyRoadAsk, type MyRoadStep } from "@/lib/myCase/road";
import { i140PremiumCounts } from "@/lib/perm";
import { guidePageOf, RECRUITMENT_GUIDE } from "@/lib/recruitment/guide";
import { cn } from "@/lib/utils";
import { caseBasisOf, greenCardPathOf, PERSONAL_ONLY_BASES, hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { daysBetween, easternDay } from "@convex/lib/time";
import { useRoadEstimate } from "@/components/cases/useRoadWindow";
import { WINDOW_STEP } from "@/lib/myCase/windowStep";
import { afterVisa } from "@/lib/afterVisa";
import { awaitsInterview, finishesAbroad } from "@/lib/nvcOwnDay";
import { asylumClock } from "@/lib/asylumClock";
import { AsylumReceiptAlert } from "./AsylumReceiptAlert";
import { AsylumStepWaits } from "./AsylumStepWaits";
import { AnnualFeeNote } from "./AnnualFeeNote";
import { savedCourtClock } from "@/lib/asylumCourtClock";
import { useAsylumCourtClockOpen } from "@/hooks/useAsylumCourtClockOpen";
import { useCaseOutcomesOpen } from "@/hooks/useCaseOutcomesOpen";
import { useVisaRefusalOpen } from "@/hooks/useVisaRefusalOpen";
import { usePetitionKindOpen } from "@/hooks/usePetitionKindOpen";
import { useAsyleeRelativeOpen } from "@/hooks/useAsyleeRelativeOpen";
import { useSavedFactUse } from "@/hooks/useSavedFactUse";
import { asyleeRelativeFiled, asyleeRelativeWindow, holdsAsyleeRelative } from "@convex/lib/asyleeRelative";
import { useStepDetailsOpen } from "@/hooks/useStepDetailsOpen";
import { AsyleeRelativeNote } from "./AsyleeRelativeNote";
import { annualFeeBy, asylumStanding } from "@convex/lib/caseOutcomes";
import { permitFilingSentence } from "@convex/lib/roadDays";
import { COURT_CARD_STEPS } from "@convex/lib/courtHearings";
import { followableOffice, officeRow } from "@convex/lib/postedAlerts";
import { officeByCode, officeHref } from "@/lib/uscisOffices";
import { MY_ROAD_STEP, type StepInquiry, waitsToAsk } from "@/lib/caseInquiry";
import { useCaseInquiries } from "@/hooks/useCaseInquiries";
import { StepInquiryLines } from "./StepInquiryLines";
import { WagesBeside } from "./WagesBeside";
import { JobLevelCard } from "./JobLevelCard";
import { RecruitmentGuide } from "./recruitmentGuide/RecruitmentGuide";
import { RecruitmentRows, RecruitmentStepAnswer } from "./recruitmentGuide/RecruitmentRows";
import { useGuideAddress } from "./recruitmentGuide/useGuideAddress";
import { useOfferedWageOpen } from "@/hooks/useOfferedWageOpen";
import { deadlineLine, roadDeadlines } from "@/lib/greenCard/doNow";
import { CaseTimelineShare } from "@/components/cases/detail/CaseTimelineShare";
import { AsylumTimelineShare } from "@/components/cases/detail/AsylumTimelineShare";
import type { CaseForTimeline } from "@/lib/caseTimelinePrefill";
import { PostStatusNote } from "@/components/consular/PostStatusNote";
import { stepRfeOf, waitingStepRfe, type StepRfeForm } from "@/lib/myCase/stepRfe";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { TrendChip } from "@/components/data/FigureRow";
import { StepPosted } from "@/components/timeline/StepBeside";
import { HERE_CHIP, LegLine, pictureOf, stepChip, StepFrame, StepUsualLine } from "@/components/timeline/StepLeg";
import { stepTrend } from "@/components/timeline/stepPace";
import { useRoadLegs, type RoadLeg } from "@/components/timeline/useRoadLegs";
import { dayCount } from "@/lib/myCase/roadGlance";
import { aheadWords, besideWords } from "@/lib/stepPeers";
import { Facts, FieldEditor, FieldInput, RECEIPT_FIELDS, shown, Tile, useSaveField } from "./CaseField";
import { legFields } from "./CaseStep";
import { StepRfe } from "./StepRfe";
import { WorkPermitCounts } from "./WorkPermitCounts";
import { YourTimeline } from "./YourTimeline";
import { FoldCaret } from "@/components/data/Fold";
import { Fold } from "@/components/ui/fold";

/** The day a step's form was filed. */
const filedOn = (s: MyRoadStep): string | null => s.dates.find((d) => /FilingDate$/.test(d.field) && d.value)?.value ?? null;

const SKIP_KEY = (caseId: string) => `pt-myroad-skip-${caseId}`;

/** The questions this person skipped on this case, kept in this browser so they don't come back each visit. */
function useSkips(caseId: string): [ReadonlySet<string>, (field: string) => void] {
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SKIP_KEY(caseId));
      const list: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list)) setSkip(new Set(list.filter((x): x is string => typeof x === "string")));
    } catch {
      /* nothing kept: every question can be asked */
    }
  }, [caseId]);
  const add = (field: string) =>
    setSkip((prev) => {
      const next = new Set(prev).add(field);
      try {
        window.localStorage.setItem(SKIP_KEY(caseId), JSON.stringify([...next]));
      } catch {
        /* kept for this visit only */
      }
      return next;
    });
  return [skip, add];
}

/**
 * A person's own case, as their road, edited where it's read (cases.update, never the case manager's form): when the
 * step they're at should end, then one question for the most useful thing missing, then each step with its numbers and
 * dates, theirs lit, and the facts that place them in line. A number added here starts its alert. Under the road, the case can be shared
 * read-only with someone the person chooses (ShareYourCaseCard).
 */
export function MyCaseDetails({
  caseId,
  caseData,
  answer = null,
  after = null,
  editing = 0,
  employer = null,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  /** The employer's public page, when its name matches exactly (useEmployerPage), for its layoff notices. */
  employer?: LookupEmployer | null;
  /** How often Edit was pressed (useEditJump): every step then shows its dates, ready to change. */
  editing?: number;
  /** When DOL likely decides the step the person is at (the case page's estimate), first on the page. */
  answer?: ReactNode;
  /** What the case page draws under the road: the estimate after DOL, the household. */
  after?: ReactNode;
}): ReactNode {
  const [skip, addSkip] = useSkips(String(caseId));
  // The visa bulletin read for the case's line: the visa step is ticked only once its priority date is current on this
  // month's chart (src/lib/visaAvailability.ts), never before the bulletin is read.
  const withVisa = useVisaCurrent([caseData]);
  const roadData = withVisa(caseData);
  const today = easternDay();
  const whose = whoseWord(caseData.householdRole);
  // The I-485's Supplement J receipt shows on the I-485 step once a case may keep one (convex/lib/i485jReceipts.ts),
  // and the country of citizenship beside the country of birth once a case may keep it (convex/lib/citizenship.ts).
  const citizenship = useCitizenshipOpen();
  // The day premium processing started on an O-1 or an OPT work permit, once a case may keep it (convex/lib/premiumForms.ts),
  // and the days a STEM OPT student's reports went to the school, the same way (convex/lib/stemReports.ts).
  const road = myCaseRoad(roadData, { skip, i485j: useI485jReceiptsOpen(), citizenship, premium: usePremiumFormsOpen(), stemReports: useStemReportsOpen(), outcomes: useCaseOutcomesOpen(), refusal: useVisaRefusalOpen(), kind: usePetitionKindOpen(), relative: useAsyleeRelativeOpen(), details: useStepDetailsOpen(), wage: useOfferedWageOpen() });
  const { legs, paceOnTheWay } = useRoadLegs(roadData, today);
  const roadHeading = useEditJump(editing);
  const [open, setOpen] = useState<string | null>(null);
  const toggle = (field: string) => setOpen((o) => (o === field ? null : field));
  const nowStep = road.steps.find((s) => s.state === "now") ?? null;
  // Whether each pending USCIS step can be asked about yet, from USCIS's posted cutoff: on the step it belongs to.
  const inquiries = useCaseInquiries(caseData);
  // The one step that carries the question about the inquiry email: the first whose day to ask is still ahead.
  const waiting = inquiries.find(waitsToAsk);
  const askStep = waiting ? MY_ROAD_STEP[waiting.step] : null;
  // The updates saved from the person's own USCIS account, each under the receipt on this case that holds it.
  const accountUpdates = useAccountUpdates();
  const saved = savedForCase(caseData, accountUpdates.receipts);
  // Our checks' own view of each receipt on the case, read after the page: its month and its timeline.
  const held = caseData.isSample === true ? [] : receiptsOfCase(caseData as Record<string, string | undefined>);
  const { data: samples } = useReceiptFigures(String(caseId), held.map((r) => r.receipt).join(","));
  // Every deadline still ahead on the road (an RFE's answer, the I-140's filing, a denied PERM's review), the home's
  // own "To do now" rule, first on the page.
  const deadlines = roadDeadlines(caseData, today);
  // When the step they're at is likely decided: the cases list's and the timeline's own estimate. The DOL card draws
  // the PERM's and the wage request's (answer), so the card here draws every other step's.
  const { window: estimate, figures, pending } = useRoadEstimate(roadData);
  const dated = estimate && estimate.step !== "perm" && estimate.step !== "pwd" ? estimate : null;
  const datedStep = dated ? road.steps.find((s) => s.state === "now" && s.key === WINDOW_STEP[dated.step]) : undefined;
  const datedLine = dated && datedStep ? roadStepLines(figures, roadData, (d) => longDate(d) ?? d, today)[dated.step] : undefined;
  const current = road.steps.findIndex((x) => x.state === "now" || x.state === "stopped");
  // Several steps can be under way at once: the one the road is at (stepAt) is where the case is, the others are in progress.
  const at = stepAt(road.steps.map((x) => ({ id: x.key, state: x.state })))?.id ?? null;
  // A date just saved that clears a step is said at once, and only once: the home reads the same record by case id.
  const roadView = caseRoadView(roadData as never);
  const journey = roadView.map((s) => s.name);
  const { milestone, close } = useMilestone(caseData.isSample === true ? null : String(caseId), roadView);
  // Until a kind is picked the road has no steps of its own to show: only the question, and on the person's road the box
  // that starts it from a number (myRoad.add puts it on that road, never necessarily on a second case).
  if (road.ask?.kind === "goal") {
    return (
      <div className="space-y-8">
        <GoalAsk caseId={caseId} family={!!caseData.householdRole} onSkip={() => addSkip("goal")} />{" "}
        {caseData.ownRoad === true ? <AddToMyRoad /> : null}
      </div>
    );
  }
  return (
    <>
      <section aria-labelledby="your-details-title" id="your-details" className="scroll-mt-24 space-y-8">
        <h2 id="your-details-title" className="sr-only">
          {`${whose} case, step by step`}
        </h2>{" "}
        {milestone ? <MilestoneCard m={milestone} onClose={close} headingAs="h3" /> : null}{" "}
        {deadlines.length > 0 ? (
          <div className="object object-todo p-5 sm:p-6">
            <h3 className="font-heading text-lg font-bold">To do now</h3>{" "}
            <ul className="mt-2 space-y-1">
              {deadlines.map((d) => (
                <li key={`${d.what}-${d.due}`} className="text-base font-semibold">
                  <KeepWhole>{deadlineLine(d, today)}</KeepWhole>
                </li>
              ))}
            </ul>
          </div>
        ) : null}{" "}
        {answer}{" "}
        {dated && datedStep && datedLine ? (
          <StepAnswerCard
            caseData={roadData}
            step={{ id: dated.step, name: datedByEstimate(roadData, dated.step) ?? datedStep.title }}
            window={dated}
            line={datedLine}
            started={filedOn(datedStep) ?? road.steps.map(filedOn).find(Boolean) ?? null}
            today={today}
          />
        ) : pending ? (
          <StepAnswerRoom />
        ) : null}{" "}
        {road.ask ? (
          <AskCard key={road.ask.field} caseId={caseId} ask={road.ask as MyRoadAsk & { kind: MyCaseField["kind"] }} filled={road.filled} total={road.total} about={aboutHeading(caseData)} journey={journey} onSkip={addSkip} />
        ) : (
          <CaughtUp caseId={caseId} caseData={roadData} nowStep={road.steps.find((s) => s.key === at && s.state === "now") ?? nowStep} />
        )}{" "}
        <section aria-labelledby="your-road">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h3 id="your-road" ref={roadHeading} tabIndex={-1} className={cn(SECTION_TITLE, "scroll-mt-4 outline-none")}>
              {`${whose} road`}
            </h3>{" "}
            {/* The question above says how many are in while there's one to ask. */}
            {road.ask || road.filled >= road.total ? null : <Progress filled={road.filled} total={road.total} />}
          </div>{" "}
          {editing > 0 ? <p className="mt-1 text-base">Press any date or number to change it. One with a plus is still to add.</p> : null}{" "}
          <ol className="mt-5" aria-label={`${whose} case, step by step`}>
            {road.steps.map((s, i) => (
              <RoadStep
                key={s.key}
                caseId={caseId}
                caseData={roadData}
                employer={employer}
                editing={editing}
                // The line's card shows while the person waits on it, and once it's current until the next step starts.
                lineCard={s.key === "line" && (s.state === "now" || (s.state === "done" && roadData.visaCurrent === true && road.steps[i + 1]?.state === "now"))}
                step={s}
                leg={legs.find((l) => l.step.key === s.key) ?? null}
                paceOnTheWay={paceOnTheWay}
                rfeForm={stepRfeForm(s, road.steps)}
                last={i === road.steps.length - 1}
                open={open}
                asked={road.ask?.field ?? null}
                current={i === current}
                beside={s.state === "now" && s.key !== at}
                onToggle={toggle}
                onClose={() => setOpen(null)}
                checks={(caseData.receiptChecks ?? {}) as ReceiptChecks}
                inquiries={inquiries.filter((q) => MY_ROAD_STEP[q.step] === s.key)}
                asksInquiry={caseData.isSample !== true && askStep === s.key}
                saved={saved}
                samples={samples}
                // The sample's numbers are never the person's: nothing is offered to add to them.
                doors={caseData.isSample === true ? null : accountUpdates.doors}
                answered={!!datedLine && s.key === datedStep?.key}
                today={today}
              />
            ))}
          </ol>
          {road.steps.some((s) => s.key === "recruitment") ? <RecruitmentGuide caseId={caseId} caseData={caseData} /> : null}
        </section>{" "}
        {/* What the road reads from the person: after the road itself, which is what they came for. */}
        <section aria-labelledby="about-you">
          <h3 id="about-you" className={SECTION_TITLE}>
            {aboutHeading(caseData)}
          </h3>{" "}
          <ul className="object mt-5 divide-y-2 divide-border overflow-clip">
            {road.about.map((f) => (
              <li key={f.field}>{open === f.field ? <FieldEditor caseId={caseId} f={f} onDone={() => setOpen(null)} inRow /> : <AboutRow f={f} onOpen={() => toggle(f.field)} />}</li>
            ))}
          </ul>{" "}
          {/* Beside the countries it's read from: a case abroad whose country the travel proclamation lists. Closed
              until the Privacy Policy names that use of the country of birth (TRAVEL_CAUTION_OPEN). */}
          <SwitchedTravelBanNote caseData={caseData} citizenship={citizenship} />{" "}
          <TravelBanNoticeAsk caseData={caseData} />{" "}
          <SwitchedPausedCountNote caseData={caseData} />{" "}
          <YourCourt caseData={caseData} />
        </section>{" "}
        {/* Optional, and only on a PERM's road: the case page's own questions, never setup's. */}
        {caseData.isSample !== true && road.steps.some((s) => s.key === "pwd") ? <JobLevelCard caseData={caseData} /> : null}{" "}
        <div className="empty:hidden">
          <YourTimeline caseData={roadData as CaseWithDates} today={today} />
          <YourDocuments caseId={caseId} caseData={caseData} open={open} onToggle={toggle} onClose={() => setOpen(null)} />
          <YourI539 caseId={caseId} caseData={caseData} today={today} open={open} onToggle={toggle} onClose={() => setOpen(null)} />
        </div>{" "}
      </section>
      <ShareYourCaseCard caseId={caseId} caseData={caseData} />
      {caseData.isSample === true ? null : <CaseTimelineShare caseData={caseData as unknown as CaseForTimeline} own caseId={caseId} />}{" "}
      {caseData.isSample === true ? null : <AsylumTimelineShare caseData={caseData} />}{" "}
      {after}
    </>
  );
}

/**
 * The immigration court on a work or family road, which has no step of its own to carry it (COURT_CARD_STEPS): the way to
 * add one, or its card once it's kept. The case form keeps the same facts in its green card section, for a firm.
 */
function YourCourt({ caseData }: { caseData: Record<string, unknown> }): ReactNode {
  const [editing, setEditing] = useState(false);
  if (PERSONAL_ONLY_BASES.has(caseBasisOf(caseData))) return null;
  return (
    <div className="mt-5 empty:hidden">
      <OwnCourt caseData={caseData} ask={caseData.isSample !== true} editing={editing} onEditing={setEditing} />
    </div>
  );
}

/** How long until a document ends, counted in Eastern days: "72 days left", "Ends today", "Ended 3 days ago". */
export function daysLeftWords(day: string, today: string = easternDay()): string {
  const n = daysBetween(today, day);
  if (n === 0) return "Ends today";
  if (n > 0) return `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"} left`;
  return `Ended ${(-n).toLocaleString("en-US")} ${n === -1 ? "day" : "days"} ago`;
}

/** The days the person's own passport, I-94 and visa stamp end, in the words the page asks them by. Never a number. */
const YOUR_DOCUMENTS: readonly { field: PersonalDocDateField; ends: string }[] = [
  { field: "passportExpirationDate", ends: "passport ends" },
  { field: "i94ExpirationDate", ends: "I-94 ends" },
  { field: "visaStampExpirationDate", ends: "visa stamp ends" },
];

/**
 * "Your documents": the day each of the three ends, optional and folded, each saved by the case's own update and
 * reminded like a work permit card's expiry (convex/lib/perm/deadlines/personalDocDeadlines.ts). Shown only while the
 * switch is on (PERSONAL_DOC_DATES_OPEN); open from the start once one is kept.
 */
function YourDocuments({
  caseId,
  caseData,
  open,
  onToggle,
  onClose,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  open: string | null;
  onToggle: (field: string) => void;
  onClose: () => void;
}): ReactNode {
  const docsOpen = usePersonalDocDatesOpen();
  if (!docsOpen) return null;
  const whose = whoseWord(caseData.householdRole);
  const fields: MyCaseField[] = YOUR_DOCUMENTS.map(({ field, ends }) => {
    const value = caseData[field];
    return { field, label: `${whose} ${ends}`, kind: "date", value: typeof value === "string" && value ? value : null };
  });
  const kept = fields.some((f) => f.value) || fields.some((f) => f.field === open);
  return (
    <details className="group fold-row fold-row-wide" open={kept || undefined} data-fold="your-documents">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground fold-caret" />
        <h3 className="font-heading text-lg font-bold">{`${whose} documents`}</h3>
      </summary>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>{"Optional. Add the day each one ends and we'll remind you before it does. We never ask for a passport or I-94 number."}</KeepWhole>
      </p>{" "}
      <ul className="mt-3 grid grid-cols-1 gap-3 pb-4 sm:grid-cols-3 [&>*]:min-w-0">
        {fields.map((f) => (
          <li key={f.field} className={cn(open === f.field && "sm:col-span-3")}>
            {open === f.field ? <FieldEditor caseId={caseId} f={f} onDone={onClose} /> : <Tile f={f} onOpen={() => onToggle(f.field)} />}
            {open !== f.field && f.value ? <p className="mt-1 text-sm text-muted-foreground">{daysLeftWords(f.value)}</p> : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** The I-539's facts as they come up: what the person files, then what USCIS asks and decides once it's in. */
const I539_FILING: readonly I539Field[] = [I539_RECEIPT_FIELD, "i539FilingDate"];
const I539_AFTER: readonly I539Field[] = ["i539BiometricsDate", "i539RfeDate", "i539RfeDueDate", "i539RfeAnsweredDate", "i539ApprovalDate", "i539DenialDate"];

/**
 * "Your I-539": the person's own application to extend their stay or change status, optional and folded, whatever the
 * case is for (convex/lib/i539.ts). Shown only while its switch is on, never to a permanent resident or on a
 * K-1 case, whose holder can't extend or change status (8 CFR 214.1(c)(3), 248.2(a)); open from the start
 * once anything is kept. An answer USCIS asked for is listed and reminded like any other.
 */
function YourI539({
  caseId,
  caseData,
  today,
  open,
  onToggle,
  onClose,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  today: string;
  open: string | null;
  onToggle: (field: string) => void;
  onClose: () => void;
}): ReactNode {
  const i539Open = useI539Open();
  const facts = caseData as I539Facts & { i94ExpirationDate?: string | null };
  const filed = i539Filed(facts);
  const decided = i539Decided(facts);
  // An H-4 status case's own road is its I-539.
  if (!i539Open || isH4StatusOnly(caseData) || !holdsI539(caseData) || (!filed && (isPermanentResident(caseData) || caseData.caseBasis === "k1"))) return null;
  const fields: MyCaseField[] = [...I539_FILING, ...I539_AFTER]
    // Nothing past the filing is asked before it, and a decided one asks only what it already holds.
    .filter((f) => !!facts[f] || f === open || I539_FILING.includes(f) || (filed && !decided))
    .map((field) => ({ field, label: I539_LABELS[field], kind: field === I539_RECEIPT_FIELD ? "number" : "date", value: facts[field] || null }));
  const i94Ends = facts.i94ExpirationDate;
  const whose = whoseWord(caseData.householdRole);
  const check = ((caseData.receiptChecks ?? {}) as ReceiptChecks)[I539_RECEIPT_FIELD];
  return (
    <details className="group fold-row fold-row-wide" open={filed || fields.some((f) => f.field === open) || undefined} data-fold="your-i539">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
        <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground fold-caret" />
        <h3 className="font-heading text-lg font-bold">
          <KeepWhole>{`${whose} I-539`}</KeepWhole>
        </h3>
      </summary>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>
          {filed
            ? `If USCIS asks for evidence, type the due date printed on its notice. On an I-539 it gives ${I539_RFE_DAYS} days, plus ${I539_RFE_MAIL_DAYS} when the notice is mailed in the US.`
            : "Optional. The I-539 is the form to extend your stay or change your status."}
        </KeepWhole>
      </p>{" "}
      {!filed && i94Ends && i94Ends >= today ? (
        <p className="mt-2 max-w-2xl text-base font-semibold">
          <KeepWhole>{`${whose} I-94 ends ${longDate(i94Ends) ?? i94Ends}. An I-539 has to be filed before ${whose.toLowerCase()} status ends.`}</KeepWhole>
        </p>
      ) : null}{" "}
      <ul className="mt-3 grid grid-cols-1 gap-3 pb-4 sm:grid-cols-3 [&>*]:min-w-0">
        {fields.map((f) => (
          <li key={f.field} className={cn(open === f.field && "sm:col-span-3")}>
            {open === f.field ? <FieldEditor caseId={caseId} f={f} onDone={onClose} /> : <Tile f={f} onOpen={() => onToggle(f.field)} />}
          </li>
        ))}
      </ul>
      <FilingDeniedNote caseData={caseData} of="i539" className="mt-3" />{" "}
      {check && check.receipt === facts.i539ReceiptNumber ? <ReceiptRecord caseId={caseId} field={I539_RECEIPT_FIELD} check={check} /> : null}
    </details>
  );
}

/** What two of them mean, said while they're empty: neither name explains itself. */
const ABOUT_HINT: Partial<Record<string, string>> = {
  chargeabilityCountry: "Only if it isn't the country you were born in",
  greenCardPath: "In the US with an I-485, or at a consulate",
};

/** One fact about the person on its own line: what it is, what's saved, and the whole line opens it. */
function AboutRow({ f, onOpen }: { f: MyCaseField; onOpen: () => void }) {
  const full = shown(f);
  const value = f.kind === "category" && full ? (f.value === "EB-2-NIW" ? "EB-2 NIW" : full.split(",")[0]) : full;
  return (
    <button
      type="button"
      id={tileId(f.field)}
      onClick={onOpen}
      title={full ?? undefined}
      className="grid min-h-14 w-full grid-cols-[minmax(0,5fr)_minmax(0,7fr)_auto] items-center gap-x-4 px-4 py-3 text-left text-base transition-colors hover:bg-tint focus-visible:-outline-offset-4 motion-reduce:transition-none sm:grid-cols-[14rem_minmax(0,1fr)_auto] sm:px-5 [&>*]:min-w-0"
    >
      <span className="text-muted-foreground">
        <span className="sr-only">{value ? "Change " : "Add "}</span>
        {f.label}
      </span>{" "}
      {value ? (
        <span className="break-words font-semibold">
          <KeepWhole>{value}</KeepWhole>
        </span>
      ) : (
        <span>
          {/* Hidden: a screen reader has heard "Add Citizen of" from the name. */}
          <span className="font-semibold text-primary-text" aria-hidden="true">
            Add
          </span>{" "}
          {ABOUT_HINT[f.field] ? (
            <span className="block text-sm text-muted-foreground">
              <KeepWhole>{ABOUT_HINT[f.field]!}</KeepWhole>
            </span>
          ) : null}
        </span>
      )}{" "}
      {value ? (
        <PencilSimpleIcon className="size-4 shrink-0 text-muted-foreground" weight="bold" aria-hidden="true" />
      ) : (
        <PlusIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
      )}
    </button>
  );
}

/** The question card: the step it belongs to, how much is in, the question in large type and its one input. */
function AskCard({
  caseId,
  ask,
  filled,
  total,
  journey,
  onSkip,
  about = "About you",
}: {
  caseId: Id<"cases">;
  ask: MyRoadAsk & { kind: MyCaseField["kind"] };
  filled: number;
  total: number;
  /** "About you", or about the spouse or child whose case this is. */
  about?: string;
  /** The road's step names as Your journey and Your cases count them (caseRoadView), so "Step 4 of 7" reads the same. */
  journey: readonly string[];
  onSkip: (field: string) => void;
}) {
  const save = useSaveField(caseId);
  const inputId = useId();
  const noteId = useId();
  const [draft, setDraft] = useState("");
  useUnsavedEdit(draft !== "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // A step this page names shortly ("I-485") is the same step the journey names in full ("I-485 or consulate").
  const at = ask.step ? journey.findIndex((n) => n === ask.step || n.startsWith(`${ask.step} `)) : -1;
  const notYet = ask.kind === "number" && /receipt/i.test(ask.question) && ask.step !== "I-485";
  return (
    <form
      className="object object-mine p-5 sm:p-7"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setNote(null);
        const { error, alerted } = await save({ field: ask.field, kind: ask.kind, value: null }, draft);
        setBusy(false);
        if (error) setNote(error);
        else {
          setDraft("");
          toast.success(alerted ? "Saved. We'll email you when it moves." : "Saved.");
        }
      }}
    >
      <p className="text-sm font-semibold text-muted-foreground">
        {at >= 0 ? `Step ${at + 1} of ${journey.length}: ${ask.step}` : `${about}, ${filled} of ${total} added`}
      </p>{" "}
      <label htmlFor={inputId} className="mt-3 block font-heading text-2xl font-bold leading-tight sm:text-3xl">
        <KeepWhole>{ask.question}</KeepWhole>
      </label>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>{ask.help}</KeepWhole>
      </p>{" "}
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="sm:w-80">
          <FieldInput f={ask} id={inputId} value={draft} onChange={setDraft} describedBy={noteId} large placeholder={ask.kind === "number" ? (/receipt/i.test(ask.question) ? EXAMPLE_RECEIPT : ask.field === "pwdCaseNumber" ? "P-100-26152-966538" : "G-100-26059-671463") : undefined} />
        </div>{" "}
        <Button type="submit" size="lg" loading={busy} className="sm:w-auto">
          Save
        </Button>{" "}
        <button type="button" onClick={() => onSkip(ask.field)} className="link inline-flex min-h-11 items-center text-base">
          {notYet ? "Not filed yet" : "Skip for now"}
        </button>
      </div>{" "}
      <p id={noteId} role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-3" : "sr-only")}>
        {note ?? ""}
      </p>
    </form>
  );
}

/** The first question on an empty road of one's own: what the case is for, so its steps are the right ones. */
function GoalAsk({ caseId, family, onSkip }: { caseId: Id<"cases">; family: boolean; onSkip: () => void }) {
  const router = useRouter();
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId} className="object object-mine p-5 sm:p-7">
      <p id={headingId} className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
        What is this case for?
      </p>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>{"It sets your road's steps. Not every case has a wage request or PERM."}</KeepWhole>
      </p>{" "}
      {/* The person's H-1B is its own case, made when its first number is added on the home. */}
      <GoalPicker caseId={caseId} family={family} onPicked={(g) => (g === "h1b" ? pushWithProgress(router, "/cases/new") : undefined)} className="mt-5" />{" "}
      <button type="button" onClick={onSkip} className="link mt-3 inline-flex min-h-11 items-center text-base">
        Skip for now
      </button>
    </div>
  );
}

/**
 * What comes next on a TPS, DACA, naturalization, O-1, OPT or I-751 road's step, by its key: the receipt alerts watch its
 * own form and the work permit; nothing is emailed for its filing (no receipt yet), its renewal (the case page and the
 * Monday email say the window), the oath (its notice comes from USCIS), the visa (the consulate's), the O-1 period (the
 * case page and the Monday email say when an extension is due), or the OPT card, job and period (the case page, the
 * home and the Monday email count its days).
 */
const OWN_ROAD_NEXT: Partial<Record<MyRoadStep["key"], string | null>> = {
  // The employer's own steps: no agency moves them.
  recruitment: null,
  tpsFiled: null,
  tpsBiometrics: "We'll email you when USCIS moves your I-821.",
  tpsWorkPermit: "We'll email you when USCIS moves your work permit.",
  tpsDecision: "We'll email you when USCIS moves your I-821.",
  tpsReregistration: null,
  dacaFiled: null,
  dacaBiometrics: "We'll email you when USCIS moves your I-821D.",
  dacaWorkPermit: "We'll email you when USCIS moves your work permit.",
  dacaDecision: "We'll email you when USCIS moves your I-821D.",
  dacaRenewal: null,
  n400Filed: null,
  n400Biometrics: "We'll email you when USCIS moves your N-400.",
  n400Interview: "We'll email you when USCIS moves your N-400.",
  n400Decision: "We'll email you when USCIS moves your N-400.",
  n400Oath: null,
  o1Filed: null,
  o1Decision: "We'll email you when USCIS moves your I-129.",
  o1Visa: null,
  o1Period: null,
  optFiled: null,
  optDecision: "We'll email you when USCIS moves your I-765.",
  optCard: null,
  optJob: null,
  optPeriod: null,
  h4StayFiled: null,
  h4StayDecision: "We'll email you when USCIS moves the I-539.",
  h4Filed: null,
  h4Decision: "We'll email you when USCIS moves your I-765.",
  h4Card: null,
  h4Renewal: null,
  k1Filed: null,
  k1Decision: "We'll email you when USCIS moves your I-129F.",
  k1Nvc: null,
  k1Visa: null,
  k1Entry: null,
  k1Wedding: null,
  k1GreenCard: "We'll email you when USCIS moves your I-485.",
  i751Filed: null,
  i751Biometrics: "We'll email you when USCIS moves your I-751.",
  i751Interview: "We'll email you when USCIS moves your I-751.",
  i751Decision: "We'll email you when USCIS moves your I-751.",
  otherFiled: null,
  otherBiometrics: "We'll email you when USCIS moves your case.",
  otherInterview: "We'll email you when USCIS moves your case.",
  otherDecision: "We'll email you when USCIS moves your case.",
};

function CaughtUp({ caseId, caseData, nowStep }: { caseId: Id<"cases">; caseData: Record<string, unknown>; nowStep: MyRoadStep | null }) {
  // Nothing to say, say nothing: once every question is answered, the card says only what comes next (the email when
  // the step moves), and with nothing coming it isn't shown.
  const next =
    nowStep && nowStep.key !== "card" && nowStep.key !== "undecided"
      ? nowStep.key === "asylum"
        ? nowStep.dates.some((d) => d.field === "asylumDecisionDate" && d.value)
          ? "We'll remind you before each court hearing you add."
          : nowStep.dates.some((d) => d.field === "asylumInterviewDate" && d.value && d.value >= easternDay())
            ? "We'll remind you before your interview."
            : null
        : nowStep.key in OWN_ROAD_NEXT
          ? (OWN_ROAD_NEXT[nowStep.key] ?? null)
          : `We'll email you when your ${nowStep.title} moves.`
      : null;
  if (!next || !nowStep) return null;
  return <StepEmail caseId={caseId} caseData={caseData} step={nowStep} line={next} />;
}

function Progress({ filled, total }: { filled: number; total: number }) {
  const share = total > 0 ? filled / total : 0;
  const words = `${filled} of ${total} details added`;
  return <ProgressStrip label="Details added" share={share} done={share} words={words} valueText={words} className="w-40" />;
}

/** The form each step's own request for evidence is on; the I-485 step's work permit and travel document are in folds. */
const STEP_RFE: Partial<Record<MyRoadStep["key"], StepRfeForm>> = {
  adjustment: "I-485",
  tpsWorkPermit: "I-765",
  dacaWorkPermit: "I-765",
  optDecision: "I-765",
  h4Decision: "I-765",
  k1Decision: "I-129F",
  k1GreenCard: "I-485",
  o1Decision: "I-129",
};
/**
 * That form for one step: the petition's is the I-140's entry, and a family case's is the I-130's (rfeForms.ts). An
 * N-400's, I-751's, I-821's or I-821D's sits on whichever of its waiting steps the road is at.
 */
function stepRfeForm(step: MyRoadStep, steps: readonly MyRoadStep[]): StepRfeForm | undefined {
  const waiting = waitingStepRfe(step.key, steps);
  if (waiting) return waiting;
  if (step.key === "petition") return step.dates.some((d) => d.field === "i140FilingDate") ? "I-140" : step.dates.some((d) => d.field === "i130FilingDate") ? "I-130" : undefined;
  return STEP_RFE[step.key];
}
const FOLD_RFE: Partial<Record<string, StepRfeForm>> = { ead: "I-765", ap: "I-131", relative: "I-730" };

/** One step of the road: its days as a leg, pressed to change them, then its other facts and what the step asks. */
function RoadStep({
  caseId,
  caseData,
  step,
  leg: road,
  paceOnTheWay,
  rfeForm,
  last,
  open,
  asked,
  current,
  beside,
  onToggle,
  onClose,
  checks,
  inquiries = [],
  asksInquiry = false,
  lineCard = false,
  saved = {},
  samples = null,
  doors = null,
  answered = false,
  today,
  editing = 0,
  employer,
}: {
  employer: LookupEmployer | null;
  /** How often Edit was pressed: each press opens the step's dates. */
  editing?: number;
  /** The page's first card already says when this step should end (StepAnswerCard). */
  answered?: boolean;
  today: string;
  /** What was saved from the person's own USCIS account, by the receipt field on this case that holds each. */
  saved?: SavedByField;
  /** Our checks' figures for the case's receipts (useReceiptFigures). */
  samples?: MyReceiptsPayload | null;
  /** The ways in open to add them; null where nothing is offered. */
  doors?: UpdateDoors | null;
  caseId: Id<"cases">;
  /** The whole case, for the line step's bulletin card. */
  caseData?: Record<string, unknown>;
  /** The visa step shows the bulletin card: the person's line, both charts and what they mean for the case. */
  lineCard?: boolean;
  checks: ReceiptChecks;
  step: MyRoadStep;
  /** The step's days as the timeline draws them, and how they compare. */
  leg: RoadLeg | null;
  paceOnTheWay: ReturnType<typeof useRoadLegs>["paceOnTheWay"];
  /** The form a request for evidence on this step is on (stepRfeForm). */
  rfeForm?: StepRfeForm;
  last: boolean;
  current: boolean;
  /** Under way beside the step the road is at. */
  beside?: boolean;
  open: string | null;
  asked: string | null;
  onToggle: (field: string) => void;
  onClose: () => void;
  /** Whether this step's USCIS forms can be asked about yet (src/lib/caseInquiry.ts). */
  inquiries?: readonly StepInquiry[];
  asksInquiry?: boolean;
}) {
  const [expanded, setExpanded] = useState(editing > 0);
  const [pressed, setPressed] = useState(editing);
  if (pressed !== editing) {
    setPressed(editing);
    setExpanded(true);
  }
  const panelId = useId();
  const guide = useGuideAddress(RECRUITMENT_GUIDE);
  // A fact the recruitment guide asks for is filled in there, on the page that holds every rule about it.
  const press = (field: string) => {
    const page = guidePageOf(field);
    if (page) guide.open(page.key, field);
    else onToggle(field);
  };
  // Fields folded under their own heading (road.ts `folds`): kept out of the step's main tiles.
  const folded = new Set((step.folds ?? []).flatMap((f) => f.fields));
  const kept = (f: MyCaseField) => f.field !== asked && !folded.has(f.field);
  const numbers = step.numbers.filter(kept);
  // The day that closes the step: a family road's petition is the I-130, closed by its approval (road.ts's own rule).
  const endField = step.key === "petition" && step.dates.some((d) => d.field === "i130ApprovalDate") ? "i130ApprovalDate" : END[step.key];
  // A denied step doesn't offer its approval to fill in: its denial is the day that closed it.
  const stopped = step.state === "stopped";
  const dates = step.dates.filter((d) => kept(d) && !(stopped && d.field === endField && !d.value));
  // The day the step they're at is waiting on is the first one offered.
  if (step.state === "now") dates.sort((a, b) => Number(b.field === endField) - Number(a.field === endField));
  const leg = road?.leg.start ? road.leg : null;
  const { ends, rest: offLine } = legFields(leg, dates);
  // What's still to come shows on a folded step too, as does how long a wage is good for while the PERM isn't filed.
  const coming = offLine.filter((d) => d.value && (d.value >= today || d.field === "pwdExpirationDate"));
  const changing = dates.find((d) => ends.has(d.field) && d.field === open);
  /** A date's place on the step: how far off it is, or the day of the wait it fell on and how that compares. */
  const noteOf = (d: MyCaseField): string | null => {
    if (d.kind !== "date") return null;
    if (d.value && d.value > today) return `in ${dayCount(daysBetween(today, d.value))}`;
    const at = leg?.stops.find((e) => e.field === d.field)?.day ?? null;
    if (at === null || !road) return null;
    const pace = paceOnTheWay(road.step, d.field, at)?.text;
    return `day ${at.toLocaleString("en-US")}${pace ? `, ${pace.charAt(0).toLowerCase()}${pace.slice(1)}` : ""}`;
  };
  // The step's own box, opened: where the person is, or where a denial stopped the road.
  const shown = step.state === "now" || stopped;
  const opened = shown || expanded;
  // A road with no green card at its end has no peers by step: its step beside USCIS's time and the month it was filed,
  // whose verdict stands in for the chip.
  const compared = step.state === "now" && caseData && hasNoGreenCard(caseData) ? (road?.posted ?? null) : null;
  const trend = road && !compared ? stepTrend(road) : null;
  // Each receipt saved on the step, with the updates saved from the person's own USCIS account for it.
  const receipts = step.numbers.flatMap((n) =>
    RECEIPT_FIELDS.has(n.field) && n.value ? [{ field: n.field, number: watchableReceipt(String(n.value)) ?? "", form: formOfReceiptField(n.field) ?? "", thing: receiptThing(n.label), lines: saved[n.field as CaseReceiptField]?.lines ?? [], its: saved[n.field as CaseReceiptField] }] : [],
  );
  // A receipt the person still waits on takes the updates their USCIS account shows, the first time or newer ones since.
  const offer = !!doors && (doors.extension || doors.paste) && step.state === "now" && receipts.length > 0;
  // The premium note asks for the day USCIS received the I-907: on a folded step its place is right under the note.
  const premiumDay =
    !opened && step.key === "petition" && caseData && premiumWords(caseData, today, false)?.owed === "if" ? dates.filter((d) => d.field === "i140I907ReceivedDate") : [];
  const nvc = numbers.find((n) => n.field === "nvcCaseNumber")?.value ?? null;
  // A step USCIS can be asked about today says so; one whose day is still ahead waits behind its own line.
  const askNow = inquiries.filter((q) => !waitsToAsk(q));
  const askLater = inquiries.filter(waitsToAsk);
  const tiles = (
    <>
      <Facts caseId={caseId} of={step.title} fields={[...numbers, ...offLine]} open={open} onOpen={press} onClose={onClose} noteOf={noteOf} />{" "}
      {nvc ? <CaseNumberPost number={nvc} className="mt-2 text-base" /> : null}{" "}
      {(step.folds ?? []).map((fold) => {
        const fields = [...step.numbers, ...step.dates].filter((f) => fold.fields.includes(f.field) && f.field !== asked);
        if (fields.length === 0) return null;
        // Open when it holds anything, or its editor is open: a saved fact is never hidden behind a fold.
        const form = FOLD_RFE[fold.key];
        const opened = fields.some((f) => f.value) || fields.some((f) => f.field === open) || (!!form && !!stepRfeOf(caseData?.rfeEntries, form));
        return (
          <details key={fold.key} open={opened} className="group mt-4 border-t-2 border-border pt-1">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-semibold [&::-webkit-details-marker]:hidden">
              <CaretDownIcon className="size-4 fold-caret" weight="bold" aria-hidden="true" />{" "}
              <KeepWhole>{fold.title}</KeepWhole>
            </summary>
            <Facts caseId={caseId} of={fold.title} fields={fields} open={open} onOpen={onToggle} onClose={onClose} noteOf={noteOf} className="mt-1" />{" "}
            {form && caseData ? (
              <div>
                <StepRfe caseId={caseId} caseData={caseData} form={form} />
              </div>
            ) : null}{" "}
            {fold.key === "ead" && caseData ? <WorkPermitCounts caseData={caseData} step="ead" className="mt-3" /> : null}{" "}
            {fold.key === "relative" && caseData ? <FilingDeniedNote caseData={caseData} className="mt-3" /> : null}{" "}
            {fold.key === "ead" && caseData ? <FilingDeniedNote caseData={caseData} of="ead" className="mt-3" /> : null}{" "}
            {fold.key === "ap" && caseData ? <FilingDeniedNote caseData={caseData} of="ap" className="mt-3" /> : null}
          </details>
        );
      })}
    </>
  );
  return (
    <StepFrame
      picture={pictureOf(step)}
      color={road?.color ?? "var(--chart-blue)"}
      title={step.title}
      Heading="h4"
      chip={{ ...(step.state === "now" && !beside ? HERE_CHIP : stepChip(step.state, step.dates)), state: step.state }}
      ahead={step.state === "ahead"}
      here={step.state === "now" && !beside}
      current={current}
      last={last}
      gap={road?.step.gap}
    >
        {leg && road ? <LegLine leg={leg} window={road.window} color={road.color} today={today} stopped={stopped} edit={{ fields: ends, onOpen: press }} /> : null}{" "}
        {changing ? (
          <div className="mt-3 max-w-md">
            <FieldEditor key={changing.field} caseId={caseId} f={changing} onDone={onClose} />
          </div>
        ) : null}{" "}
        {trend ? <TrendChip trend={trend} className="mr-5 mt-3" /> : null}{" "}
        {road?.usual ? <StepUsualLine figure={`Usually ${road.usual.figure}`} source={road.usual.source} className={cn(leg && "mt-3")} /> : null}{" "}
        {road?.waitsOn ? <StepUsualLine figure={road.waitsOn} source={null} /> : null}{" "}
        {road?.beside?.c.when === "ahead" ? <StepUsualLine figure={aheadWords(road.beside.c, road.beside.lead)} source={besideWords(road.beside.c)} /> : null}{" "}
        {!opened && coming.length > 0 ? <Facts caseId={caseId} of={step.title} fields={coming} open={open} onOpen={press} onClose={onClose} noteOf={noteOf} className="mt-4" /> : null}{" "}
        {lineCard && caseData ? (
          // Where the person is in line: their category and country, their priority date and where it came from, both
          // charts against it, the chart USCIS takes I-485s by this month, and the alert (the attorney side's own card).
          <LineHere folded={step.state === "done"}>
            <BulletinLineCard caseData={caseData as unknown as CaseDetailData} where="under About you" />{" "}
            <Link href={casePlaceHref(caseData as unknown as CaseDetailData)} className="link mt-2 inline-flex min-h-11 items-center gap-1 font-semibold">
              How many people are ahead of you <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>
          </LineHere>
        ) : null}{" "}
        {/* Its answer shows whether its rows are open or not, once it has begun or it's where the case is. */}
        {step.key === "recruitment" && caseData && (step.state !== "ahead" || stepStarted(step)) ? <RecruitmentStepAnswer caseData={caseData} className="mt-4" /> : null}{" "}
        {opened ? (
          <div id={panelId} className="mt-5 first:mt-0">
            {step.key === "recruitment" && caseData ? <RecruitmentRows caseData={caseData} /> : tiles}{" "}
            {step.key === "perm" && caseData ? <PermStepRows caseData={caseData} employer={employer} /> : null}{" "}
            {rfeForm && caseData ? <StepRfe caseId={caseId} caseData={caseData} form={rfeForm} /> : null}
          </div>
        ) : null}{" "}
        {step.numbers.map((n) =>
          RECEIPT_FIELDS.has(n.field) && n.value && checks[n.field as CaseReceiptField]?.receipt === n.value ? (
            <ReceiptRecord key={n.field} caseId={caseId} field={n.field as CaseReceiptField} check={checks[n.field as CaseReceiptField]!} />
          ) : null,
        )}{" "}
        {receipts.map((r) => (
          <ReceiptStanding key={`standing-${r.field}`} receipt={r.number} form={r.form} payload={samples} filedWith={filedWithOf(caseData ?? {})} />
        ))}{" "}
        {receipts.map((r) => (r.its ? <SavedEstimate key={`estimate-${r.field}`} thing={r.thing} saved={r.its} today={today} /> : null))}{" "}
        {receipts.map((r) => (r.lines.length > 0 ? <AccountUpdateList key={`updates-${r.field}`} thing={r.thing} form={samples?.figures?.[r.number]?.form ?? r.form} lines={r.lines} readAt={r.its?.readAt} place={`${caseId}:${r.field}`} /> : null))}{" "}
        {offer && doors ? <AddAccountUpdates doors={doors} none={receipts.every((r) => r.lines.length === 0)} /> : null}{" "}
        {step.key === "pwd" && caseData ? <WagesBeside caseData={caseData} className="mt-3" /> : null}{" "}
        <StepExtra step={step} caseData={caseData} answered={answered} />{" "}
        {caseData && step.state !== "ahead" ? <WorkPermitCounts caseData={caseData} step={step.key} className="mt-3" /> : null}{" "}
        {premiumDay.length > 0 ? <Facts caseId={caseId} of={step.title} fields={premiumDay} open={open} onOpen={press} onClose={onClose} noteOf={noteOf} className="mt-3" /> : null}{" "}
        {compared ? <StepPosted c={compared} sinceFiling={road!.leg.start?.date !== compared.filed} className="mt-5 border-t-2 border-foreground/15 pt-5" /> : null}{" "}
        {step.key === "asylum" && step.numbers.some((n) => n.field === "i589ReceiptNumber" && n.value) ? <AsylumReceiptAlert caseId={caseId} className="mt-3" /> : null}{" "}
        <StepInquiryLines inquiries={askNow} className="mt-3" />{" "}
        {askLater.length > 0 ? (
          <Fold name="inquiry" summary="When you can ask USCIS about it">
            <StepInquiryLines inquiries={askLater} className="mt-1 pb-2" />
          </Fold>
        ) : null}{" "}
        {asksInquiry ? <SavedFactAsk uses={["inquiry"]} className="mt-3" /> : null}{" "}
        {!shown && (numbers.length > 0 || offLine.length > 0) ? (
          <button type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setExpanded((x) => !x)} className="link -mb-2 mt-1 inline-flex min-h-11 items-center gap-1.5 text-base font-semibold">
            {expanded ? "Show less" : step.state === "ahead" ? "Add it" : [...step.numbers, ...step.dates].some((f) => f.value) ? "See or change the rest" : "Add its dates"}
            <span className="sr-only">{`: ${step.title}`}</span>
            <CaretDownIcon className="fold-caret size-4" weight="bold" aria-hidden="true" />
          </button>
        ) : null}
    </StepFrame>
  );
}

/**
 * How to add a receipt's updates from the person's own USCIS account, by the ways open: a paste on the account reader
 * saved to the case, or the Chrome extension's reading. Both keep only what the Privacy Policy already names.
 */
function AddAccountUpdates({ doors, none }: { doors: UpdateDoors; none: boolean }) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-5">
      {doors.paste ? (
        <AccountPasteButton from="case" className="text-base font-semibold">
          {none ? "Add the updates from your USCIS account" : "Add newer updates"}
        </AccountPasteButton>
      ) : null}{" "}
      {none && doors.extension && CHROME_STORE_URL ? (
        <Link href="/extension" className="link inline-flex min-h-11 items-center text-base">
          Let our Chrome extension read them
        </Link>
      ) : null}
    </div>
  );
}

/**
 * What USCIS's own record says about a receipt on this step (convex/lib/receiptReconcile.ts): the form it's filed
 * under, the day USCIS received it and its status, with what the check moved or corrected and a way to keep yours.
 */
function ReceiptRecord({ caseId, field, check }: { caseId: Id<"cases">; field: CaseReceiptField; check: ReceiptCheck }) {
  const keep = useMutation(api.receiptChecks.keepMine);
  const [busy, setBusy] = useState(false);
  const run = async (what: "form" | "date") => {
    setBusy(true);
    try {
      const r = await keep({ caseId, field, what });
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
    } catch {
      toast.error("That couldn't be saved just now. Try again in a minute.");
    } finally {
      setBusy(false);
    }
  };
  const changed = check.changed?.[0];
  const differs = check.differs?.[0];
  const warn = !!check.wrongForm || !!differs;
  const facts = [
    check.form ? `Form ${check.form}` : null,
    check.receivedOn ? `received ${longDate(check.receivedOn) ?? check.receivedOn}` : null,
    check.status ?? null,
  ].filter(Boolean);
  return (
    <div className={cn("mt-3 border-2 p-3 text-base", warn ? "border-data-warn-ink bg-data-warn/10" : "border-border bg-tint")}>
      <p className="font-semibold">
        <KeepWhole>{`USCIS's record: ${facts.join(", ")}`}</KeepWhole>
      </p>{" "}
      {filingRejected(check.status) ? (
        <p className="mt-1">
          <KeepWhole>
            {"USCIS sent this filing back, so it counts as never filed and has no place in line. Fix what the rejection notice names and send it again. Then put the new receipt number and filing day here in place of these."}
          </KeepWhole>
        </p>
      ) : null}{" "}
      {check.movedFrom ? (
        <p className="mt-1">
          <KeepWhole>{`It was on your ${check.movedFrom} step. USCIS files it under Form ${check.form}, so it's here now.`}</KeepWhole>{" "}
          <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={() => void run("form")}>
            <KeepWhole>{`Put it back on the ${check.movedFrom}`}</KeepWhole>
          </Button>
        </p>
      ) : null}{" "}
      {check.wrongForm ? (
        <p className="mt-1">
          <KeepWhole>{`USCIS files this receipt under Form ${check.wrongForm}, not this step's form. Check the number against your receipt notice.`}</KeepWhole>{" "}
          <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={() => void run("form")}>
            {"The number's right, keep it"}
          </Button>
        </p>
      ) : null}{" "}
      {changed ? (
        <p className="mt-1">
          <KeepWhole>{`Your date said ${longDate(changed.from) ?? changed.from}. USCIS's record gives ${longDate(changed.to) ?? changed.to}, so that's what it says now.`}</KeepWhole>{" "}
          <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={() => void run("date")}>
            Keep my date
          </Button>
        </p>
      ) : null}{" "}
      {differs ? (
        <p className="mt-1">
          <KeepWhole>{`This date says ${longDate(differs.typed) ?? differs.typed}, and USCIS's record gives ${check.receivedOn ? longDate(check.receivedOn) ?? check.receivedOn : "another day"}.`}</KeepWhole>{" "}
          <Button variant="outline" size="sm" className="mt-2 min-h-11" disabled={busy} onClick={() => void run("date")}>
            Keep this date
          </Button>
        </p>
      ) : null}
    </div>
  );
}

/**
 * What a step adds, and on a TPS, DACA or OPT case's first step the immigration court it's before. An OPT case isn't
 * asked about a court: its card shows once the case form holds one.
 */
function StepExtra({ step, caseData, answered }: { step: MyRoadStep; caseData?: Record<string, unknown>; answered: boolean }) {
  const basis = COURT_CARD_STEPS[step.key];
  const [editingCourt, setEditingCourt] = useState(false);
  const relativeOpen = useAsyleeRelativeOpen();
  const relative = useSavedFactUse("relativeWindow");
  const asksRelative =
    step.key === "asylum" && relativeOpen && relative.ask && !!caseData && holdsAsyleeRelative(caseData) && !asyleeRelativeFiled(caseData) && asyleeRelativeWindow(caseData) !== null;
  return (
    <>
      <StepFacts step={step} caseData={caseData} answered={answered} />{" "}
      {step.key === "asylum" && caseData ? <AsylumStepWaits caseData={caseData} own className="mt-4" /> : null}{" "}
      {step.key === "asylum" && caseData ? <AnnualFeeNote caseData={caseData} today={easternDay()} className="mt-3 text-base leading-relaxed" /> : null}{" "}
      {step.key === "asylum" && caseData ? <AsyleeRelativeNote caseData={caseData} today={easternDay()} open={relativeOpen && relative.on} className="mt-3 text-base leading-relaxed" /> : null}{" "}
      {asksRelative ? <SavedFactAsk uses={["relativeWindow"]} className="mt-3" /> : null}{" "}
      {basis && caseData ? (
        <div className="mt-3 empty:hidden">
          <OwnCourt caseData={caseData} ask={basis !== "opt"} editing={editingCourt} onEditing={setEditingCourt} />
        </div>
      ) : null}
    </>
  );
}

/** The decision steps of the person's own filings that a denial stops (convex/lib/perm/calculators/deniedFiling.ts). */
const DENIED_FILING_STEPS: ReadonlySet<string> = new Set(["n400Decision", "i751Decision", "o1Decision", "k1Decision", "tpsDecision", "dacaDecision", "optDecision", "h4Decision"]);

/**
 * What a step's own facts add: the asylum work permit clock from the I-589's filing day (src/lib/asylumClock.ts, the
 * same rule as /tools/asylum-clock) while it's undecided, or in court from how each hearing ended (asylumCourtClock.ts),
 * and the field office's page once one is picked.
 */
function StepFacts({ step, caseData, answered }: { step: MyRoadStep; caseData?: Record<string, unknown>; /** When it's likely decided is said by the page's first card. */ answered: boolean }) {
  const premium = usePremiumFormsOpen();
  const courtClockOpen = useAsylumCourtClockOpen();
  const [editingCourt, setEditingCourt] = useState(false);
  const valueOf = (field: string) => [...step.numbers, ...step.dates].find((f) => f.field === field)?.value ?? null;
  if (step.key === "asylum") {
    const court = caseData ? <OwnCourt caseData={caseData} ask editing={editingCourt} onEditing={setEditingCourt} /> : null;
    // In court, the count is made from how each hearing ended, never from the filing day alone.
    const courtClock = courtClockOpen && caseData ? savedCourtClock(caseData, easternDay()) : null;
    if (courtClock) {
      return (
        <>
          <AsylumCourtClockNote clock={courtClock} onAddCodes={() => setEditingCourt(true)} className="mt-3" />{" "}
          <SavedFactAsk uses={["roadDays"]} className="mt-3" />{" "}
          {court ? <div className="mt-3">{court}</div> : null}
        </>
      );
    }
    const filed = valueOf("i589FilingDate");
    // Once the work permit is filed, the day it can be filed has nothing left to say.
    const applied = ["eadReceiptNumber", "eadFilingDate", "eadApprovalDate"].some(valueOf);
    // Referred to a judge, the claim is still undecided and its clock still counts.
    const clock = filed && !applied && asylumStanding({ asylumDecisionDate: valueOf("asylumDecisionDate"), ...caseData }) === "open" ? asylumClock({ filedOn: filed, today: easternDay() }) : null;
    const feeAtUscis = caseData ? annualFeeBy(caseData) === "uscis" : false;
    if (!clock || clock.error || !clock.applyOn) {
      return (
        <>
          {step.state === "now" && caseData ? <StepWordsNote caseData={caseData} className="mt-3" /> : null}{" "}
          {feeAtUscis ? <SavedFactAsk uses={["asylumFee"]} className="mt-3" /> : null}{" "}
          {court ? <div className="mt-3">{court}</div> : null}
        </>
      );
    }
    return (
      <>
      <p className="mt-3 text-base leading-relaxed">
        <KeepWhole>
          {permitFilingSentence(clock.applyOn, easternDay(), (d) => longDate(d) ?? d)}
        </KeepWhole>{" "}
        <Link href="/tools/asylum-clock" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          How the clock counts <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>{" "}
      <SavedFactAsk uses={feeAtUscis ? ["roadDays", "asylumFee"] : ["roadDays"]} className="mt-3" />{" "}
      {court ? <div className="mt-3">{court}</div> : null}
      </>
    );
  }
  // The consulate step while it's under way: when the consulate is likely to schedule the interview, from State's own
  // scheduling table (the card the case manager sees too).
  if (step.key === "consulate" && step.state === "now" && caseData) {
    return (
      <div className="mt-3 space-y-3">
        {/* A consulate State says isn't holding immigrant visa interviews: where its cases go, and NVC's transfer form. */}
        <PostStatusNote slug={typeof caseData.consularPost === "string" ? caseData.consularPost : null} forCase />
        {typeof caseData._id === "string" ? (
          <ErrorBoundary fallback={<></>}>
            <VisaStatusCard caseId={caseData._id as Id<"cases">} caseData={caseData} kind="iv" />
          </ErrorBoundary>
        ) : null}
        <ConsularInterviewEstimateCard caseData={caseData as never} />
        <PlaceStepsForCase caseData={caseData} />{" "}
        {/* Whether to email them when people report interviews there again (convex/lib/caseNotices.ts). */}
        {caseData.consularPost && !caseData.householdRole && awaitsInterview(caseData, easternDay()) ? <SavedFactAsk uses={["interviewsAgain"]} /> : null}
      </div>
    );
  }
  if (step.key === "consulate" && caseData && typeof caseData.consularPost === "string") {
    return <PostStatusNote slug={caseData.consularPost} forCase className="mt-3" />;
  }
  // A TPS or DACA road's denied work permit: its own way on, while the main decision goes on.
  if ((step.key === "tpsWorkPermit" || step.key === "dacaWorkPermit") && caseData && laterDenialOn("eadDenialDate", caseData)) {
    return <FilingDeniedNote caseData={caseData} of="ead" className="mt-3" />;
  }
  // A denial comes first: a denied step has no clock or posted time left to show.
  if (step.state === "stopped" && caseData) {
    if (step.key === "petition") return <PetitionDeniedNote caseData={caseData} className="mt-3" />;
    if (step.key === "k1GreenCard") return <I485DeniedNote caseData={caseData} className="mt-3" />;
    if (step.key === "h4StayDecision") return <FilingDeniedNote caseData={caseData} of="i539" className="mt-3" />;
    if (DENIED_FILING_STEPS.has(step.key)) return <FilingDeniedNote caseData={caseData} className="mt-3" />;
  }
  // An I-140 marked premium: its clock from the case's own dates (the one rule, convex/lib/perm casePremium).
  if (step.key === "petition" && caseData && i140PremiumCounts(caseData)) {
    return <PremiumNote caseData={caseData} className="mt-3" />;
  }
  // A TPS road's last step: the country's designation and its re-registration window, from the Federal Register.
  if (step.key === "tpsReregistration" && caseData) return <TpsDesignationNote caseData={caseData} className="mt-3" />;
  // A DACA road's last step: the renewal window USCIS recommends, from the end date on the approval notice.
  if (step.key === "dacaRenewal" && caseData) return <DacaRenewalNote caseData={caseData} className="mt-3" />;
  // A first DACA request waiting on its decision: USCIS's own sentence on first requests (it posts no time for them).
  if (step.key === "dacaDecision" && caseData && caseData.dacaRequestType === "initial") return <DacaInitialNote caseData={caseData} className="mt-3" />;
  // A naturalization road's first step until it's filed: the first day to file, by the public calculator's rule.
  if (step.key === "n400Filed" && step.state === "now" && caseData) return <N400EligibilityNote caseData={caseData} className="mt-3" />;
  // An H-4 road's renewal: when it can be filed, and what the card allows until then.
  if (step.key === "h4Renewal" && step.state !== "ahead" && caseData) return <H4RenewalNote caseData={caseData} className="mt-3" />;
  // A K-1 road's wedding step: the day to marry by, by the public calculator's rule.
  if (step.key === "k1Wedding" && step.state === "now" && caseData) return <K1MarryNote caseData={caseData} className="mt-3" />;
  // An I-751 road's first step until it's filed: the 90 days to file, by the public calculator's rule.
  if (step.key === "i751Filed" && step.state === "now" && caseData) return <I751WindowNote caseData={caseData} className="mt-3" />;
  // An O-1 road's decision while a request for evidence waits for its answer: every clock waits with it.
  if (step.key === "o1Decision" && step.state === "now" && caseData && o1RfeWaiting(caseData)) return <O1RfeNote caseData={caseData} className="mt-3" />;
  // The premium clock of an O-1's petition or an OPT work permit, by the same rule, in place of the posted time.
  if ((step.key === "o1Decision" || step.key === "optDecision") && step.state !== "ahead" && caseData && premiumWords(caseData, easternDay(), premium)) {
    return <PremiumNote caseData={caseData} startOpen={premium} className="mt-3" />;
  }
  // An O-1 road's period: where it stands, when an extension is due, and the road on to a green card (EB-1A).
  if (step.key === "o1Period" && step.state !== "ahead" && caseData) return <O1PeriodNote caseData={caseData} className="mt-3" />;
  // An OPT road's period: the unemployment days used and left, the day it ends, a STEM extension's reports, the cap-gap.
  if (step.key === "optPeriod" && step.state !== "ahead" && caseData) return <OptPeriodNote caseData={caseData} className="mt-3" />;
  // An approved work permit still in the mail: the pages that follow the card.
  if ((step.key === "optCard" || step.key === "h4Card") && step.state === "now") return <CardTracking className="mt-3 text-base" />;
  // A K-1's green card before the I-485 is in: that it can be filed.
  if (step.key === "k1GreenCard" && step.state === "now" && caseData && !valueOf("i485FilingDate") && !valueOf("i485ReceiptNumber")) {
    return <StepWordsNote caseData={caseData} className="mt-3" />;
  }
  // A TPS or DACA road's pending work permit and decision, or the naturalization step the person is at: USCIS's posted
  // time, from the step's own filing.
  if ((OWN_ROAD_ESTIMATED_STEPS as ReadonlySet<string>).has(step.key) && step.state === "now" && caseData) {
    return answered ? null : <RoadStepEstimate caseData={caseData} step={step.key as CaseRoadStepId} className="mt-3" />;
  }
  // An approved I-485 waiting for its card (never a consulate's visa): how long the card took for the people who shared dates.
  // An EB-5's card has conditions, so its I-829 comes next, whether the card has arrived or not.
  if (step.key === "card" && caseData) {
    return (
      <>
        {step.state === "now" && caseData.i485ApprovalDate ? <CardMailNote caseData={caseData} className="mt-3" /> : null}{" "}
        {step.state === "now" && !caseData.i485ApprovalDate ? <AfterVisaNote caseData={caseData} className="mt-3" /> : null}{" "}
        {step.state === "now" && !caseData.householdRole && afterVisa(caseData)?.stage === "enter" ? <SavedFactAsk uses={["visaIssued"]} className="mt-3" /> : null}{" "}
        <InvestorConditionsNote caseData={caseData} className="mt-3" />
      </>
    );
  }
  // How long the employer can ask DOL to look at the wage again.
  if (step.key === "pwd" && caseData) return <PwdReviewNote own caseData={caseData as PwdReviewInput} today={easternDay()} className="mt-3" />;
  // An audited, denied or appealed PERM: what DOL's record shows of that step, as the case manager's page shows it.
  if (step.key === "perm" && step.state !== "done" && caseData) {
    // By the case's dates or DOL's record, as the case manager's page reads it (calculators/denialReview.ts).
    const standing = denialStanding(caseData as DenialReviewInput & DolReviewInput);
    const denial = standing === "over" || standing === "certified" ? null : standing;
    return (
      <div className="mt-3 empty:hidden">
        {denial === "balca-decided" ? <p>{`${BALCA_DECIDED}.`}</p> : null}
        <DolStepNow
          step={denial ?? (openAudit(caseData as never, easternDay()) ? "audit" : null)}
          status={dolStepStatus(caseData)}
          since={denial === "at-balca" ? valueIn(caseData, "eta9089BalcaRequestDate") : denial === "reconsidering" ? valueIn(caseData, "eta9089ReconsiderationDate") : null}
          today={easternDay()}
        />{" "}
        <PermReviewsAsk caseData={caseData} className="mt-3" />
      </div>
    );
  }
  if (step.key === "perm" && caseData) return <PermReviewsAsk caseData={caseData} className="mt-3" />;
  // An O-1 road's visa step, unless the status is changed inside the US: how long each consulate's interview wait is.
  if (step.key === "o1Visa" && step.state !== "done" && (valueOf("o1StatusPath") ?? "consular") === "consular") {
    return (
      <p className="mt-3 text-base">
        <Link href="/visa-wait-times" className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          Visa interview wait times by consulate <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
        </Link>
      </p>
    );
  }
  // A green card road's pending petition (a family road's I-130, else the I-140): when it's likely decided, by the one
  // rule the home and the timeline read.
  if (step.key === "petition" && step.state === "now" && caseData) {
    return (
      <>
        {answered ? null : <RoadStepEstimate caseData={caseData} step={caseData.caseBasis === "family" ? "i130" : "i140"} className="mt-3" />}{" "}
        <PetitionKindTime caseData={caseData} className="mt-3" dated />{" "}
        <StepWordsNote caseData={caseData} className="mt-3" />
      </>
    );
  }
  // No path picked yet: which one it is stays the person's to say, beside their other facts.
  if (step.key === "undecided" && step.state === "now") {
    return (
      <p className="mt-3 text-base">
        <KeepWhole>{`Pick the path under ${aboutHeading(caseData ?? {})}: an I-485 in the US, or a visa at a consulate.`}</KeepWhole>
      </p>
    );
  }
  if (step.key === "adjustment") {
    const code = valueOf("i485FieldOffice");
    const href = code ? officeHref(code) : null;
    const office = code ? officeByCode(code) : undefined;
    const pending = step.state === "now" && caseData;
    const denied = Boolean(caseData?.i485DenialDate) && !caseData?.i485ApprovalDate;
    // USCIS posts one office's time for family-based I-485s alone, so only a family case is offered the follow of it.
    const follow = pending && caseData.caseBasis === "family" && code && followableOffice(code) ? officeRow("I-485") : undefined;
    if (!pending && !denied && (!href || !office)) return null;
    return (
      <div className="mt-3 space-y-2">
        {denied && caseData ? <I485DeniedNote caseData={caseData} /> : null}{" "}
        {pending && !answered ? <RoadStepEstimate caseData={caseData} step="i485" /> : null}{" "}
        {pending ? <PendingFormShares caseData={caseData} forms={I485_PERMIT_FORMS} /> : null}{" "}
        {pending ? <StepWordsNote caseData={caseData} /> : null}{" "}
        {pending && !answered ? (
          <details className="group/fold border-2 border-border">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-base font-semibold gap-1.5">
              Where this comes from: USCIS, our count and people&apos;s reports
              {" "}
              <FoldCaret />
            </summary>
            <div className="p-3">
              <StepEstimatesCard caseData={caseData as never} />
            </div>
          </details>
        ) : null}{" "}
        {pending ? <PlaceStepsForCase caseData={caseData} /> : null}{" "}
        {href && office ? (
          <p className="text-base">
            <Link href={href} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
              <KeepWhole>{`I-485s at ${office.name}: USCIS's own figures`}</KeepWhole> <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
            </Link>{" "}
            {follow ? (
              <Link href={`${href}${follow.anchor}`} className="link flex min-h-11 w-fit items-center font-semibold">
                {`Email me when USCIS posts a new time for ${office.name}`}
              </Link>
            ) : null}
          </p>
        ) : null}
      </div>
    );
  }
  // Any other step nothing dates (the oath, a K-1's visa and entry): what it waits on, and the page that says so.
  return step.state === "now" && caseData ? <StepWordsNote caseData={caseData} className="mt-3" /> : null;
}

/** The person's line in the visa bulletin: open while they wait on it, and behind its own name once it's current. */
function LineHere({ folded, children }: { folded: boolean; children: ReactNode }) {
  if (!folded) return <div className="mt-3">{children}</div>;
  return (
    <Fold name="line" summary="Your line in the visa bulletin">
      <div className="pb-2 pt-1">{children}</div>
    </Fold>
  );
}

const valueIn = (c: Record<string, unknown>, field: string): string | null => (typeof c[field] === "string" ? (c[field] as string) : null);

/** "About you", or about the spouse or child whose case this is. */
function aboutHeading(c: { householdRole?: unknown }): string {
  return c.householdRole === "spouse" ? "About your spouse" : c.householdRole === "child" ? "About your child" : "About you";
}

/** The visa count reads the case's country only once the account allows that use (convex/lib/savedFactUses.ts). */
function SwitchedPausedCountNote({ caseData }: { caseData: Record<string, unknown> }) {
  const use = useSavedFactUse("visaCount");
  if (use.on) return <PausedCountNote caseData={caseData} className="mt-3" />;
  // Asked on any case through a consulate with a country saved, so the question itself says nothing about the country.
  const asks = use.ask && greenCardPathOf(caseData as GreenCardFields) === "consular" && !!(caseData.chargeabilityCountry || caseData.countryOfBirth);
  return asks ? <SavedFactAsk uses={["visaCount"]} className="mt-3" /> : null;
}

/**
 * Whether to email them when a travel proclamation adds or removes the country on this case (convex/lib/caseNotices.ts).
 * Asked on any case of their own that ends at a consulate with a country saved, so it says nothing about that country.
 */
function TravelBanNoticeAsk({ caseData }: { caseData: Record<string, unknown> }) {
  const asks = finishesAbroad(caseData) && !caseData.householdRole && !caseData.usEntryDate && !!(caseData.citizenshipCountry || caseData.countryOfBirth);
  return asks ? <SavedFactAsk uses={["travelBan"]} className="mt-3" /> : null;
}

/** The caution reads the country of citizenship only while a case may keep it (CITIZENSHIP_OPEN). */
function SwitchedTravelBanNote({
  caseData,
  citizenship,
}: {
  caseData: Parameters<typeof TravelBanNote>[0]["caseData"];
  citizenship: boolean;
}) {
  const open = useQuery(api.myRoad.travelCautionOpen, {}) === true;
  if (!open) return null;
  return <TravelBanNote caseData={citizenship ? caseData : { ...caseData, citizenshipCountry: undefined }} className="mt-3" />;
}
