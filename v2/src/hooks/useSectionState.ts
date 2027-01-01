/**
 * useSectionState Hook
 *
 * Manages section visibility and dependency states for the PERM case form.
 * Sections can be enabled/disabled based on form data, with manual override support.
 *
 * Per perm_flow.md:
 * - PWD: Always enabled (entry point)
 * - Recruitment: Enabled when PWD determination date is filled
 * - Professional: Enabled when isProfessionalOccupation is checked (within Recruitment)
 * - ETA 9089: Enabled when recruitment is complete (all required fields filled) + 30-day waiting period
 * - I-140: Enabled when ETA 9089 certification date is filled
 * - I-130: a family-based case's first section, always enabled; the PERM sections don't show for it
 */

import { useMemo, useState, useCallback, useEffect, useRef } from "react";
import { format, parseISO } from "date-fns";
import { certifiedByDol, dolNumberKey } from "@convex/lib/dolCaseNumber";
import { eta9089Filed, i130Filed, i140Filed, type FiledInput } from "@convex/lib/perm/filed";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { captureError } from "@/lib/sentry";
import {
  getFirstRecruitmentDate,
  getLastRecruitmentDate,
  cantFileLine,
  getFilingWindowStatus,
  isBasicRecruitmentComplete,
  pwdFilingLimitFromCase,
  isProfessionalRecruitmentComplete,
  denialReviewDeadline,
  greenCardPathOf,
  hasGreenCardDates,
  isFamilyBased,
  caseRoadOf,
  type CaseRoad,
  needsLaborCertification,
} from "@/lib/perm";

export type SectionName = 'pwd' | 'recruitment' | 'professional' | 'eta9089' | 'i140' | 'i130' | 'greenCard' | 'notes';

export interface SectionState {
  isOpen: boolean;
  isEnabled: boolean;
  disabledReason?: string;
  statusInfo?: string;
  isComplete: boolean;
  summary?: string;
  /** An error to fix: said on a phone too, where other status words are hidden. */
  needsFixing?: boolean;
}

export interface WindowStatus {
  isOpen: boolean;
  opensOn?: string;
  closesOn?: string;
  daysUntilOpen?: number;
  daysRemaining?: number;
  isPwdLimited?: boolean;
}

const DEFAULT_WINDOW_STATUS: WindowStatus = {
  isOpen: false,
  daysUntilOpen: 0,
  daysRemaining: 0,
};

/**
 * Creates a toggle map state with set/toggle operations
 */
function useToggleMap<K extends string>(
  initialState: Record<K, boolean>
): [
  Record<K, boolean>,
  (key: K, value: boolean) => void,
  (key: K) => void
] {
  const [state, setState] = useState(initialState);

  const set = useCallback((key: K, value: boolean) => {
    setState(prev => ({ ...prev, [key]: value }));
  }, []);

  const toggle = useCallback((key: K) => {
    setState(prev => ({ ...prev, [key]: !prev[key] }));
  }, []);

  return [state, set, toggle];
}

/**
 * Creates a section state object
 */
function createSectionState(opts: {
  isOpen: boolean;
  isEnabled: boolean;
  disabledReason?: string;
  statusInfo?: string;
  isComplete?: boolean;
  summary?: string;
}): SectionState {
  return {
    isOpen: opts.isOpen,
    isEnabled: opts.isEnabled,
    disabledReason: opts.disabledReason,
    statusInfo: opts.statusInfo,
    isComplete: opts.isComplete || false,
    summary: opts.summary,
  };
}

/**
 * Get the ETA 9089 filing window status from form values
 */
function getETA9089WindowStatus(values: Partial<CaseFormData>): WindowStatus {
  try {
    const status = getFilingWindowStatus({
      firstRecruitmentDate: getFirstRecruitmentDate(values),
      lastRecruitmentDate: getLastRecruitmentDate(values, values.isProfessionalOccupation ?? false),
      // The wage determination caps the window only while 20 CFR 656.40(c) says it does: recruitment begun
      // inside its validity leaves the 180-day rule alone (convex/lib/perm/dates/pwdValidity.ts), as
      // ETA9089Section already passes it.
      pwdExpirationDate: pwdFilingLimitFromCase(values),
    });

    return {
      isOpen: status.status === 'open',
      opensOn: status.window?.opens,
      closesOn: status.window?.closes,
      daysUntilOpen: status.daysUntilOpen ?? 0,
      daysRemaining: status.daysRemaining ?? 0,
      isPwdLimited: status.window?.isPwdLimited,
    };
  } catch (error) {
    console.error('[useSectionState] Failed to calculate ETA 9089 window status:', error);
    captureError(error, { operation: "calculateETA9089WindowStatus" });
    return DEFAULT_WINDOW_STATUS;
  }
}

