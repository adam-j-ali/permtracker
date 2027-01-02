"use client";

import { useEffect, useId, useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AddByNumberFields, useAddByNumber } from "@/components/cases/AddByNumberDialog";
import { CarriedDatesLine } from "@/components/cases/CarriedDatesLine";
import { useOnboarding } from "../OnboardingProvider";
import { captureError } from "@/lib/sentry";
import { analytics } from "@/lib/analytics";
import { CaretDownIcon } from "@phosphor-icons/react";
import { forgetCarried } from "@/lib/carriedCase";
import { carriedCaseFields } from "@/lib/carriedCaseFields";
import { useCarriedDates, useCarriedRecord } from "@/hooks/useCarriedDates";
import { plainError } from "@/lib/caseWriteErrors";
import type { ImportResult } from "@/lib/import";
import { carriedList } from "@/lib/import/carriedList";
import { toImportCaseArgs } from "@/lib/import/importArgs";
import { cn } from "@/lib/utils";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { INPUT_LIMITS } from "@convex/lib/validation";

interface CreateCaseStepProps {
  onNext: () => void;
}

const QUIET_BUTTON = "inline-flex min-h-11 w-fit items-center text-base text-muted-foreground underline underline-offset-2 hover:text-foreground";

/**
 * The case manager's cases: the list they checked on the attorney page before signing up when there is one
 * (src/lib/import/carriedList.ts), else by number.
 */
export function CreateCaseStep({ onNext }: CreateCaseStepProps) {
  // A list with rows to fix waits for the import window, where they can be fixed.
  const [list] = useState(() => carriedList.read());
  const [byNumber, setByNumber] = useState(false);
  if (list && list.errors.length === 0 && !byNumber) return <AddListStep list={list} onNext={onNext} onOther={() => setByNumber(true)} />;
  return <CasesByNumber onNext={onNext} />;
}

