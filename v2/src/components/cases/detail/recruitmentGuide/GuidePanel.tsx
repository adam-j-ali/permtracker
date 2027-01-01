"use client";

import { ArrowLeftIcon, ArrowRightIcon, XIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type FormEvent } from "react";

import type { Id } from "@convex/_generated/dataModel";
import { PWD_REVIEW_FIELDS, SUPERVISED_FIELDS } from "@convex/lib/dolReviewSteps";
import { shortDate } from "@convex/lib/months";
import { PWD_RFI_FIELDS } from "@convex/lib/perm/deadlines/pwdRfi";
import { caseRecruitmentSteps, RECRUITMENT_STEPS, stepAsOnCase, type RecruitmentStep } from "@convex/lib/perm/recruitment/steps";
import { CarriedDatesLine } from "@/components/cases/CarriedDatesLine";
import { DraftOffer } from "@/components/forms/DraftOffer";
import { ErrorSummary } from "@/components/forms/ErrorSummary";
import { askForAValue } from "@/components/forms/notYetAValue";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { CaseFormStateProvider, storedCaseValues, useCaseFormState } from "@/components/forms/useCaseFormState";
import { ExtraSteps, ProfessionalQuestion } from "@/components/forms/sections/ExtraStepsFields";
import { PwdReviewFields, PwdRfiFields, SupervisedRecruitmentFields, takesPwdReview, takesPwdRfi, takesSupervised } from "@/components/forms/sections/DolReviewFields";
import { JobStateField, JobTitleField } from "@/components/forms/sections/JobFields";
import { JobOrderDays } from "@/components/forms/sections/JobOrderDays";
import { NoticeOfFilingFields } from "@/components/forms/sections/NoticeOfFilingFields";
import { AuditDays, DenialDays, DenialLine, DolRequests, PermDay } from "@/components/forms/sections/PermFields";
import { SectionDateField } from "@/components/forms/sections/SectionDateField";
import { PwdDays, PwdNumberField, PwdWageFields } from "@/components/forms/sections/PwdFields";
import { SocCodeField } from "@/components/forms/sections/SocCodeField";
import { AdChoiceFields, NewspaperField, SundayAdDates } from "@/components/forms/sections/SundayAdsFields";
import { Fold } from "@/components/ui/fold";
import { JobDescriptionText } from "@/components/job-description/JobDescriptionText";
import { BoldPicture } from "@/components/ui/bold-picture";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ProgressStrip } from "@/components/ui/progress-strip";
import { UnsavedChangesDialog } from "@/components/ui/unsaved-changes-dialog";
import { useCarriedDates } from "@/hooks/useCarriedDates";
import { useDolReviewStepsOpen } from "@/hooks/useDolReviewStepsOpen";
import { useOfferedWageOpen } from "@/hooks/useOfferedWageOpen";
import { useOwnJobDescriptionOpen } from "@/hooks/useOwnJobDescriptionOpen";
import { usePublishBottomBar } from "@/hooks/usePublishBottomBar";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { focusField } from "@/lib/forms/focusField";
import { tileId } from "@/lib/myCase/fields";
import { PERM_AUDIT_DAYS, PERM_DENIAL_DAYS } from "@/lib/myCase/permDays";
import { PERM_SUBJECTS, permRows, type PermFacts, type PermSubject } from "@/lib/myCase/permRows";
import { recruitmentDaysOf, recruitmentStanding } from "@/lib/perm";
import { FILING_DAYS_PAGE, GUIDE_PAGES, guidePage, guidePageFor, guidePageOf, WAGE_PAGE, type GuidePage, type GuidePageKey } from "@/lib/recruitment/guide";
import { easternDay } from "@/lib/time";

import { NoticeCalendar } from "../recruitment/NoticeCalendar";
import { FilingDays } from "./FilingDays";
import { fieldAsked, openedForOneBox } from "./useGuideAddress";

/** Whether a field holds something: an empty list is as empty as a blank box. */
const holds = (value: unknown): boolean => (Array.isArray(value) ? value.length > 0 : !!value);

const PAIR = "grid grid-cols-1 gap-5 [&>*]:min-w-0 @md:grid-cols-2";