// ============================================================================
// Completion Detection
// ============================================================================

function isPWDComplete(values: Partial<CaseFormData>): boolean {
  return !!(values.pwdDeterminationDate && values.pwdExpirationDate);
}

function isETA9089Complete(values: Partial<CaseFormData>): boolean {
  return !!values.eta9089CertificationDate;
}

function isI140Complete(values: Partial<CaseFormData>): boolean {
  return !!(values.i140ApprovalDate || values.i140DenialDate);
}

function isI130Complete(values: Partial<CaseFormData>): boolean {
  return !!(values.i130ApprovalDate || values.i130DenialDate);
}

// ============================================================================
// Section Summaries
// ============================================================================

function fmtDate(iso: string | undefined | null): string {
  if (!iso) return "";
  try {
    return format(parseISO(iso), "MMM d");
  } catch {
    return "";
  }
}

function getPWDSummary(values: Partial<CaseFormData>): string | undefined {
  const det = fmtDate(values.pwdDeterminationDate);
  const exp = fmtDate(values.pwdExpirationDate);
  if (!det || !exp) return undefined;

  const parts = [`Determined ${det}`, `Expires ${exp}`];
  if (values.pwdWageAmount) {
    const wage = `$${Number(values.pwdWageAmount).toLocaleString()}`;
    const level = values.pwdWageLevel ? ` ${values.pwdWageLevel.replace("Level ", "L")}` : "";
    parts.push(`${wage}${level}`);
  }
  return parts.join(", ");
}

function getRecruitmentSummary(values: Partial<CaseFormData>): string | undefined {
  const parts: string[] = [];

  // Job order
  const joStart = fmtDate(values.jobOrderStartDate);
  const joEnd = fmtDate(values.jobOrderEndDate);
  if (joStart && joEnd) parts.push(`Job Order ${joStart}-${joEnd}`);

  // Sunday ads count
  const adCount = [values.sundayAdFirstDate, values.sundayAdSecondDate].filter(Boolean).length;
  if (adCount > 0) parts.push(`${adCount} Ad${adCount > 1 ? "s" : ""}`);

  // Notice of filing
  const nofStart = fmtDate(values.noticeOfFilingStartDate);
  if (nofStart) parts.push(`NOF ${nofStart}`);

  // Professional methods
  if (values.isProfessionalOccupation && values.additionalRecruitmentMethods) {
    const methodCount = values.additionalRecruitmentMethods.filter(
      (m) => m.method && (m.date || m.startDate || (m.subEntries && m.subEntries.length > 0))
    ).length;
    if (methodCount > 0) parts.push(`${methodCount} method${methodCount > 1 ? "s" : ""}`);
  }

  return parts.length > 0 ? parts.join(", ") : undefined;
}

function getETA9089Summary(values: Partial<CaseFormData>): string | undefined {
  const parts: string[] = [];

  const filed = fmtDate(values.eta9089FilingDate);
  if (filed) parts.push(`Filed ${filed}`);

  const cert = fmtDate(values.eta9089CertificationDate);
  const denied = fmtDate(values.eta9089DenialDate);
  if (cert) parts.push(`Certified ${cert}`);
  else if (denied) parts.push(`Denied ${denied}`);

  if (values.eta9089CaseNumber) parts.push(`Case ${values.eta9089CaseNumber}`);

  return parts.length > 0 ? parts.join(", ") : undefined;
}

