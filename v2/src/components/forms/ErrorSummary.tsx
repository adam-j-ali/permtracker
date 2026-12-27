"use client";

import { XCircleIcon } from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";
import { getFieldLabel, type CaseFormData } from "@/lib/forms/case-form-schema";

/** What stops a save, each line a button that goes to its field. */
export function ErrorSummary({ errors, errorCount, rfeEntries, onDismiss, onFieldClick }: { errors: Record<string, string>; errorCount: number; rfeEntries: CaseFormData["rfeEntries"]; onDismiss: () => void; onFieldClick: (field: string) => void }) {
  return (
    <div className="border border-destructive p-4" role="alert">
      <div className="flex items-start gap-3">
        <XCircleIcon className="size-6 text-destructive shrink-0 mt-0.5" />
        <div className="flex-1">
          <div className="flex items-center justify-between">
            <h2 className="font-heading font-bold text-destructive-text">{errorCount} {errorCount > 1 ? "errors" : "error"} to fix</h2>
            <button type="button" onClick={onDismiss} className="min-h-11 px-2 text-sm text-muted-foreground hover:text-foreground">Dismiss</button>
          </div>
          <p className="mb-3 text-sm text-muted-foreground">Fix these before saving:</p>
          <ul className="space-y-1">
            {Object.entries(errors).map(([field, message]) => {
              // An RFE's date names its form, the I-140's or the I-485's (rfeForms.ts)
              const label = getFieldLabel(field, { rfeEntries });
              return (
                <li key={field} className="flex items-center gap-2">
                  <span aria-hidden="true" className="text-destructive font-bold shrink-0">-</span>
                  <button type="button" onClick={() => onFieldClick(field)} className="min-h-11 py-1 text-left text-sm underline underline-offset-2 hover:text-destructive-text md:pointer-fine:min-h-0 flex-1">
                    <span className="font-semibold">{keepWhole(label)}:</span> {keepWhole(message)}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