/** The first step for someone whose list was read on the attorney page before they signed up: one press adds it. */
function AddListStep({ list, onNext, onOther }: CreateCaseStepProps & { list: ImportResult; onOther: () => void }) {
  const { setOnboardingCaseInfo, completeChecklistItem } = useOnboarding();
  const importCases = useMutation(api.cases.importCases);
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const count = list.valid.length;
  const cases = `${count} ${count === 1 ? "case" : "cases"}`;

  const add = async () => {
    setAdding(true);
    setProblem(null);
    try {
      const { importedCount } = await importCases({ cases: list.valid.map((c) => toImportCaseArgs(c as Record<string, unknown>)) });
      carriedList.drop();
      analytics.capture("cases_imported", { imported_count: importedCount, where: "onboarding" });
      setOnboardingCaseInfo({
        employerName: list.valid[0]?.employerName ?? "",
        positionTitle: list.valid[0]?.positionTitle ?? "",
        count: importedCount,
        ownList: true,
      });
      await completeChecklistItem("create_case");
      onNext();
    } catch (error) {
      captureError(error, { operation: "addCarriedList" });
      setProblem(plainError(error, "The list couldn't be added. Your list is still here, so try again in a minute."));
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="flex flex-col">
      <h2 className={SECTION_TITLE}>Add your cases</h2>{" "}
      <p className="mt-2 max-w-lg text-base text-muted-foreground">
        {`The list you checked has ${cases}. Add ${count === 1 ? "it" : "them"}, and you get an email before each date.`}
      </p>{" "}
      {problem ? (
        <p role="alert" className="mt-4 text-sm text-destructive-text">
          {problem}
        </p>
      ) : null}{" "}
      <Button onClick={() => void add()} loading={adding} loadingText="Adding..." size="lg" className="mt-6 w-full sm:w-fit">
        {`Add ${cases}`}
      </Button>{" "}
      <div className="mt-4 flex flex-wrap gap-x-6">
        <button type="button" onClick={onOther} disabled={adding} className={QUIET_BUTTON}>
          Paste case numbers instead
        </button>{" "}
        <button type="button" onClick={onNext} disabled={adding} className={QUIET_BUTTON}>
          Skip for now
        </button>
      </div>
    </div>
  );
}

/**
 * The case manager's cases, by number: paste PERM case or wage request numbers (or read them from a file), see what
 * DOL's record holds for each, and add them, so the dashboard opens full of their own cases (useAddByNumber, the case
 * list's "Add cases by number"). A case with no number yet is started by hand, folded under the paste; dates brought
 * from the public deadline calculator open that fold, since they belong to a case typed by hand.
 */
function CasesByNumber({ onNext }: CreateCaseStepProps) {
  const { setOnboardingCaseId, setOnboardingCaseInfo, completeChecklistItem } =
    useOnboarding();
  const byNumber = useAddByNumber(true, "setup");
  const handId = useId();
  const [byHand, setByHand] = useState(false);

  const [employerName, setEmployerName] = useState("");
  const [positionTitle, setPositionTitle] = useState("");
  const [beneficiaryIdentifier, setBeneficiaryIdentifier] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const createCase = useMutation(api.cases.create);
  // Dates brought from the public deadline calculator (src/lib/carriedCase.ts):
  // this first case is saved with them, and its stage then follows them.
  const { dates: carried } = useCarriedDates();
  // A case someone chose "Add to my cases" for, before signing up: its number starts in the box.
  const record = useCarriedRecord();
  const { setText } = byNumber;
  useEffect(() => {
    if (record) setText((now) => now || record.caseNumber);
  }, [record, setText]);
  const handOpen = byHand || Boolean(carried);
  const { rows, parsed, ready, reading, busy, held } = byNumber;
  const addedSome = rows?.some((r) => r.state === "added") ?? false;
  // Every number read and none to add (not listed, already held, unreadable): the next step is another number or a
  // case typed by hand, never a button that adds nothing.
  const nothingToAdd = rows !== null && !reading && ready === 0 && !addedSome;

  const addAll = async () => {
    const { added, refused, first } = await byNumber.addAll();
    if (added === 0) return;
    setOnboardingCaseInfo({
      employerName: first?.employerName ?? "",
      positionTitle: first?.positionTitle ?? "",
      count: added,
    });
    await completeChecklistItem("create_case");
    // A refused number stays on screen with its reason; the person goes on when they've read it.
    if (refused === 0) onNext();
  };

  // Nothing here is required: someone tracking their own case may know neither the employer nor the job title.
  const handleCreate = async () => {
    setErrors({});
    setIsCreating(true);
    try {
      const caseId = await createCase({
        employerName: employerName.trim() || undefined,
        positionTitle: positionTitle.trim() || undefined,
        beneficiaryIdentifier: beneficiaryIdentifier.trim() || undefined,
        // The stage follows the dates (cases.create works it out); a stage
        // picked here was never stored, so none is asked for.
        caseStatus: "pwd",
        progressStatus: "working",
        ...(carried ? carriedCaseFields(carried) : {}),
      });
      if (carried) {
        forgetCarried();
        analytics.capture("carried_case_saved", { where: "onboarding", recruitment: Boolean(carried.first) });
      }

      setOnboardingCaseId(caseId);
      setOnboardingCaseInfo({
        employerName: employerName.trim(),
        positionTitle: positionTitle.trim(),
      });

      // Auto-complete checklist item
      await completeChecklistItem("create_case");

      onNext();
    } catch (error) {
      console.error("Failed to create case:", error);
      captureError(error);
      const message = plainError(error, "The case couldn't be saved. Try again in a minute.");
      setErrors({ form: message });
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="flex flex-col">
      <h2 className={SECTION_TITLE}>Add your cases</h2>{" "}
      <p className="mt-2 max-w-lg text-base text-muted-foreground">
        <KeepWhole>
          {"Paste their DOL case numbers: PERM, wage request, H-1B LCA, H-2A or H-2B. We fill in each one from " +
            "DOL's record: the employer, the job, the dates and DOL's decision."}
        </KeepWhole>
      </p>{" "}
      <p className="mt-2 max-w-lg text-base text-muted-foreground">
        Each case belongs to the account that adds the case. A colleague can get the deadline reminders too, set on the
        case&apos;s page.
      </p>{" "}
      <div className="mt-6">
        <AddByNumberFields state={byNumber} />
      </div>{" "}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        {rows === null ? (
          <Button
            onClick={() => void byNumber.readAll()}
            disabled={parsed.numbers.length === 0 || held === undefined}
            size="lg"
            className="w-full sm:w-auto"
          >
            Read DOL&apos;s records
          </Button>
        ) : nothingToAdd ? (
          <Button onClick={() => byNumber.setRows(null)} size="lg" className="w-full sm:w-auto">
            Change the numbers
          </Button>
        ) : ready > 0 || reading || !addedSome ? (
          <>
            <Button onClick={() => void addAll()} loading={busy} loadingText="Adding..." disabled={reading || ready === 0} size="lg" className="w-full sm:w-auto">
              {reading ? "Reading DOL's records" : `Add ${ready} ${ready === 1 ? "case" : "cases"}`}
            </Button>{" "}
            <Button variant="outline" onClick={() => byNumber.setRows(null)} disabled={busy} size="lg" className="w-full sm:w-auto">
              Back
            </Button>
          </>
        ) : (
          <Button onClick={onNext} size="lg" className="w-full sm:w-auto">
            Continue
          </Button>
        )}
      </div>

      {rows === null || nothingToAdd ? (
        <div className="mt-6 border-t-2 border-border pt-2">
          <button
            type="button"
            aria-expanded={handOpen}
            aria-controls={handId}
            onClick={() => setByHand(!handOpen)}
            className="inline-flex min-h-11 items-center gap-2 text-left text-base font-semibold hover:underline"
          >
            {nothingToAdd ? "Start a case by hand instead" : "No case number yet? Start a case by hand"}
            <CaretDownIcon aria-hidden="true" weight="bold" className={"fold-caret size-4 shrink-0"} />
          </button>
          <div id={handId} hidden={!handOpen} className="mt-3 max-w-sm">
            {carried ? (
              <CarriedDatesLine dates={carried} className="mb-6 w-full border-2 border-border bg-tint p-3 text-sm">
                They&rsquo;re saved with this case.
              </CarriedDatesLine>
            ) : null}{" "}

            <div className="mb-6 space-y-4">
              {/* Employer Name */}
              <div className="space-y-1.5">
                <Label htmlFor="onb-employer" className="font-heading font-semibold text-sm">
                  Employer name{" "}
                  <span className="text-muted-foreground font-normal">(optional)</span>
                </Label>
                <Input
                  maxLength={INPUT_LIMITS.SHORT}
                  id="onb-employer"
                  data-private
                  value={employerName}
                  onChange={(e) => setEmployerName(e.target.value)}
                  placeholder="e.g. Acme Corp"
                />
              </div>

              {/* Position Title */}
              <div className="space-y-1.5">
                <Label htmlFor="onb-position" className="font-heading font-semibold text-sm">
                  Position title{" "}
                  <span className="text-muted-foreground font-normal">(optional)</span>
                </Label>
                <Input
                  maxLength={INPUT_LIMITS.SHORT}
                  id="onb-position"
                  value={positionTitle}
                  onChange={(e) => setPositionTitle(e.target.value)}
                  placeholder="e.g. Software Engineer"
                />
              </div>

              {/* Beneficiary Identifier */}
              <div className="space-y-1.5">
                <Label htmlFor="onb-beneficiary" className="font-heading font-semibold text-sm">
                  Foreign worker ID{" "}
                  <span className="text-muted-foreground font-normal">(optional)</span>
                </Label>
                <Input
                  maxLength={INPUT_LIMITS.SHORT}
                  id="onb-beneficiary"
                  data-private
                  value={beneficiaryIdentifier}
                  onChange={(e) => setBeneficiaryIdentifier(e.target.value)}
                  placeholder="e.g. initials or internal ID"
                />
                <p className="text-sm text-muted-foreground">
                  So you can tell your cases apart. A name isn&rsquo;t needed.
                </p>
              </div>

              <p className="text-sm text-muted-foreground">
                The case&rsquo;s stage follows the dates, so there&rsquo;s no stage to pick.
              </p>
            </div>

            {errors.form && (
              <p role="alert" className="text-sm text-destructive mb-4">{errors.form}</p>
            )}

            <Button
              onClick={handleCreate}
              disabled={isCreating}
              loading={isCreating}
              loadingText="Creating case..."
              size="lg"
              variant="outline"
              className="w-full"
            >
              Create case
            </Button>
          </div>
        </div>
      ) : null}{" "}

      <button
        type="button"
        onClick={onNext}
        disabled={busy}
        className={cn("mt-4", QUIET_BUTTON)}
      >
        Skip for now
      </button>
    </div>
  );
}