function getI140Summary(values: Partial<CaseFormData>): string | undefined {
  const parts: string[] = [];

  const filed = fmtDate(values.i140FilingDate);
  if (filed) parts.push(`Filed ${filed}`);

  const approved = fmtDate(values.i140ApprovalDate);
  const denied = fmtDate(values.i140DenialDate);
  if (approved) parts.push(`Approved ${approved}`);
  else if (denied) parts.push(`Denied ${denied}`);

  if (values.i140ReceiptNumber) parts.push(values.i140ReceiptNumber);

  return parts.length > 0 ? parts.join(", ") : undefined;
}

/** "F2A, Filed Mar 1, Approved Feb 1": a family case's category and its I-130. */
function getI130Summary(values: Partial<CaseFormData>): string | undefined {
  const parts: string[] = [];
  if (values.familyCategory) parts.push(values.familyCategory === "IR" ? "Immediate relative" : values.familyCategory);
  const filed = fmtDate(values.i130FilingDate);
  if (filed) parts.push(`Filed ${filed}`);
  const approved = fmtDate(values.i130ApprovalDate);
  const denied = fmtDate(values.i130DenialDate);
  if (approved) parts.push(`Approved ${approved}`);
  else if (denied) parts.push(`Denied ${denied}`);
  if (values.i130ReceiptNumber) parts.push(values.i130ReceiptNumber);
  return parts.length > 0 ? parts.join(", ") : undefined;
}

/** "I-485 · Filed Jan 2 · Card received Aug 1": the path, its first dated step, and the card. */
function getGreenCardSummary(values: Partial<CaseFormData>): string | undefined {
  const parts: string[] = [];
  const path = greenCardPathOf(values);
  if (path) parts.push(path === "consular" ? "Consular processing" : "I-485");

  const filed = fmtDate(path === "consular" ? values.ds260SubmittedDate : values.i485FilingDate);
  if (filed) parts.push(`Filed ${filed}`);
  const received = fmtDate(values.cardReceivedDate);
  const approved = fmtDate(values.i485ApprovalDate);
  const denied = fmtDate(values.i485DenialDate);
  if (received) parts.push(`Card received ${received}`);
  else if (approved) parts.push(`Approved ${approved}`);
  else if (denied) parts.push(`Denied ${denied}`);

  return parts.length > 0 ? parts.join(", ") : undefined;
}