function TheJobPage() {
  const { formData, errors, onChange } = useFormSectionContext();
  const asksDescription = useOwnJobDescriptionOpen();
  return (
    <div className="space-y-5">
      <JobTitleField side="own" value={formData.positionTitle} error={errors.positionTitle} onChange={(title) => onChange("positionTitle", title)} />
      <SocCodeField side="own" positionTitle={formData.positionTitle} socCode={formData.socCode} socTitle={formData.socTitle} error={errors.socCode} onChange={onChange} />
      <JobStateField />
      <ProfessionalQuestion />
      {asksDescription || formData.jobDescription ? (
        <Fold name="job-description" summary="The job description" filled={!!formData.jobDescription}>
          <div className="mt-2 space-y-4">
            <JobDescriptionText id="jobDescription" name="jobDescription" description={formData.jobDescription ?? ""} socCode={formData.socCode} onDescriptionChange={(words) => onChange("jobDescription", words)} />
          </div>
        </Fold>
      ) : null}
    </div>
  );
}

function WageRequestPage() {
  const { formData } = useFormSectionContext();
  const offeredWageOpen = useOfferedWageOpen();
  const reviewOpen = useDolReviewStepsOpen();
  return (
    <div className="space-y-5">
      <PwdNumberField />
      <div className={PAIR}>
        <PwdDays />
      </div>
      <div>
        <Fold name="wage" summary="The wage and wage level" filled={!!formData.pwdWageLevel || !!formData.pwdWageAmount || !!formData.offeredWageAmount}>
          <div className={`mt-2 pb-3 ${PAIR}`}>
            <PwdWageFields offeredWageOpen={offeredWageOpen} />
          </div>
        </Fold>
        {takesPwdRfi(formData) ? (
          <Fold name="wage-questions" summary="If DOL asked for more information" filled={PWD_RFI_FIELDS.some((field) => formData[field])}>
            <div className={`mt-2 pb-3 ${PAIR}`}>
              <PwdRfiFields />
            </div>
          </Fold>
        ) : null}
        {takesPwdReview(formData, reviewOpen) ? (
          <Fold name="wage-review" summary="If your employer disputes the wage" filled={PWD_REVIEW_FIELDS.some((field) => formData[field])}>
            <PwdReviewFields open={reviewOpen} />
          </Fold>
        ) : null}
      </div>
    </div>
  );
}

function SundayAdsPage() {
  const { formData } = useFormSectionContext();
  return (
    <div className="space-y-5">
      <div className={PAIR}>
        <SundayAdDates />
      </div>
      <Fold name="sunday-ads-more" summary={formData.isProfessionalOccupation ? "The newspaper, a journal ad, or no Sunday paper" : "The newspaper, or no Sunday paper"}>
        <div className="mt-2">
          <NewspaperField />
          <AdChoiceFields />
        </div>
      </Fold>
    </div>
  );
}

function NoticePage() {
  const { noticeOfFilingStartDate: from, noticeOfFilingEndDate: to } = useFormSectionContext().formData;
  return (
    <div className="space-y-5">
      <div className={PAIR}>
        <NoticeOfFilingFields />
      </div>
      {from && to ? <NoticeCalendar start={from} end={to} /> : null}
    </div>
  );
}

function ExtraStepsPage() {
  return (
    <div>
      <ProfessionalQuestion />
      <ExtraSteps />
    </div>
  );
}

const PERM_FOLDS: Record<PermSubject, { fields: readonly (keyof CaseFormData)[]; Body: ComponentType }> = {
  audit: {
    fields: PERM_AUDIT_DAYS,
    Body: () => (
      <div className={PAIR}>
        <AuditDays />
      </div>
    ),
  },
  questions: { fields: ["rfiEntries"], Body: DolRequests },
  denial: {
    fields: PERM_DENIAL_DAYS,
    Body: () => (
      <div className="space-y-4">
        <DenialLine />
        <div className={PAIR}>
          <DenialDays />
        </div>
      </div>
    ),
  },
  supervised: { fields: SUPERVISED_FIELDS, Body: () => <SupervisedRecruitmentFields open={useDolReviewStepsOpen()} /> },
};

/** A filing day the recruitment days don't allow: which days say so, and the way to them, since either could be the wrong one. */
function FilingDayAgainstRecruitment({ onOpen }: { onOpen: (key: GuidePageKey) => void }) {
  const { formData, errors } = useFormSectionContext();
  const { opens, closes } = recruitmentStanding(recruitmentDaysOf(formData), easternDay());
  const filed = formData.eta9089FilingDate;
  if (!filed || !errors.eta9089FilingDate || !opens || !closes || (filed >= opens && filed <= closes)) return null;
  return (
    <p className="text-base">
      {`By your recruitment days, the PERM could be filed from ${shortDate(opens)} to ${shortDate(closes)}. If this day is right, one of those is off. `}
      <button type="button" className="link min-h-11 font-semibold" onClick={() => onOpen(FILING_DAYS_PAGE)}>
        See your recruitment days
      </button>
    </p>
  );
}

