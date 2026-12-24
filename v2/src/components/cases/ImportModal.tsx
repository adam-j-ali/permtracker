/**
 * ImportModal Component
 * Modal dialog for importing cases from a JSON file or a spreadsheet saved as CSV.
 *
 * Features:
 * - Drag & drop file upload
 * - JSON and CSV file validation (a CSV's headers are matched to case fields)
 * - Preview table with inline editing
 * - Validation error highlighting
 * - Auto-detect format (v2, v1, perm-tracker-new, Firebase)
 * - Legacy format detection and conversion warning
 * - Missing beneficiary notification with count
 * - Expandable conversion notes
 * - Duplicate detection with resolution UI
 * - Import button with loading state
 */

"use client";

import { shownWorker } from "@convex/lib/caseLabel";
import { useState, useCallback } from "react";
import { CaretDownIcon, CaretUpIcon, CheckIcon, CircleNotchIcon, InfoIcon, PencilIcon, UserMinusIcon as UserX, WarningIcon as AlertTriangle, WarningCircleIcon as AlertCircle, XIcon } from "@phosphor-icons/react/ssr";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IMPORT_DATE_LABELS, parseCaseImportFile, type ImportResult as ParseResult, BENEFICIARY_PLACEHOLDER } from "@/lib/import";
import type { CaseCardData } from "@convex/lib/caseListTypes";
import { BoldPicture } from "@/components/ui/bold-picture";
import { cn } from "@/lib/utils";
import { formatDeadlineDate } from "@/components/cases/case-card.utils";
import { CaseStageBadge } from "@/components/status/case-stage-badge";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import { toast } from "@/lib/toast";
import { captureError } from "@/lib/sentry";
import { KeepWhole } from "@/components/ui/keep-whole";
import { plainError } from "@/lib/caseWriteErrors";
import { CharLimit } from "@/components/ui/char-limit";
import { INPUT_LIMITS } from "@convex/lib/validation";
import { CASE_STATUS_LABELS, formatProgressStatus } from "@convex/lib/notificationHelpers";
import { CASE_STATUSES, PROGRESS_STATUSES } from "@/lib/perm";
import { DateInput, isValidDateString } from "@/components/forms/DateInput";
import { editableRow, otherDates, rowDateFields, saveRowEdit } from "@/lib/import/rowEdit";
import { FoldCaret } from "@/components/data/Fold";

// ============================================================================
// TYPES
// ============================================================================

interface Duplicate {
  index: number;
  employerName: string;
  beneficiaryIdentifier: string;
  existingCaseId: string;
}

type Resolution = "skip" | "replace";

// Validation warning returned from import mutation
interface ImportValidationWarning {
  caseIndex: number;
  employerName: string;
  beneficiaryIdentifier: string;
  errors: Array<{ ruleId: string; message: string }>;
}

// Result returned from import mutation
interface ImportResult {
  importedCount: number;
  replacedCount: number;
  skippedCount: number;
  validationWarnings: ImportValidationWarning[];
}

interface ImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: (
    cases: Partial<CaseCardData>[],
    resolutions?: Record<string, Resolution>
  ) => Promise<ImportResult>;
  checkDuplicates?: (
    cases: Array<{ employerName: string; beneficiaryIdentifier: string }>
  ) => Promise<{ duplicates: Duplicate[] }>;
}

// Every stage and progress status a case can hold, so a row opens on its own.
const CASE_STATUS_OPTIONS = CASE_STATUSES.map((value) => ({ value, label: CASE_STATUS_LABELS[value] }));
const PROGRESS_STATUS_OPTIONS = PROGRESS_STATUSES.map((value) => ({ value, label: formatProgressStatus(value) }));

// ============================================================================
// COMPONENT
// ============================================================================