/** Every section's state from the form's own values: what's open is the caller's. */
function sectionStatesOf(
  values: Partial<CaseFormData>,
  expanded: Record<SectionName, boolean>,
  dolCertified: boolean,
): Record<SectionName, SectionState> {
  const eta9089Window = getETA9089WindowStatus(values);

  // PWD Section - Always enabled
  const pwdComplete = isPWDComplete(values);
  const pwdState = createSectionState({ isOpen: expanded.pwd, isEnabled: true, isComplete: pwdComplete, summary: getPWDSummary(values) });

  // Recruitment Section - Needs PWD determination date
  const recruitmentEnabled = !!values.pwdDeterminationDate;
  const recruitmentComplete = isBasicRecruitmentComplete(values) && isProfessionalRecruitmentComplete(values);
  const recruitmentState = createSectionState({
    isOpen: expanded.recruitment,
    isEnabled: recruitmentEnabled,
    disabledReason: !recruitmentEnabled ? 'Enter PWD determination date first' : undefined,
    isComplete: recruitmentComplete,
    summary: getRecruitmentSummary(values),
  });

  // Professional Section - Enabled when recruitment is enabled
  const professionalState = createSectionState({
    isOpen: expanded.professional,
    isEnabled: recruitmentEnabled,
    disabledReason: !recruitmentEnabled ? 'Complete PWD section first' : undefined,
  });

  // ETA 9089 Section - Needs complete recruitment + 30-day window open, or a
  // filing already made, by its day or its number: a filed case's window closing behind it, or a denial,
  // doesn't lock the section that records what DOL did with it.
  const etaFiled = eta9089Filed(values as FiledInput);
  const eta9089Enabled = etaFiled || (recruitmentComplete && eta9089Window.isOpen);

  let eta9089DisabledReason: string | undefined;
  let eta9089StatusInfo: string | undefined;

  const reviewDue = denialReviewDeadline(values);
  const cantFile = cantFileLine(values);
  if (etaFiled) {
    if (reviewDue) {
      eta9089StatusInfo = `${reviewDue.kind === "review" ? "Reconsideration or BALCA review" : "BALCA review"} due ${fmtDate(reviewDue.date)}`;
    }
  } else if (cantFile) {
    eta9089DisabledReason = cantFile;
  } else if (!recruitmentComplete) {
    eta9089DisabledReason = 'Complete all recruitment activities first';
  } else if (!eta9089Window.isOpen && eta9089Window.daysUntilOpen && eta9089Window.daysUntilOpen > 0) {
    eta9089DisabledReason = `30-day waiting period: ${eta9089Window.daysUntilOpen} days remaining`;
    eta9089StatusInfo = `Opens ${fmtDate(eta9089Window.opensOn)}, ${eta9089Window.daysUntilOpen}d remaining`;
  } else if (eta9089Window.isOpen) {
    // The window's last day is still open: 0 days left means it closes today, never that it has closed.
    eta9089StatusInfo =
      (eta9089Window.daysRemaining ?? 0) > 0 ? `Window closes in ${eta9089Window.daysRemaining}d` : "Window closes today";
  }

  const eta9089Complete = isETA9089Complete(values);
  const eta9089State = createSectionState({
    isOpen: expanded.eta9089,
    isEnabled: eta9089Enabled,
    disabledReason: eta9089DisabledReason,
    statusInfo: eta9089StatusInfo,
    isComplete: eta9089Complete,
    summary: getETA9089Summary(values),
  });

  // I-140 Section - Needs the certification: its day, or DOL's own answer while the day is still blank. A category
  // that needs no labor certification opens with neither.
  const i140Enabled = !needsLaborCertification(values) || !!values.eta9089CertificationDate || dolCertified || i140Filed(values as FiledInput);
  const i140Complete = isI140Complete(values);
  const i140State = createSectionState({
    isOpen: expanded.i140,
    isEnabled: i140Enabled,
    disabledReason: !i140Enabled ? 'Enter ETA 9089 certification date first' : undefined,
    statusInfo:
      dolCertified && needsLaborCertification(values) && !values.eta9089CertificationDate && !i140Filed(values as FiledInput)
        ? 'Certified, says DOL. Add the certification date for the last day to file.'
        : undefined,
    isComplete: i140Complete,
    summary: getI140Summary(values),
  });

  // I-130 Section - a family case's petition: its first section, always there for it.
  const i130State = createSectionState({
    isOpen: expanded.i130,
    isEnabled: true,
    isComplete: isI130Complete(values),
    summary: getI130Summary(values),
  });

  // Green card Section - past the petition: open once the I-140 (or a family case's I-130) is filed, since the
  // I-485 can go in beside it, or once any of its own fields is there. Complete when the card arrived.
  const familyCase = isFamilyBased(values);
  const petitionFiled = familyCase ? i130Filed(values as FiledInput) : i140Filed(values as FiledInput);
  const greenCardEnabled = petitionFiled || !!values.greenCardPath || hasGreenCardDates(values);
  const greenCardState = createSectionState({
    isOpen: expanded.greenCard,
    isEnabled: greenCardEnabled,
    disabledReason: !greenCardEnabled
      ? familyCase ? 'Enter the I-130 filing date first' : 'Enter the I-140 filing date first'
      : undefined,
    isComplete: !!values.cardReceivedDate,
    summary: getGreenCardSummary(values),
  });

  // Notes Section - Always enabled, never "completes"
  const notesState = createSectionState({ isOpen: expanded.notes, isEnabled: true });

  return {
    pwd: pwdState,
    recruitment: recruitmentState,
    professional: professionalState,
    eta9089: eta9089State,
    i140: i140State,
    i130: i130State,
    greenCard: greenCardState,
    notes: notesState,
  };
}

const ALL_SHUT: Record<SectionName, boolean> = {
  pwd: false, recruitment: false, professional: false, eta9089: false, i140: false, i130: false, greenCard: false, notes: false,
};

/**
 * The stages a case moves through, in order: the form's progress counts these. The green card counts once its
 * section opens, so a case tracked to its I-140 isn't shown one section short forever.
 */
const PERM_FORM_STAGES = ["pwd", "recruitment", "eta9089", "i140"] as const;

/** A family-based case's stages: the relative's I-130, then the green card once its section opens. */
const FAMILY_FORM_STAGES = ["i130"] as const;

