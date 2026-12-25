"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { ToneBadge } from "@/components/ui/badge";
import { WarningIcon as AlertTriangle } from "@phosphor-icons/react";
import { format, parseISO } from "date-fns";
import { keepWhole } from "@/components/ui/keep-whole";

// ============================================================================
// TYPES
// ============================================================================

export type WindowStatus = "not_open" | "open" | "closing_soon" | "closed" | "recruitment_incomplete";

export interface FilingWindowData {
  /** When the window opens (ISO date string) */
  opensOn?: string;
  /** When the window closes (ISO date string) */
  closesOn?: string;
  /** Days until the window opens (if not yet open) */
  daysUntilOpen?: number;
  /** Days remaining until the window closes */
  daysRemaining?: number;
  /** Whether PWD expiration is the limiting factor for close date (only while the PWD still limits the case) */
  isPwdLimited?: boolean;
  /** Whether the window is currently open */
  isOpen: boolean;
  /** Whether recruitment is complete (required for ETA 9089 window) */
  isRecruitmentComplete?: boolean;
}

export interface FilingWindowIndicatorProps {
  /** Window data */
  window: FilingWindowData;
  /** Label for what this window is (e.g., "ETA 9089 Filing Window") */
  label: string;
  /** Additional className */
  className?: string;
}

// ============================================================================
// HELPERS
// ============================================================================

/** A window or deadline this close reads as urgent; this close, as a warning. */
export const CLOSING_SOON_DAYS = 14;
export const DEADLINE_WARNING_DAYS = 30;

function getWindowStatus(window: FilingWindowData): WindowStatus {
  // Check for incomplete recruitment first
  if (window.isRecruitmentComplete === false) {
    return "recruitment_incomplete";
  }

  if (!window.opensOn || !window.closesOn) {
    return "not_open";
  }

  if (window.daysUntilOpen && window.daysUntilOpen > 0) {
    return "not_open";
  }

  // The close date is the last day to file: an open window with 0 days left closes today, it hasn't closed.
  if (window.daysRemaining !== undefined && (window.daysRemaining < 0 || (window.daysRemaining === 0 && !window.isOpen))) {
    return "closed";
  }

  if (window.daysRemaining !== undefined && window.daysRemaining <= CLOSING_SOON_DAYS) {
    return "closing_soon";
  }

  if (window.isOpen) {
    return "open";
  }

  return "not_open";
}

/** Each state's words and tone. The tone colours only the chip and the count. */
const STATUS: Record<WindowStatus, { label: string; tone: "good" | "warn" | "bad" | "flat"; ink: string }> = {
  recruitment_incomplete: { label: "Recruitment incomplete", tone: "flat", ink: "text-muted-foreground" },
  not_open: { label: "Not yet open", tone: "flat", ink: "text-foreground" },
  open: { label: "Open", tone: "good", ink: "text-primary-text" },
  closing_soon: { label: "Closing soon", tone: "warn", ink: "text-data-warn-ink" },
  closed: { label: "Closed", tone: "bad", ink: "text-destructive-text" },
};

function formatDate(dateStr: string): string {
  try {
    return format(parseISO(dateStr), "MMM d, yyyy");
  } catch {
    return dateStr;
  }
}

// ============================================================================
// COMPONENT
// ============================================================================

/**
 * FilingWindowIndicator Component
 *
 * Displays filing window status with:
 * - Window dates and days remaining
 * - A status chip in the state's tone
 * - PWD expiration warning when applicable
 */
export function FilingWindowIndicator({ window, label, className }: FilingWindowIndicatorProps) {
  const status = getWindowStatus(window);
  const config = STATUS[status];

  // Before the window can be drawn, one line says what it waits on.
  if (status === "recruitment_incomplete" || (!window.opensOn && !window.closesOn)) {
    return (
      <p className={cn("bg-tint p-3 text-sm text-muted-foreground", className)}>
        {label}:{" "}
        {status === "recruitment_incomplete"
          ? "Complete all recruitment activities to see filing window"
          : "Fill in the earlier dates to see the window"}
      </p>
    );
  }

  const showCount = (status === "open" || status === "closing_soon") && window.daysRemaining !== undefined && window.daysRemaining > 0;

  return (
    <div className={cn("space-y-3 bg-tint p-4", className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-semibold">{label}</span>
        <ToneBadge tone={config.tone}>{keepWhole(config.label)}</ToneBadge>
      </div>

      <dl className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <dt className="text-muted-foreground">Opens</dt>{" "}
          <dd className="font-medium">{window.opensOn ? formatDate(window.opensOn) : "-"}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Closes</dt>{" "}
          <dd className="font-medium">{window.closesOn ? formatDate(window.closesOn) : "-"}</dd>
        </div>
      </dl>

      {status === "not_open" && window.daysUntilOpen !== undefined && window.daysUntilOpen > 0 && (
        <p className="text-sm text-muted-foreground">
          <span className="font-heading text-lg font-bold text-foreground tabular-nums">{window.daysUntilOpen}</span> days until open
        </p>
      )}

      {showCount && (
        <p className="text-sm text-muted-foreground">
          <span className={cn("font-heading text-lg font-bold tabular-nums", config.ink)}>{window.daysRemaining}</span> days remaining
        </p>
      )}

      {(status === "open" || status === "closing_soon") && window.daysRemaining === 0 && (
        <p className="text-sm font-semibold text-data-warn-ink">Today is the last day to file</p>
      )}{" "}

      {status === "closed" && <p className="text-sm font-semibold text-destructive-text">Window has closed</p>}

      {window.isPwdLimited && (
        <p className="flex items-start gap-2 text-sm text-data-warn-ink">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          This window closes at the PWD expiration, before the 180-day mark: recruitment began before the determination date, or none is entered (20 CFR 656.40(c)).
        </p>
      )}
    </div>
  );
}

// ============================================================================
// EXPORTS
// ============================================================================