export function ImportModal({
  open,
  onOpenChange,
  onImport,
  checkDuplicates,
}: ImportModalProps) {
  // File upload state
  const [isDragging, setIsDragging] = useState(false);
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [isParsing, setIsParsing] = useState(false);

  // Duplicate resolution state
  const [duplicates, setDuplicates] = useState<Duplicate[]>([]);
  const [resolutions, setResolutions] = useState<Record<string, Resolution>>({});
  const [showDuplicateStep, setShowDuplicateStep] = useState(false);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);

  // Import state
  const [isImporting, setIsImporting] = useState(false);

  // Post-import validation warnings state
  const [showSuccessStep, setShowSuccessStep] = useState(false);
  const [importSummary, setImportSummary] = useState<ImportResult | null>(null);

  // Expandable warnings state
  const [showAllWarnings, setShowAllWarnings] = useState(false);

  // Cases display state
  const [showAllCases, setShowAllCases] = useState(false);

  // Inline editing state
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingCase, setEditingCase] = useState<Partial<CaseCardData> | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  // The dates the open row offers, fixed when it opens so clearing one doesn't take its box away.
  const [editingDates, setEditingDates] = useState<{ field: string; label: string }[]>([]);
  // What the file held for a date that couldn't be read, by field, for one row.
  const unreadIn = (index: number) => parseResult?.unreadableDates?.filter((u) => u.index === index) ?? [];
  const unreadHere = editingIndex === null ? [] : unreadIn(editingIndex);
  const badDate = editingDates.find(({ field }) => {
    const v = (editingCase as Record<string, unknown> | null)?.[field];
    return typeof v === "string" && v !== "" && !isValidDateString(v);
  });

  // ============================================================================
  // FILE HANDLERS
  // ============================================================================

  const handleFileSelect = useCallback(async (file: File) => {
    if (!/\.(json|csv)$/i.test(file.name)) {
      // Said out loud: a dropped file that does nothing reads as a broken import.
      toast.error("That file can't be imported. Choose a .json file or a spreadsheet saved as .csv.");
      return;
    }

    setIsParsing(true);
    setDuplicates([]);
    setResolutions({});
    setShowDuplicateStep(false);
    setShowAllWarnings(false);
    setShowAllCases(false);
    setEditingIndex(null);
    setEditingCase(null);

    try {
      const result = await parseCaseImportFile(file);
      setParseResult(result);
    } catch (error) {
      console.error("[ImportModal] Failed to parse file:", error);
      captureError(error, { operation: "parseImportFile" });
      const message = error instanceof Error ? error.message : "Unknown error parsing file";
      toast.error(`Couldn’t read the file: ${message}`);
      setParseResult(null);
    } finally {
      setIsParsing(false);
    }
  }, []);

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setIsDragging(false);

      const file = e.dataTransfer.files[0];
      if (file) {
        handleFileSelect(file);
      }
    },
    [handleFileSelect]
  );

  const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragging(false);
  }, []);

  // ============================================================================
  // INLINE EDITING HANDLERS
  // ============================================================================

  const handleStartEdit = useCallback(
    (index: number) => {
      if (!parseResult) return;
      const caseData = parseResult.valid[index];
      if (!caseData) return;
      setEditingIndex(index);
      const row = editableRow(caseData as Record<string, unknown>);
      setEditingDates(rowDateFields(row, parseResult.unreadableDates?.filter((u) => u.index === index).map((u) => u.field)));
      setEditingCase(row as Partial<CaseCardData>);
    },
    [parseResult]
  );

  const handleCancelEdit = useCallback(() => {
    setEditingIndex(null);
    setEditingCase(null);
  }, []);

  const handleSaveEdit = useCallback(() => {
    if (editingIndex === null || !editingCase || !parseResult) return;

    setIsSavingEdit(true);

    // Simulate a brief delay for UX feedback
    setTimeout(() => {
      // Update the case in the import result
      setParseResult(saveRowEdit(parseResult, editingIndex, editingCase as Record<string, unknown>));

      setEditingIndex(null);
      setEditingCase(null);
      setIsSavingEdit(false);

      toast.success("Case updated");
    }, 300);
  }, [editingIndex, editingCase, parseResult]);

  const handleEditFieldChange = useCallback(
    (field: string, value: string) => {
      if (!editingCase) return;
      setEditingCase((prev) => (prev ? { ...prev, [field]: value } : null));
    },
    [editingCase]
  );

  // ============================================================================
  // DUPLICATE RESOLUTION HANDLERS
  // ============================================================================

  const handleResolutionChange = useCallback(
    (index: number, resolution: Resolution) => {
      setResolutions((prev) => ({
        ...prev,
        [String(index)]: resolution,
      }));
    },
    []
  );

  const handleApplyToAll = useCallback(
    (resolution: Resolution) => {
      const newResolutions: Record<string, Resolution> = {};
      for (const dup of duplicates) {
        newResolutions[String(dup.index)] = resolution;
      }
      setResolutions(newResolutions);
    },
    [duplicates]
  );

  // ============================================================================
  // IMPORT HANDLERS
  // ============================================================================

  const handleCheckDuplicatesAndImport = async () => {
    if (!parseResult || parseResult.errors.length > 0) {
      return;
    }

    // Check for duplicates if function is provided
    if (checkDuplicates) {
      setIsCheckingDuplicates(true);
      try {
        const casesToCheck = parseResult.valid.map((c) => ({
          employerName: c.employerName!,
          beneficiaryIdentifier: c.beneficiaryIdentifier!,
        }));
        const result = await checkDuplicates(casesToCheck);

        if (result.duplicates.length > 0) {
          setDuplicates(result.duplicates);
          // Set default resolution to "skip" for all duplicates
          const defaultResolutions: Record<string, Resolution> = {};
          for (const dup of result.duplicates) {
            defaultResolutions[String(dup.index)] = "skip";
          }
          setResolutions(defaultResolutions);
          setShowDuplicateStep(true);
          return;
        }
      } finally {
        setIsCheckingDuplicates(false);
      }
    }

    // No duplicates, proceed with import
    await handleFinalImport();
  };

  const handleFinalImport = async () => {
    if (!parseResult) return;

    setIsImporting(true);
    try {
      const result = await onImport(parseResult.valid, resolutions);

      // If there are validation warnings, show success step to display them
      if (result.validationWarnings && result.validationWarnings.length > 0) {
        setImportSummary(result);
        setShowDuplicateStep(false);
        setShowSuccessStep(true);
      } else {
        // No warnings, close immediately
        handleCancel();
      }
    } catch (error) {
      console.error("[ImportModal] Import failed:", error);
      captureError(error, { operation: "importCases" });
      toast.error(plainError(error, "The import didn't go through, and nothing was added. Try again in a minute."));
      // Keep modal open for retry - do NOT call handleCancel()
    } finally {
      setIsImporting(false);
    }
  };

  const handleBackToPreview = useCallback(() => {
    setShowDuplicateStep(false);
    setDuplicates([]);
    setResolutions({});
  }, []);

  const resetState = useCallback(() => {
    setParseResult(null);
    setDuplicates([]);
    setResolutions({});
    setShowDuplicateStep(false);
    setShowSuccessStep(false);
    setImportSummary(null);
    setShowAllWarnings(false);
    setShowAllCases(false);
    setEditingIndex(null);
    setEditingCase(null);
  }, []);

  const handleCancel = useCallback(() => {
    onOpenChange(false);
    resetState();
  }, [onOpenChange, resetState]);

  // Handle modal close from any source (clicking outside, escape key, etc.)
  const handleOpenChange = useCallback(
    (newOpen: boolean) => {
      onOpenChange(newOpen);
      if (!newOpen) {
        resetState();
      }
    },
    [onOpenChange, resetState]
  );

  // ============================================================================
  // HELPERS
  // ============================================================================

  const getFormatBadge = () => {
    if (!parseResult) return null;
    const formatLabels: Record<string, { label: string; color: string }> = {
      v2: {
        label: "v2",
        color: "text-foreground",
      },
      v1: {
        label: "v1 (Legacy)",
        color: "bg-muted text-muted-foreground",
      },
      "perm-tracker-new": {
        label: "Firebase",
        color: "bg-tint text-foreground",
      },
      "firebase-object": {
        label: "Firebase (Object)",
        color: "bg-tint text-foreground",
      },
      csv: {
        label: "Spreadsheet (CSV)",
        color: "text-foreground",
      },
      unknown: {
        label: "Unknown",
        color: "bg-muted text-muted-foreground",
      },
    };
    const format = formatLabels[parseResult.detectedFormat] ?? formatLabels.unknown;
    // Extracted to local variable (React Compiler disabled; kept for SWC safety)
    const formatColor = format?.color ?? "bg-muted text-muted-foreground";
    const formatLabel = format?.label ?? "Unknown";
    return (
      <span
        className={cn("px-2 py-1 text-sm font-medium", formatColor)}
      >
        {formatLabel}
      </span>
    );
  };

  const getRowError = (rowIndex: number) => {
    return parseResult?.errors.find((err) => err.row === rowIndex);
  };

  const getResolutionSummary = () => {
    let skipCount = 0;
    let replaceCount = 0;
    for (const resolution of Object.values(resolutions)) {
      if (resolution === "skip") skipCount++;
      else if (resolution === "replace") replaceCount++;
    }
    return { skipCount, replaceCount };
  };

  // ============================================================================
  // RENDER
  // ============================================================================

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="!max-w-4xl w-[95vw] max-h-[90vh] overflow-y-auto grid-cols-1 [&>*]:min-w-0">
        <DialogHeader>
          <DialogTitle>
            {showSuccessStep
              ? "Import complete"
              : showDuplicateStep
                ? "Resolve duplicates"
                : "Import cases"}
          </DialogTitle>
          <DialogDescription>
            {showSuccessStep
              ? "Your cases are imported. Check anything listed below."
              : showDuplicateStep
                ? "Choose how to handle duplicate cases found in your import."
                : "Upload a JSON file, or a spreadsheet saved as CSV, to import cases."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* STEP 1: File Upload & Preview */}
          {!showDuplicateStep && !showSuccessStep && (
            <>
              {/* File Dropzone */}
              <div
                className={cn(
                  "relative border-2 border-dashed p-8 text-center transition-colors duration-150",
                  isDragging
                    ? "border-primary bg-tint"
                    : "border-muted-foreground/30 hover:border-muted-foreground/50 hover:bg-muted/30",
                  isParsing && "opacity-70 pointer-events-none"
                )}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
              >
                <input
                  type="file"
                  accept=".json,.csv,text/csv,application/json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileSelect(file);
                    // Reset input so same file can be re-selected
                    e.target.value = "";
                  }}
                  className="absolute inset-0 w-full min-w-0 h-full opacity-0 cursor-pointer"
                  aria-label="Select file"
                  disabled={isParsing}
                />

                {isParsing ? (
                  <div className="py-4">
                    <CircleNotchIcon className="mx-auto h-12 w-12 mb-4 text-primary animate-spin" />
                    <p className="text-lg font-medium mb-2">Parsing file...</p>{" "}
                    <p className="text-sm text-muted-foreground">Checking your cases</p>
                  </div>
                ) : (
                  <>
                    <BoldPicture name="folder" framed eager className="mx-auto mb-4 w-32" />
                    <p className="text-lg font-medium mb-2">Drag & drop a JSON or CSV file here</p>{" "}
                    <p className="text-sm text-muted-foreground">or click to browse</p>{" "}
                    <p className="text-sm text-muted-foreground mt-2">A spreadsheet works too: save it as CSV from Excel, Google Sheets or Numbers.</p>
                  </>
                )}
              </div>{" "}
              <p className="text-sm text-muted-foreground">
                Starting a sheet?{" "}
                <a href="/templates/perm-case-import-template.csv" download className="link">
                  Download the template
                </a>{" "}
                with a column for every date the app reads.
              </p>

              {/* Format Detection & Warnings */}
              {parseResult && (
                <div className="space-y-3">
                  {/* Format Detection Badge */}
                  <div className="flex items-center gap-3 p-3 bg-tint/30 border-2 border-border">
                    <span className="text-sm font-medium text-muted-foreground">Detected Format:</span>
                    {getFormatBadge()}
                    {parseResult.isLegacyFormat && (
                      <span className="text-sm text-data-warn-ink">
                        (updated to the new format)
                      </span>
                    )}
                  </div>

                  {/* Legacy Format Warning */}
                  {parseResult.isLegacyFormat && (
                    <div className="flex items-start gap-3 p-4 border-2 border-data-warn bg-data-warn/8">
                      <InfoIcon className="h-5 w-5 text-data-warn-ink flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-data-warn-ink">
                          This file is in an older format
                        </p>{" "}
                        <p className="text-sm text-data-warn-ink mt-1">
                          It came from an older version of the app. We’ll rename its fields for
                          you.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Foreign Worker Warning Banner */}
                  {parseResult.casesNeedingBeneficiary > 0 && (
                    <div className="flex items-start gap-3 p-4 border-2 border-data-warn bg-data-warn/8">
                      <UserX className="h-5 w-5 text-data-warn-ink flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium text-data-warn-ink">
                          {parseResult.casesNeedingBeneficiary} case
                          {parseResult.casesNeedingBeneficiary !== 1 ? "s need" : " needs"} foreign worker info
                        </p>{" "}
                        <p className="text-sm text-data-warn-ink mt-1">
                          These cases came from an older file with no foreign worker ID. We’ve
                          marked them{" "}
                          <code className="bg-data-warn/8 px-1 font-mono text-sm">
                            {shownWorker(BENEFICIARY_PLACEHOLDER)}
                          </code>{" "}
                          so add each ID after the import.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* ETA 9089 expirations filled in: named before anything is saved */}
                  {parseResult.filledExpirations.length > 0 && (() => {
                    const filled = parseResult.filledExpirations;
                    const passed = filled.filter((f) => f.alreadyPassed);
                    return (
                      <div className="border-2 border-data-warn bg-data-warn/8 p-4 space-y-3" data-testid="filled-expirations">
                        <div className="flex items-start gap-3">
                          <InfoIcon className="h-5 w-5 text-data-warn-ink flex-shrink-0 mt-0.5" aria-hidden="true" />
                          <div>
                            <p className="font-medium text-data-warn-ink">
                              ETA 9089 expiration filled in for {filled.length} case{filled.length !== 1 ? "s" : ""}
                            </p>{" "}
                            <p className="text-sm text-data-warn-ink mt-1">
                              {filled.length !== 1 ? "These have" : "This has"} a certification date but no expiration date. Each gets the
                              certification date plus 179 days, the date DOL prints. Change any of them after import if the certification
                              shows a different date.
                            </p>
                          </div>
                        </div>
                        <ul className="space-y-1 text-sm text-foreground pl-8">
                          {filled.slice(0, 8).map((f) => (
                            <li key={f.row} className="flex flex-wrap gap-x-2">
                              <span className="font-medium" data-private>{f.employerName || `Row ${f.row + 1}`}</span>{" "}
                              <span className="text-muted-foreground">expires {formatDeadlineDate(f.expirationDate)}</span>
                              {f.alreadyPassed && <span className="font-bold text-destructive-text">already passed</span>}
                            </li>
                          ))}
                        </ul>{" "}
                        {filled.length > 8 && (
                          <details className="group/fold pl-8 text-sm text-foreground">
                            <summary className="flex min-h-11 cursor-pointer items-center text-muted-foreground gap-1.5">and {filled.length - 8} more{" "}<FoldCaret /></summary>{" "}
                            <ul className="space-y-1">
                              {filled.slice(8).map((f) => (
                                <li key={f.row} className="flex flex-wrap gap-x-2">
                                  <span className="font-medium" data-private>{f.employerName || `Row ${f.row + 1}`}</span>{" "}
                                  <span className="text-muted-foreground">expires {formatDeadlineDate(f.expirationDate)}</span>{" "}
                                  {f.alreadyPassed && <span className="font-bold text-destructive-text">already passed</span>}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                        {passed.length > 0 && (
                          <div className="flex items-start gap-3 border-2 border-destructive bg-destructive/8 p-3" role="alert">
                            <AlertTriangle className="h-5 w-5 text-destructive-text flex-shrink-0 mt-0.5" aria-hidden="true" />
                            <p className="text-sm text-destructive-text">
                              {passed.length === 1 ? "One of these dates has" : `${passed.length} of these dates have`}<KeepWhole>{" already passed with no I-140 filing recorded. If deadline enforcement is on in Settings,"}</KeepWhole>{" "}
                              {passed.length === 1 ? "that case" : "those cases"}<KeepWhole>{" will be closed automatically. Add the I-140 filing date first if one was filed."}</KeepWhole>
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Conversion Warnings (Status mappings, etc.) */}
                  {parseResult.warnings.length > 0 && (
                    <div className="border-border border">
                      {/* Header - always clickable */}
                      <div
                        className={cn(
                          "flex items-center justify-between p-3 bg-muted/50",
                          "cursor-pointer select-none",
                          "hover:bg-muted transition-colors duration-150"
                        )}
                        onClick={() => setShowAllWarnings(!showAllWarnings)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            setShowAllWarnings(!showAllWarnings);
                          }
                        }}
                      >
                        <div className="flex items-center gap-2">
                          <InfoIcon className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm font-medium">
                            {parseResult.warnings.length} conversion note
                            {parseResult.warnings.length !== 1 ? "s" : ""}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <span className="text-sm">{showAllWarnings ? "Collapse" : "Expand"}</span>
                          {showAllWarnings ? (
                            <CaretUpIcon className="h-4 w-4" />
                          ) : (
                            <CaretDownIcon className="h-4 w-4" />
                          )}
                        </div>
                      </div>

                      {/* Preview when collapsed - shows first 3 items */}
                      {!showAllWarnings && (
                        <div className="border-t border-border p-3 space-y-2">
                          {parseResult.warnings.slice(0, 3).map((warning, idx) => (
                            <div
                              key={idx}
                              className={cn(
                                "flex items-start gap-2 p-2 text-sm",
                                "bg-muted/30"
                              )}
                            >
                              <span className="text-muted-foreground font-mono shrink-0 min-w-[80px]" data-private>
                                {warning.employerName
                                  ? `"${warning.employerName.slice(0, 12)}${warning.employerName.length > 12 ? "…" : ""}"`
                                  : warning.row < 0 ? "File" : `Row ${warning.row + 1}`}
                                :
                              </span>{" "}
                              <span className="text-foreground">{warning.message}</span>
                            </div>
                          ))}
                          {parseResult.warnings.length > 3 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowAllWarnings(true);
                              }}
                              className={cn(
                                "w-full py-2 text-sm font-medium",
                                "bg-muted hover:bg-muted/80 text-muted-foreground hover:text-foreground",
                                "transition-colors duration-150",
                                "focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2"
                              )}
                            >
                              + {parseResult.warnings.length - 3} more note
                              {parseResult.warnings.length - 3 !== 1 ? "s" : ""}
                            </button>
                          )}
                        </div>
                      )}

                      {/* Expanded view - scrollable */}
                      {showAllWarnings && (
                        <div className="border-t border-border p-3 max-h-60 overflow-y-auto scrollbar-thin scrollbar-thumb-muted-foreground/20 scrollbar-track-transparent">
                          <ul className="space-y-2">
                            {parseResult.warnings.map((warning, idx) => (
                              <li
                                key={idx}
                                className={cn(
                                  "flex items-start gap-2 p-2 text-sm",
                                  "bg-muted/30 hover:bg-muted/60 transition-colors duration-150"
                                )}
                              >
                                <span className="text-muted-foreground font-mono shrink-0 min-w-[80px]" data-private>
                                  {warning.employerName
                                    ? `"${warning.employerName.slice(0, 12)}${warning.employerName.length > 12 ? "…" : ""}"`
                                    : warning.row < 0 ? "File" : `Row ${warning.row + 1}`}
                                  :
                                </span>{" "}
                                <span className="text-foreground">{warning.message}</span>
                                {warning.originalValue && !warning.message.endsWith("isn't a date") && (
                                  <span className="text-muted-foreground ml-auto shrink-0">
                                    (was: &ldquo;{warning.originalValue}&rdquo;)
                                  </span>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Preview Table */}
              {parseResult && (
                <>
                  {/* Summary */}
                  <div className="flex items-center justify-between p-4 bg-tint/50 border-2 border-border">
                    <div className="flex items-center gap-4">
                      <span className="font-medium">
                        {parseResult.valid.length} case{parseResult.valid.length !== 1 ? "s" : ""} ready to
                        import
                      </span>
                      {parseResult.errors.length > 0 && (
                        <span className="text-destructive font-medium">
                          {parseResult.errors.length} error
                          {parseResult.errors.length !== 1 ? "s" : ""}
                        </span>
                      )}
                    </div>
                    <span className="text-sm text-muted-foreground">Click a row to edit</span>
                  </div>

                  {/* Table with scrollable container */}
                  <div className="border-border border">
                    <div
                      className={cn(
                        "relative overflow-x-auto overscroll-x-none",
                        showAllCases && "max-h-80 overflow-y-auto scrollbar-thin scrollbar-thumb-muted-foreground/20 scrollbar-track-transparent"
                      )}
                    >
                      <table className="w-full min-w-[700px]">
                        <thead className="sticky top-0 z-10">
                          <tr className="border-b-2 border-border bg-muted">
                            <th className="px-3 py-3 text-left text-sm font-semibold w-[25%]">Employer</th>
                            <th className="px-3 py-3 text-left text-sm font-semibold w-[25%]">Foreign worker</th>
                            <th className="px-3 py-3 text-left text-sm font-semibold w-[35%]">Stage</th>
                            <th className="px-3 py-3 text-left text-sm font-semibold w-[15%]">Date</th>
                          </tr>
                        </thead>
                        <tbody>
                          {(() => {
                            const allRows = [...parseResult.valid, ...parseResult.errors.map((err) => ({ row: err.row }))];
                            const rowsToShow = showAllCases ? allRows : allRows.slice(0, 10);

                            return rowsToShow.map((item, index) => {
                              const error = getRowError(index);
                              const caseData = "employerName" in item ? item : null;
                              const isError = error !== undefined;
                              const isEditing = editingIndex === index;

                              return (
                                <tr
                                  key={index}
                                  className={cn(
                                    "group border-b border-border transition-colors duration-150",
                                    isError && "bg-data-bad/10 border-data-bad",
                                    isEditing && "bg-tint ring-1 ring-primary",
                                    !isError &&
                                      !isEditing &&
                                      "hover:bg-accent dark:hover:bg-accent cursor-pointer hover:shadow-hard-sm"
                                  )}
                                  onClick={() => !isError && !isEditing && handleStartEdit(index)}
                                  role={!isError && !isEditing ? "button" : undefined}
                                  tabIndex={!isError && !isEditing ? 0 : undefined}
                                  onKeyDown={(e) => {
                                    if (!isError && !isEditing && (e.key === "Enter" || e.key === " ")) {
                                      handleStartEdit(index);
                                    }
                                  }}
                                >
                                  <td
                                    className="px-3 py-3 text-sm truncate max-w-[150px]"
                                    title={caseData?.employerName}
                                    data-private
                                  >
                                    {caseData?.employerName || (
                                      <span className="text-muted-foreground italic">-</span>
                                    )}{" "}
                                    {caseData && unreadIn(index).map((u) => (
                                      <span key={u.field} className="block whitespace-normal text-destructive-text">
                                        {`${IMPORT_DATE_LABELS[u.field] ?? u.field}: ${u.value} isn't a date`}{" "}
                                      </span>
                                    ))}
                                  {" "}</td>
                                  <td
                                    className="px-3 py-3 text-sm truncate max-w-[150px]"
                                    title={shownWorker(caseData?.beneficiaryIdentifier)}
                                    data-private
                                  >
                                    {caseData?.beneficiaryIdentifier === BENEFICIARY_PLACEHOLDER ? (
                                      <span className="inline-flex items-center gap-1 text-data-warn-ink font-medium">
                                        <UserX className="h-3 w-3" />
                                        <span className="font-mono text-sm bg-data-warn/8 px-1">
                                          {shownWorker(BENEFICIARY_PLACEHOLDER)}
                                        </span>
                                      </span>
                                    ) : caseData?.beneficiaryIdentifier ? (
                                      caseData.beneficiaryIdentifier
                                    ) : (
                                      <span className="text-muted-foreground italic">-</span>
                                    )}
                                  {" "}</td>
                                  <td className="px-3 py-3 text-sm">
                                    {caseData?.caseStatus ? (
                                      <div className="flex flex-wrap items-center gap-1">
                                        <CaseStageBadge stage={caseData.caseStatus} />
                                        {caseData.progressStatus && (
                                          <ProgressStatusBadge status={caseData.progressStatus} />
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-muted-foreground">Set from its dates</span>
                                    )}
                                  {" "}</td>
                                  <td className="px-3 py-3 text-sm">
                                    <div className="flex items-center justify-between gap-2">
                                      <span>
                                        {caseData?.dates?.pwdFiled ||
                                        (caseData as Record<string, unknown>)?.pwdFilingDate ? (
                                          <span className="mono text-sm whitespace-nowrap">
                                            {caseData?.dates?.pwdFiled ||
                                              String((caseData as Record<string, unknown>)?.pwdFilingDate || "")}
                                          </span>
                                        ) : (
                                          <span className="text-muted-foreground italic">-</span>
                                        )}
                                      </span>
                                      {!isError && !isEditing && (
                                        <PencilIcon className="h-3 w-3 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity duration-150 flex-shrink-0" />
                                      )}
                                    </div>
                                  {" "}</td>
                                </tr>
                              );
                            });
                          })()}
                        </tbody>
                      </table>
                    </div>

                    {/* Show all / Collapse toggle */}
                    {(parseResult.valid.length + parseResult.errors.length) > 10 && (
                      <button
                        type="button"
                        onClick={() => setShowAllCases(!showAllCases)}
                        className={cn(
                          "w-full px-4 py-3 bg-muted border-t-2 border-border text-sm",
                          "flex items-center justify-center gap-2",
                          "hover:bg-muted/80 transition-colors duration-150",
                          "focus:outline-none focus:ring-2 focus:ring-primary focus:ring-inset"
                        )}
                      >
                        {showAllCases ? (
                          <>
                            <CaretUpIcon className="h-4 w-4" />
                            <span>Show less</span>
                          </>
                        ) : (
                          <>
                            <CaretDownIcon className="h-4 w-4" />
                            <span>
                              Show all {parseResult.valid.length + parseResult.errors.length} cases
                            </span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {/* Inline Edit Panel */}
                  {editingIndex !== null && editingCase && (
                    <div className="border-l-8 border-primary bg-tint p-4 space-y-4 border-2">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-sm">
                          Editing Row {editingIndex + 1}:{" "}
                          <span className="font-normal text-muted-foreground" data-private>
                            {editingCase.employerName || "Untitled case"}
                          </span>
                        </h4>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="-my-1.5 -mr-1.5 size-11 md:size-11"
                          onClick={handleCancelEdit}
                          disabled={isSavingEdit}
                          aria-label="Stop editing this row"
                        >
                          <XIcon className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>

                      <div className="grid [&>*]:min-w-0 grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Employer Name */}
                        <div className="space-y-2">
                          <Label htmlFor="edit-employer" className="text-sm font-medium">
                            Employer name
                          </Label>
                          <CharLimit max={INPUT_LIMITS.SHORT}>
                            <Input
                              id="edit-employer"
                              data-private
                              placeholder="The employer's name…"
                              value={editingCase.employerName || ""}
                              onChange={(e) => handleEditFieldChange("employerName", e.target.value)}
                              disabled={isSavingEdit}
                              className="h-9"
                            />
                          </CharLimit>
                        </div>

                        {/* Foreign Worker ID */}
                        <div className="space-y-2">
                          <Label htmlFor="edit-beneficiary" className="text-sm font-medium">
                            Foreign worker ID
                          </Label>
                          <CharLimit max={INPUT_LIMITS.SHORT}>
                            <Input
                              id="edit-beneficiary"
                              data-private
                              placeholder="A name or reference…"
                              value={editingCase.beneficiaryIdentifier || ""}
                              onChange={(e) => handleEditFieldChange("beneficiaryIdentifier", e.target.value)}
                              disabled={isSavingEdit}
                              className={cn(
                                "h-9",
                                editingCase.beneficiaryIdentifier === BENEFICIARY_PLACEHOLDER &&
                                  "border-data-warn bg-data-warn/8"
                              )}
                            />
                          </CharLimit>
                        </div>

                        {/* Case Status */}
                        <div className="space-y-2">
                          <Label htmlFor="edit-case-status" className="text-sm font-medium">
                            Stage
                          </Label>
                          <select
                            id="edit-case-status"
                            value={editingCase.caseStatus || ""}
                            onChange={(e) => handleEditFieldChange("caseStatus", e.target.value)}
                            disabled={isSavingEdit}
                            className={cn(
                              // 16px on a phone (iOS zooms into anything smaller) and 44px tall to tap.
                              "min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 py-1",
                              "text-base md:text-sm ring-offset-background",
                              "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
                              "disabled:cursor-not-allowed disabled:text-muted-foreground",
                              "transition-colors duration-150",
                              "hover:border-primary/50"
                            )}
                          >
                            <option value="">Set from its dates</option>
                            {CASE_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {/* Progress Status */}
                        <div className="space-y-2">
                          <Label htmlFor="edit-progress-status" className="text-sm font-medium">
                            Progress status
                          </Label>
                          <select
                            id="edit-progress-status"
                            value={editingCase.progressStatus || ""}
                            onChange={(e) => handleEditFieldChange("progressStatus", e.target.value)}
                            disabled={isSavingEdit}
                            className={cn(
                              // 16px on a phone (iOS zooms into anything smaller) and 44px tall to tap.
                              "min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 py-1",
                              "text-base md:text-sm ring-offset-background",
                              "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
                              "disabled:cursor-not-allowed disabled:text-muted-foreground",
                              "transition-colors duration-150",
                              "hover:border-primary/50"
                            )}
                          >
                            {PROGRESS_STATUS_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-2 md:col-span-2">
                          <Label htmlFor="edit-position" className="text-sm font-medium">
                            Job title
                          </Label>
                          <CharLimit max={INPUT_LIMITS.SHORT}>
                            <Input
                              id="edit-position"
                              data-private
                              value={editingCase.positionTitle || ""}
                              onChange={(e) => handleEditFieldChange("positionTitle", e.target.value)}
                              disabled={isSavingEdit}
                              className="h-9"
                            />
                          </CharLimit>
                        </div>

                        {editingDates.map(({ field, label }) => {
                          const value = String((editingCase as Record<string, unknown>)[field] || "");
                          const unread = value ? undefined : unreadHere.find((u) => u.field === field);
                          return (
                          <div key={field} className="space-y-2">
                            <Label htmlFor={`edit-${field}`} className="text-sm font-medium">
                              <KeepWhole>{label}</KeepWhole>
                            </Label>
                            <DateInput
                              id={`edit-${field}`}
                              value={value}
                              onChange={(e) => handleEditFieldChange(field, e.target.value)}
                              onClear={() => handleEditFieldChange(field, "")}
                              error={badDate?.field === field || unread !== undefined}
                              disabled={isSavingEdit}
                            />{" "}
                            {unread ? <p className="text-sm text-destructive-text" data-private>{`The file held "${unread.value}", which isn't a date.`}</p> : null}
                          </div>
                          );
                        })}
                      </div>

                      {otherDates(editingCase as Record<string, unknown>) > 0 ? (
                        <p className="text-sm text-muted-foreground">
                          This row&apos;s other dates come in as the file has them. You can change them on the case after the import.
                        </p>
                      ) : null}

                      {badDate ? (
                        <p role="alert" className="text-sm text-destructive-text">
                          {`Check the year in "${badDate.label}".`}
                        </p>
                      ) : null}

                      <div className="flex justify-end gap-2 pt-2">
                        <Button variant="outline" size="sm" onClick={handleCancelEdit} disabled={isSavingEdit}>
                          Cancel
                        </Button>
                        <Button size="sm" onClick={handleSaveEdit} disabled={isSavingEdit || !!badDate}>
                          {isSavingEdit ? (
                            <>
                              <CircleNotchIcon className="h-4 w-4 mr-2 animate-spin" />
                              Saving...
                            </>
                          ) : (
                            <>
                              <CheckIcon className="h-4 w-4 mr-2" />
                              Save changes
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  )}

                  {/* Error Details */}
                  {parseResult.errors.length > 0 && (
                    <div className="border-2 border-data-bad bg-data-bad/10 p-4">
                      <div className="flex items-start gap-3">
                        <AlertCircle className="h-5 w-5 text-data-bad-ink flex-shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <p className="font-medium text-data-bad-ink mb-2">Validation errors</p>
                          <ul className="space-y-1 text-sm text-data-bad-ink">
                            {parseResult.errors.slice(0, 5).map((error, index) => (
                              <li key={index}>
                                Row {error.row + 1}: {error.field} - {error.message}
                              </li>
                            ))}
                          </ul>{" "}
                          {parseResult.errors.length > 5 && (
                            <details className="group/fold text-sm text-data-bad-ink">
                              <summary className="flex min-h-11 cursor-pointer items-center gap-1.5">
                                + {parseResult.errors.length - 5} more {parseResult.errors.length === 6 ? "error" : "errors"}
                                {" "}
                                <FoldCaret />
                              </summary>{" "}
                              <ul className="space-y-1">
                                {parseResult.errors.slice(5).map((error, index) => (
                                  <li key={index}>
                                    Row {error.row + 1}: {error.field} - {error.message}
                                  </li>
                                ))}
                              </ul>
                            </details>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* STEP 2: Duplicate Resolution */}
          {showDuplicateStep && (
            <>
              {/* Duplicate Warning */}
              <div className="flex items-start gap-3 p-4 border-2 border-data-warn bg-data-warn/8">
                <AlertTriangle className="h-5 w-5 text-data-warn-ink flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-data-warn-ink">
                    {duplicates.length} Duplicate{duplicates.length !== 1 ? "s" : ""} Found
                  </p>{" "}
                  <p className="text-sm text-data-warn-ink mt-1">
                    You already have these cases. Choose to skip them or replace the existing ones.
                  </p>
                </div>
              </div>

              {/* Apply to All Buttons */}
              <div className="flex items-center gap-4 p-4 bg-tint/50 border-2 border-border">
                <span className="text-sm font-medium">Apply to all:</span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleApplyToAll("skip")}
                  className="hover:bg-muted transition-colors duration-150"
                >
                  Skip all
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleApplyToAll("replace")}
                  className="hover:bg-destructive/10 hover:text-destructive-text hover:border-destructive transition-colors duration-150"
                >
                  Replace all
                </Button>
              </div>

              {/* Duplicate List */}
              <div className="border-t-2 border-[var(--object-border)] relative overflow-x-auto overscroll-x-none">
                <table className="w-full min-w-[600px]">
                  <thead>
                    <tr className="border-b-2 border-border bg-muted">
                      <th className="px-3 py-3 text-left text-sm font-semibold w-[30%]">Employer</th>
                      <th className="px-3 py-3 text-left text-sm font-semibold w-[30%]">Foreign worker</th>
                      <th className="px-3 py-3 text-left text-sm font-semibold w-[40%]">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {duplicates.map((dup) => (
                      <tr
                        key={dup.index}
                        className="border-b border-border hover:bg-muted/30 transition-colors duration-150"
                      >
                        <td className="px-3 py-3 text-sm truncate max-w-[150px]" title={dup.employerName} data-private>
                          {dup.employerName}
                        {" "}</td>
                        <td
                          className="px-3 py-3 text-sm truncate max-w-[150px]"
                          title={shownWorker(dup.beneficiaryIdentifier)}
                          data-private
                        >
                          {shownWorker(dup.beneficiaryIdentifier)}
                        {" "}</td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2">
                            <Button
                              variant={resolutions[String(dup.index)] === "skip" ? "default" : "outline"}
                              size="sm"
                              onClick={() => handleResolutionChange(dup.index, "skip")}
                              className="transition-colors duration-150"
                            >
                              Skip
                            </Button>
                            <Button
                              variant={resolutions[String(dup.index)] === "replace" ? "destructive" : "outline"}
                              size="sm"
                              onClick={() => handleResolutionChange(dup.index, "replace")}
                              className={cn(
                                "transition-colors duration-150",
                                resolutions[String(dup.index)] !== "replace" &&
                                  "hover:bg-destructive/10 hover:text-destructive-text hover:border-destructive"
                              )}
                            >
                              Replace
                            </Button>
                          </div>
                        {" "}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Resolution Summary */}
              {(() => {
                const { skipCount, replaceCount } = getResolutionSummary();
                const nonDuplicateCount = (parseResult?.valid.length ?? 0) - duplicates.length;
                return (
                  <div className="p-4 bg-tint/50 text-sm border-2 border-border">
                    <p>
                      <strong>{nonDuplicateCount}</strong> new case{nonDuplicateCount !== 1 ? "s" : ""} will be
                      imported.
                    </p>
                    {replaceCount > 0 && (
                      <p className="text-destructive">
                        <strong>{replaceCount}</strong> existing case{replaceCount !== 1 ? "s" : ""} will be
                        replaced.
                      </p>
                    )}
                    {skipCount > 0 && (
                      <p className="text-muted-foreground">
                        <strong>{skipCount}</strong> duplicate{skipCount !== 1 ? "s" : ""} will be skipped.
                      </p>
                    )}
                  </div>
                );
              })()}
            </>
          )}

          {/* STEP 3: Success with Validation Warnings */}
          {showSuccessStep && importSummary && (
            <>
              {/* Import Summary */}
              <div className="flex items-start gap-3 p-4 border-2 border-data-good">
                <CheckIcon className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-primary">
                    Import successful
                  </p>{" "}
                  <p className="text-sm text-primary mt-1">
                    {importSummary.importedCount > 0 && (
                      <span>{importSummary.importedCount} case{importSummary.importedCount !== 1 ? "s" : ""} imported</span>
                    )}
                    {importSummary.importedCount > 0 && importSummary.replacedCount > 0 && ", "}
                    {importSummary.replacedCount > 0 && (
                      <span>{importSummary.replacedCount} replaced</span>
                    )}
                    {(importSummary.importedCount > 0 || importSummary.replacedCount > 0) && importSummary.skippedCount > 0 && ", "}
                    {importSummary.skippedCount > 0 && (
                      <span>{importSummary.skippedCount} skipped</span>
                    )}
                  </p>
                </div>
              </div>

              {/* Validation Warnings */}
              {importSummary.validationWarnings.length > 0 && (
                <div className="border-data-warn bg-data-warn/8 border">
                  <div className="flex items-start gap-3 p-4 border-b border-data-warn">
                    <AlertTriangle className="h-5 w-5 text-data-warn-ink flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-medium text-data-warn-ink">
                        {importSummary.validationWarnings.length} {importSummary.validationWarnings.length === 1 ? "case has" : "cases have"} something to check
                      </p>{" "}
                      <p className="text-sm text-data-warn-ink mt-1">
                        They were imported. Each line below says what doesn&apos;t fit PERM&apos;s rules or couldn&apos;t be kept.
                      </p>
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto scrollbar-thin scrollbar-thumb-amber-300 dark:scrollbar-thumb-amber-700 scrollbar-track-transparent">
                    {importSummary.validationWarnings.map((warning, idx) => (
                      <div
                        key={idx}
                        className={cn(
 "p-3 border-b border-data-warn last:border-b-0",
 "hover:bg-data-warn/16 transition-colors duration-150"
                        )}
                      >
                        <div className="flex items-start gap-2 mb-2">
                          <span className="font-medium text-sm text-data-warn-ink" data-private>
                            {warning.employerName}
                          </span>{" "}
                          <span className="text-sm text-data-warn-ink" data-private>
                            / {shownWorker(warning.beneficiaryIdentifier)}
                          </span>
                        </div>
                        <ul className="space-y-1 ml-2">
                          {warning.errors.map((error, errIdx) => (
                            <li
                              key={errIdx}
                              className="flex items-start gap-2 text-sm text-data-warn-ink"
                            >
                              <span className="font-mono text-data-warn-ink flex-shrink-0">
                                [{error.ruleId}]
                              </span>{" "}
                              <span>{error.message}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          {showSuccessStep ? (
            <Button onClick={handleCancel}>
              Close
            </Button>
          ) : showDuplicateStep ? (
            <>
              <Button variant="outline" onClick={handleBackToPreview} disabled={isImporting}>
                Back
              </Button>
              <Button onClick={handleFinalImport} loading={isImporting} loadingText="Importing...">
                Confirm import
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" onClick={handleCancel} disabled={isImporting || isCheckingDuplicates}>
                Cancel
              </Button>
              <Button
                onClick={handleCheckDuplicatesAndImport}
                disabled={
                  !parseResult ||
                  parseResult.valid.length === 0 ||
                  parseResult.errors.length > 0 ||
                  editingIndex !== null
                }
                loading={isImporting || isCheckingDuplicates}
                loadingText={isCheckingDuplicates ? "Checking..." : "Importing..."}
              >
                Import
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