/** Each road's stages (convex/lib/perm/greenCard.ts): a case whose category needs no labor certification starts at its I-140. */
export const FORM_STAGES_BY_ROAD: Record<CaseRoad, readonly SectionName[]> = {
  perm: PERM_FORM_STAGES,
  petition: ["i140"],
  family: FAMILY_FORM_STAGES,
  // Asylum is the person's own road (the case page), never a form a case manager makes; its green card steps follow.
  asylum: ["greenCard"],
  // So are TPS, DACA, naturalization, the person's own O-1 and OPT, and the I-751 (convex/lib/tps.ts, daca.ts,
  // naturalization.ts, o1Road.ts, optRoad.ts, i751Road.ts): their steps are edited on the person's own case page alone.
  tps: ["greenCard"],
  daca: ["greenCard"],
  n400: ["greenCard"],
  o1: ["greenCard"],
  opt: ["greenCard"],
  i751: ["greenCard"],
  h4: ["greenCard"],
  k1: ["greenCard"],
  // So is a case on any other form.
  other: ["greenCard"],
};

/**
 * The section a saved case is at: the furthest one holding something, or the next one it can fill once that's complete.
 * A case with its I-140 filed opened at its wage request, four sections above the dates somebody came to change.
 */
function sectionReached(states: Record<SectionName, SectionState>, road: CaseRoad): SectionName {
  const stages = FORM_STAGES_BY_ROAD[road];
  // The green card follows every petition, and is listed only once it can be filled.
  const sections = stages.includes("greenCard") ? stages : [...stages, "greenCard" as const];
  const furthest = Math.max(0, sections.findLastIndex((s) => states[s].summary !== undefined));
  const next = sections[furthest + 1];
  return states[sections[furthest]!].isComplete && next && states[next].isEnabled ? next : sections[furthest]!;
}

/**
 * Hook to manage section states. `saved` is the case as it's stored: DOL's own answer sits on it (`liveStatus`) and
 * isn't part of the form, so it's read only while the form still holds the number that answer is about.
 */
