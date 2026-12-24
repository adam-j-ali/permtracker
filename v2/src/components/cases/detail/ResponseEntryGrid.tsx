"use client";

import { WarningIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { keepWhole } from "@/components/ui/keep-whole";
import { ShowAll } from "@/components/ui/show-all";
import { requestNoun } from "@convex/lib/perm/rfeForms";
import { fmtISODate } from "./case-detail-utils";

interface ResponseEntry {
  /** A notice of intent to deny or revoke instead of an RFE (convex/lib/perm/rfeForms.ts). */
  notice?: string | null;
  receivedDate?: string;
  responseDueDate?: string;
  responseSubmittedDate?: string;
}

interface ResponseEntryGridProps {
  /** "RFI" or "RFE" */
  type: "RFI" | "RFE";
  /** The form the requests are on ("I-140", "I-485"), named in the heading and on each entry */
  form?: string;
  /** Subtitle label: "DOL Audit" or "USCIS" */
  subtitle: string;
  entries: ResponseEntry[];
  /** Kept for the callers that pass one; an empty state draws no icon (`.detail-empty-state svg` is hidden). */
  emptyIcon?: ReactNode;
  /** Description shown when no entries exist */
  emptyDescription: string;
}

/**
 * Shared RFI/RFE entry grid used by ETA9089Tab, I140Tab and GreenCardTab.
 * The sections are structurally identical, differing only in labels and icons; an RFE grid names its form.
 */
const alertTriangleIcon = <WarningIcon className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />;

export function ResponseEntryGrid({
  type,
  form,
  subtitle,
  entries,
  emptyDescription,
}: ResponseEntryGridProps) {
  const named = form ? `${form} ${type}` : type;
  const fullLabel = type === "RFI" ? `${named} (Request for Information)` : `${named} (Request for Evidence)`;

  return (
    <div>
      <div className="detail-card">
        <div className="detail-card-head ch-muted">
          <h2 className="flex items-center gap-1.5">
            {alertTriangleIcon}
            {keepWhole(fullLabel)}
          </h2>{" "}
          <span className="head-badge border-2 px-2 py-0.5 bg-muted border-border">
            {subtitle}
          </span>
        </div>
        {entries.length > 0 ? (
          <div className="detail-card-body">
            <ShowAll maxHeight="22rem">
            <div className="space-y-4">
            {entries.map((entry, i) => (
              <div key={i} className="bg-tint p-3 border-2 border-border">
                <div className="mb-1 text-sm font-semibold">{keepWhole(`${entry.notice ? requestNoun(entry.notice, form) : named} ${i + 1}`)}</div>
                <div className="field-grid">
                  <div className="field-cell">
                    <div className="fc-label">Received</div>
                    <div className="fc-val num">{fmtISODate(entry.receivedDate)}</div>
                  </div>
                  <div className="field-cell">
                    <div className="fc-label">Due</div>
                    <div className="fc-val num">{fmtISODate(entry.responseDueDate)}</div>
                  </div>
                  <div className="field-cell">
                    <div className="fc-label">Submitted</div>
                    <div className={`fc-val num ${!entry.responseSubmittedDate ? "dim" : ""}`}>{fmtISODate(entry.responseSubmittedDate)}</div>
                  </div>
                </div>
              </div>
            ))}
            </div>
            </ShowAll>
          </div>
        ) : (
          <div className="detail-card-body">
            {/* No icon box: an empty state draws no icon (globals.css hides it), and its empty 32px box stood above
                the words as a gap. */}
            <div className="detail-empty-state">
              <div className="detail-empty-state-title">{keepWhole(`No ${named} entries`)}</div>{" "}
              <div className="detail-empty-state-desc">{keepWhole(emptyDescription)}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
