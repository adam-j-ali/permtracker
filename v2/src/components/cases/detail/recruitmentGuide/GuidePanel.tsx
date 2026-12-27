"use client";

import { ArrowLeftIcon, ArrowRightIcon, XIcon } from "@phosphor-icons/react";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type FormEvent } from "react";

import type { Id } from "@convex/_generated/dataModel";
import { PWD_REVIEW_FIELDS } from "@convex/lib/dolReviewSteps";
import { PWD_RFI_FIELDS } from "@convex/lib/perm/deadlines/pwdRfi";
import { DraftOffer } from "@/components/forms/DraftOffer";
import { ErrorSummary } from "@/components/forms/ErrorSummary";
import { askForAValue } from "@/components/forms/notYetAValue";
import { useFormSectionContext } from "@/components/forms/useCaseFormSection";
import { CaseFormStateProvider, storedCaseValues, useCaseFormState } from "@/components/forms/useCaseFormState";
import { ExtraSteps, ProfessionalQuestion } from "@/components/forms/sections/ExtraStepsFields";
import { PwdReviewFields, PwdRfiFields, takesPwdReview, takesPwdRfi } from "@/components/forms/sections/DolReviewFields";
import { JobStateField, JobTitleField } from "@/components/forms/sections/JobFields";
import { JobOrderDays } from "@/components/forms/sections/JobOrderDays";
import { NoticeOfFilingFields } from "@/components/forms/sections/NoticeOfFilingFields";
import { PwdDays, PwdNumberField, PwdWageFields } from "@/components/forms/sections/PwdFields";
import { SocCodeField } from "@/components/forms/sections/SocCodeField";
import { JournalAdFields, NewspaperField, SundayAdDates } from "@/components/forms/sections/SundayAdsFields";
import { Fold } from "@/components/greenCard/LaneAnswer";
import { JobDescriptionText } from "@/components/job-description/JobDescriptionText";
import { BoldPicture } from "@/components/ui/bold-picture";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ProgressStrip } from "@/components/ui/progress-strip";
import { UnsavedChangesDialog } from "@/components/ui/unsaved-changes-dialog";
import { useDolReviewStepsOpen } from "@/hooks/useDolReviewStepsOpen";
import { useOfferedWageOpen } from "@/hooks/useOfferedWageOpen";
import { useOwnJobDescriptionOpen } from "@/hooks/useOwnJobDescriptionOpen";
import { usePublishBottomBar } from "@/hooks/usePublishBottomBar";
import { focusField } from "@/lib/forms/focusField";
import { tileId } from "@/lib/myCase/fields";
import { GUIDE_PAGES, guidePageOf, type GuidePage, type GuidePageKey } from "@/lib/recruitment/guide";

import { FilingDays } from "./FilingDays";
import { fieldAsked, openedForOneBox } from "./useGuideAddress";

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
        <Fold name="job-description" summary="The job description" startOpen={!!formData.jobDescription}>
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
        <Fold name="wage" summary="The wage and its level" startOpen={!!formData.pwdWageLevel || !!formData.pwdWageAmount || !!formData.offeredWageAmount}>
          <div className={`mt-2 pb-3 ${PAIR}`}>
            <PwdWageFields offeredWageOpen={offeredWageOpen} />
          </div>
        </Fold>
        {takesPwdRfi(formData) ? (
          <Fold name="wage-questions" summary="If DOL asked for more information" startOpen={PWD_RFI_FIELDS.some((field) => formData[field])}>
            <div className={`mt-2 pb-3 ${PAIR}`}>
              <PwdRfiFields />
            </div>
          </Fold>
        ) : null}
        {takesPwdReview(formData, reviewOpen) ? (
          <Fold name="wage-review" summary="If your employer disputes the wage" startOpen={PWD_REVIEW_FIELDS.some((field) => formData[field])}>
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
      <Fold name="sunday-ads-more" summary={formData.isProfessionalOccupation ? "The newspaper, or a journal ad" : "The newspaper"}>
        <div className="mt-2">
          <NewspaperField />
          <JournalAdFields />
        </div>
      </Fold>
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

/** The case form's own part that fills in each page. The last page asks nothing: it answers. */
const PAGE_FIELDS: Record<Exclude<GuidePageKey, "filing-days">, ComponentType> = {
  "the-job": TheJobPage,
  "wage-request": WageRequestPage,
  "job-order": () => (
    <div className={PAIR}>
      <JobOrderDays />
    </div>
  ),
  "sunday-ads": SundayAdsPage,
  notice: () => (
    <div className={PAIR}>
      <NoticeOfFilingFields />
    </div>
  ),
  "extra-steps": ExtraStepsPage,
};

function PageBody({ page, onOpen }: { page: GuidePage; onOpen: (key: GuidePageKey) => void }) {
  const { formData } = useFormSectionContext();
  if (page.key === "filing-days") return <FilingDays values={formData as unknown as Record<string, unknown>} onOpen={onOpen} />;
  const Fields = PAGE_FIELDS[page.key];
  return <Fields />;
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

/** Whether a field holds something: an empty list is as empty as a blank box. */
const holds = (value: unknown): boolean => (Array.isArray(value) ? value.length > 0 : !!value);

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
  const index = GUIDE_PAGES.findIndex((p) => p.key === at);
  const page = GUIDE_PAGES[index]!;
  // Opened from the case page to fill in one fact, it goes back there: only someone going through the guide is led on.
  const [oneBox] = useState(openedForOneBox);
  const next = oneBox ? undefined : GUIDE_PAGES[index + 1];
  const before = oneBox ? undefined : GUIDE_PAGES[index - 1];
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
                {oneBox ? (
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
                      <KeepWhole>{page.title}</KeepWhole>
                    </DialogTitle>{" "}
                    <DialogDescription className="mt-1 text-base text-foreground">
                      <KeepWhole>{page.about}</KeepWhole>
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
                <fieldset disabled={save.isSubmitting} className="mt-6 min-w-0">
                  <legend className="sr-only">{page.title}</legend>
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