export function useSectionState(values: Partial<CaseFormData>, saved?: { caseNumber?: unknown; liveStatus?: unknown }) {
  const dolCertified = !!saved && certifiedByDol(saved) && dolNumberKey(values.caseNumber) === dolNumberKey(saved.caseNumber);
  // A new case opens at its road's first section (a PERM's PWD, a no-PERM case's I-140, a family case's I-130), a saved
  // one at the section it has reached.
  const road = caseRoadOf(values);
  const [start] = useState(() => (saved ? sectionReached(sectionStatesOf(values, ALL_SHUT, dolCertified), road) : FORM_STAGES_BY_ROAD[road][0]!));
  const [expanded, setExpanded, toggleExpanded] = useToggleMap<SectionName>({ ...ALL_SHUT, [start]: true });

  const sectionStates = useMemo(() => sectionStatesOf(values, expanded, dolCertified), [values, expanded, dolCertified]);

  // ============================================================================
  // Auto-open/collapse on prerequisite changes
  // ============================================================================

  // A saved case's own dates aren't news: only a date typed now opens the section after it.
  const prevValues = useRef<Partial<CaseFormData>>(saved ? values : {});
  const prevEta9089Enabled = useRef(!!saved && sectionStates.eta9089.isEnabled);
  // Track which sections have been acknowledged as complete (to prevent re-collapse)
  // Initialized to `null` — set to actual state after first render to skip initial mount
  const prevCompletionState = useRef<Record<string, boolean> | null>(null);

  useEffect(() => {
    const prev = prevValues.current;

    // PWD determination filled → auto-open Recruitment
    if (!prev.pwdDeterminationDate && values.pwdDeterminationDate) {
      setExpanded('recruitment', true);
    }

    // PWD determination cleared → collapse downstream
    if (prev.pwdDeterminationDate && !values.pwdDeterminationDate) {
      setExpanded('recruitment', false);
      setExpanded('eta9089', false);
      setExpanded('i140', false);
    }

    // ETA 9089 certification filled → auto-open I-140
    if (!prev.eta9089CertificationDate && values.eta9089CertificationDate) {
      setExpanded('i140', true);
    }

    // ETA 9089 certification cleared → collapse I-140
    if (prev.eta9089CertificationDate && !values.eta9089CertificationDate) {
      setExpanded('i140', false);
    }

    prevValues.current = { ...values };
  }, [values, setExpanded]);

  // ETA 9089 enabled transition → auto-open
  useEffect(() => {
    const currentEnabled = sectionStates.eta9089.isEnabled;
    if (!prevEta9089Enabled.current && currentEnabled) {
      setExpanded('eta9089', true);
    }
    prevEta9089Enabled.current = currentEnabled;
  }, [sectionStates.eta9089.isEnabled, setExpanded]);

  // Recruitment completeness cleared → collapse downstream
  const prevRecruitmentComplete = useRef(false);
  useEffect(() => {
    const currentComplete = sectionStates.recruitment.isComplete;
    if (prevRecruitmentComplete.current && !currentComplete) {
      // Recruitment went from complete → incomplete
      setExpanded('eta9089', false);
      setExpanded('i140', false);
    }
    prevRecruitmentComplete.current = currentComplete;
  }, [sectionStates.recruitment.isComplete, setExpanded]);

  // ============================================================================
  // Auto-collapse on completion (transition detection: incomplete → complete)
  // ============================================================================

  // Compute completion booleans OUTSIDE useMemo to get stable dependency keys.
  // sectionStates depends on watch() values (new reference every render), but
  // completion booleans are stable primitives that only change on real data changes.
  const pwdDone = isPWDComplete(values);
  const recruitDone = isBasicRecruitmentComplete(values) && isProfessionalRecruitmentComplete(values);
  const eta9089Done = isETA9089Complete(values);
  const i140Done = isI140Complete(values);
  // Stable string key — effect only re-runs when actual completion state changes
  const completionKey = `${pwdDone},${recruitDone},${eta9089Done},${i140Done}`;

  const collapseTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  useEffect(() => {
    const currentState: Record<string, boolean> = {
      pwd: pwdDone, recruitment: recruitDone, eta9089: eta9089Done, i140: i140Done,
    };

    // Skip initial mount — record state without collapsing anything
    if (prevCompletionState.current === null) {
      prevCompletionState.current = currentState;
      return;
    }

    const prev = prevCompletionState.current;

    for (const section of ['pwd', 'recruitment', 'eta9089', 'i140'] as const) {
      // Detect transition: was NOT complete → IS complete, and section is open
      if (!prev[section] && currentState[section] && expanded[section] && !collapseTimers.current[section]) {
        collapseTimers.current[section] = setTimeout(() => {
          setExpanded(section, false);
          delete collapseTimers.current[section];
        }, 600);
      }
      // If section went back to incomplete, cancel any pending timer
      if (prev[section] && !currentState[section] && collapseTimers.current[section]) {
        clearTimeout(collapseTimers.current[section]);
        delete collapseTimers.current[section];
      }
    }

    prevCompletionState.current = currentState;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- completionKey is a stable string derivative
  }, [completionKey, expanded, setExpanded]);

  // Cleanup on unmount only
  useEffect(() => {
    // Capture the ref's current object now; the cleanup closes over this local
    // instead of reading collapseTimers.current at unmount time (which the lint
    // rule warns may have changed by then — here it cannot, but the local read
    // is the canonical safe pattern).
    const timers = collapseTimers.current;
    return () => {
      for (const t of Object.values(timers)) clearTimeout(t);
    };
  }, []);

  const eta9089WindowStatus = useMemo(() => getETA9089WindowStatus(values), [values]);

  return {
    sectionStates,
    toggleSection: toggleExpanded,
    openSection: useCallback(
      (s: SectionName) => {
        // A fold already on its way would shut the section again right after it was opened.
        clearTimeout(collapseTimers.current[s]);
        delete collapseTimers.current[s];
        setExpanded(s, true);
      },
      [setExpanded],
    ),
    closeSection: useCallback((s: SectionName) => setExpanded(s, false), [setExpanded]),
    eta9089WindowStatus,
    isRecruitmentComplete: isBasicRecruitmentComplete(values),
    isProfessionalComplete: isProfessionalRecruitmentComplete(values),
  };
}