function PermPage({ onOpen }: { onOpen: (key: GuidePageKey) => void }) {
  const { formData } = useFormSectionContext();
  const reviewOpen = useDolReviewStepsOpen();
  const filed = !!formData.eta9089FilingDate;
  // A denied PERM can only be certified by a review, so its day waits until one is asked for.
  const canCertify = filed && (!formData.eta9089DenialDate || !!formData.eta9089ReconsiderationDate || !!formData.eta9089BalcaRequestDate);
  const rows = permRows(formData as PermFacts, easternDay());
  // One subject in view: each fold says what it holds, and only one that's alone opens by itself.
  const subjects = (Object.keys(PERM_FOLDS) as PermSubject[]).map((subject) => ({ subject, held: PERM_FOLDS[subject].fields.some((field) => holds(formData[field])) }));
  const alone = subjects.filter((s) => s.held).length === 1;
  return (
    <div className="space-y-5">
      <div className={PAIR}>
        <PermDay field="eta9089FilingDate" />
        {canCertify || formData.eta9089CertificationDate ? <PermDay field="eta9089CertificationDate" /> : null}
      </div>
      <FilingDayAgainstRecruitment onOpen={onOpen} />
      {formData.eta9089CertificationDate ? (
        <SectionDateField field="eta9089ExpirationDate" label="Certified until" ownHint="Your employer has to file the I-140 by this day." workedOut />
      ) : null}
      <div>
        {subjects
          .filter(({ subject, held }) => held || (subject === "supervised" ? takesSupervised(formData, reviewOpen) : filed))
          .map(({ subject, held }) => {
            const { Body } = PERM_FOLDS[subject];
            return (
              <Fold key={subject} name={subject} summary={PERM_SUBJECTS[subject].ask} said={rows.filter((row) => row.subject === subject).map((row) => row.said).join(" ") || undefined} filled={held && alone}>
                <div className="mt-2 pb-3">
                  <Body />
                </div>
              </Fold>
            );
          })}
      </div>
    </div>
  );
}

/** The case form's own part that fills in each page. The last page asks nothing: it answers. */
const PAGE_FIELDS: Record<Exclude<GuidePageKey, "filing-days">, ComponentType<{ onOpen: (key: GuidePageKey) => void }>> = {
  "the-job": TheJobPage,
  "wage-request": WageRequestPage,
  "job-order": () => (
    <div className={PAIR}>
      <JobOrderDays />
    </div>
  ),
  "sunday-ads": SundayAdsPage,
  notice: NoticePage,
  "extra-steps": ExtraStepsPage,
  perm: PermPage,
};

const chosenExtraSteps = ({ isProfessionalOccupation, additionalRecruitmentMethods }: CaseFormData) =>
  isProfessionalOccupation ? caseRecruitmentSteps({ additionalRecruitmentMethods }) : [];

/** The proof the rule names for these steps, as something to know: the employer and its law firm keep it. */
function KeptProof({ steps }: { steps: readonly RecruitmentStep[] }) {
  if (steps.length === 0) return null;
  return (
    <div className="mt-5">
      <Fold name="proof" summary="What your employer keeps as proof">
        <dl className="space-y-3 pb-3 text-base">
          {steps.map((step) => (
            <div key={step.key}>
              <dt className="font-semibold">{step.label}</dt>{" "}
              <dd>
                {step.proof} <span className="text-sm text-muted-foreground">{step.cite}</span>
              </dd>{" "}
            </div>
          ))}
        </dl>
      </Fold>
    </div>
  );
}

function PageBody({ page, onOpen }: { page: GuidePage; onOpen: (key: GuidePageKey) => void }) {
  const { formData } = useFormSectionContext();
  if (page.key === "filing-days") return <FilingDays values={formData as unknown as Record<string, unknown>} onOpen={onOpen} />;
  const Fields = PAGE_FIELDS[page.key];
  return (
    <>
      <Fields onOpen={onOpen} />
      <KeptProof
        steps={
          page.part === "extraSteps"
            ? chosenExtraSteps(formData)
            : RECRUITMENT_STEPS.filter((step) => page.proof?.includes(step.key)).map((step) => stepAsOnCase(step, formData))
        }
      />
    </>
  );
}

/** Back and forward, at the foot of every page. A part of its own: the dialog draws its inside a moment after the panel. */
function Foot({ forward, last, saving, onBack }: { forward: string; last: boolean; saving: boolean; onBack?: () => void }) {
  const bar = usePublishBottomBar<HTMLDivElement>();
  return (
    <div ref={bar} className="flex items-center gap-3 border-t-2 border-foreground px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
      {onBack ? (
        <Button type="button" variant="outline" onClick={onBack} disabled={saving}>
          <ArrowLeftIcon aria-hidden="true" weight="bold" /> Back
        </Button>
      ) : null}{" "}
      <Button type="submit" className="ml-auto" loading={saving}>
        {forward} {last ? null : <ArrowRightIcon aria-hidden="true" weight="bold" />}
      </Button>
    </div>
  );
}

/**
 * The recruitment guide's panel: one page at a time, the whole screen on a phone and the page's right side on a
 * computer. It's the case form with one subject in view (useCaseFormState), so what's typed stays while the person
 * moves between pages, each save sends only what changed, and every rule is the form's own.
 */
export function GuidePanel({
  caseId,
  caseData,
  at,
  backedOut,
  onOpen,
  onClose,
  onUnsaved,
}: {
  caseId: Id<"cases">;
  caseData: Record<string, unknown>;
  at: GuidePageKey;
  /** The browser's Back left the guide while something typed wasn't saved. */
  backedOut: boolean;
  onOpen: (key: GuidePageKey, field?: string) => void;
  onClose: () => void;
  onUnsaved: (unsaved: boolean) => void;
}) {
  const page = guidePage(at)!;
  const index = GUIDE_PAGES.indexOf(page);
  // Opened from the case page to fill in one fact, or on a page outside the run, it goes back there: only someone going
  // through the guide is led on.
  const [oneBox] = useState(openedForOneBox);
  const alone = oneBox || index < 0;
  const next = alone ? undefined : GUIDE_PAGES[index + 1];
  const before = alone ? undefined : GUIDE_PAGES[index - 1];
  const form = useRef<HTMLFormElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);

  const state = useCaseFormState({
    mode: "edit",
    side: "own",
    caseId,
    initialData: useMemo(() => storedCaseValues(caseData), [caseData]),
    onSuccess: () => (next ? onOpen(next.key) : onClose()),
    onRefused: (wrong) => {
      const here = wrong.find((field) => guidePageOf(field)?.key === at);
      if (here) focusField(here);
      else body.current?.scrollTo({ top: 0 });
    },
    savedMessage: "Saved",
    leavesOnSave: false,
  });
  const { fields, problems, draft, unsaved, save } = state;
  const { dates: carried } = useCarriedDates();

  useEffect(() => {
    onUnsaved(unsaved.isDirty);
  }, [unsaved.isDirty, onUnsaved]);
  // Closed for good: nothing is left to ask about.
  useEffect(() => () => onUnsaved(false), [onUnsaved]);

  // A page starts at the box it was opened for, or else at its top with its name read out.
  const arrive = useCallback(() => {
    const field = fieldAsked();
    if (!field || !focusField(field)) title.current?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
    arrive();
  }, [at, arrive]);

  const goToField = (field: string) => {
    const its = guidePageOf(field);
    if (!its) {
      // A day kept elsewhere on the case: out of the guide and to its own box there.
      unsaved.leave(() => {
        onClose();
        requestAnimationFrame(() => document.getElementById(tileId(field))?.focus());
      });
      return;
    }
    if (its.key === at) focusField(field);
    else onOpen(its.key, field);
  };
  // Something typed that no save would keep stays in view until it's finished or cleared.
  const turnTo = (key: GuidePageKey) => {
    if (form.current && !askForAValue(form.current)) onOpen(key);
  };

  // What's wrong on this page is said at its own box; the list is for what's wrong elsewhere.
  const wrongElsewhere = Object.fromEntries(Object.entries(fields.errors).filter(([field]) => guidePageOf(field)?.key !== at));
  const elsewhereCount = Object.keys(wrongElsewhere).length;
  const filled = page.fields.some((field) => holds(fields.formData[field]));
  const said = guidePageFor(page, fields.formData);
  const forward = unsaved.isDirty ? (next ? "Save and next" : "Save") : !next ? "Done" : filled ? "Next" : "Skip";
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (askForAValue(event.currentTarget)) return;
    if (unsaved.isDirty) return void save.submit(event);
    if (next) onOpen(next.key);
    else onClose();
  };
  const after = GUIDE_PAGES.length - 1 - index;

  return (
    <>
      <Dialog open onOpenChange={(open) => (open ? undefined : unsaved.leave(onClose))}>
        <DialogContent
          showCloseButton={false}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            arrive();
          }}
          className="inset-y-0 left-auto right-0 top-0 flex h-dvh max-h-none w-full max-w-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden border-0 p-0 data-[state=closed]:zoom-out-100 data-[state=open]:zoom-in-100 motion-reduce:animate-none sm:max-w-xl sm:border-l-2 sm:border-foreground"
        >
          <CaseFormStateProvider state={state}>
            <form ref={form} onSubmit={submit} onClickCapture={draft.touch} onKeyDownCapture={draft.touch} noValidate className="flex min-h-0 flex-1 flex-col">
              <div className="flex items-start gap-3 border-b-2 border-foreground px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
                {alone ? (
                  <span className="flex-1" />
                ) : (
                  <ProgressStrip
                    className="min-w-0 flex-1"
                    label="Recruitment"
                    share={(index + 1) / GUIDE_PAGES.length}
                    done={index / GUIDE_PAGES.length}
                    words={
                      <>
                        Recruitment <span className="font-normal text-muted-foreground">{`${index + 1} of ${GUIDE_PAGES.length}`}</span>
                      </>
                    }
                    valueText={`Page ${index + 1} of ${GUIDE_PAGES.length}${after > 0 ? `, ${after} more after this` : ""}`}
                  />
                )}{" "}
                <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => unsaved.leave(onClose)}>
                  <XIcon weight="bold" />
                </Button>
              </div>
              <div ref={body} className="@container min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
                <div className="flex items-start gap-4">
                  <BoldPicture name={page.picture} flat framed eager className="w-16 shrink-0 p-1" />{" "}
                  <div className="min-w-0">
                    <DialogTitle ref={title} tabIndex={-1} className="text-2xl outline-none">
                      <KeepWhole>{said.title}</KeepWhole>
                    </DialogTitle>{" "}
                    <DialogDescription className="mt-1 text-base text-foreground">
                      <KeepWhole>{said.about}</KeepWhole>
                    </DialogDescription>
                  </div>
                </div>{" "}
                {draft.offer ? (
                  <div className="mt-5">
                    <DraftOffer at={draft.offer.at} onTake={draft.take} onDiscard={draft.drop} />
                  </div>
                ) : null}{" "}
                {problems.shown && problems.count > 0 ? (
                  <div className="mt-5 space-y-2">
                    {elsewhereCount > 0 ? (
                      <ErrorSummary errors={wrongElsewhere} errorCount={elsewhereCount} rfeEntries={fields.formData.rfeEntries} onDismiss={() => problems.show(false)} onFieldClick={goToField} />
                    ) : null}{" "}
                    <Button type="button" variant="outline" onClick={save.undoUnsaved}>
                      Put back what was saved
                    </Button>
                  </div>
                ) : null}{" "}
                {carried && (page.key === WAGE_PAGE || page.part) ? <CarriedDatesLine dates={carried} className="mt-5 border-2 border-border bg-tint p-3 text-base" /> : null}{" "}
                <fieldset disabled={save.isSubmitting} className="mt-6 min-w-0">
                  <legend className="sr-only">{said.title}</legend>
                  <PageBody page={page} onOpen={onOpen} />
                </fieldset>
              </div>
              <Foot forward={forward} last={!next} saving={save.isSubmitting} onBack={before ? () => turnTo(before.key) : undefined} />
            </form>
          </CaseFormStateProvider>
        </DialogContent>
      </Dialog>
      <UnsavedChangesDialog
        open={unsaved.asking || backedOut}
        onStay={backedOut ? () => onOpen(at) : unsaved.cancel}
        onLeave={() => {
          draft.drop();
          // Said first: the panel goes with the address, and one left on purpose isn't kept to ask again.
          onUnsaved(false);
          if (!backedOut) unsaved.confirm();
        }}
      />
    </>
  );
}
