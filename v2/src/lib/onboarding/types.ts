import type { Side } from "@/lib/audience";

/** Wizard step identifiers */
export type OnboardingWizardStep =
  | "welcome"
  | "role"
  | "create_case"
  | "value_preview"
  | "completion";

/** Overall onboarding step stored in DB */
export type OnboardingStep =
  | OnboardingWizardStep
  | "tour_pending"
  | "tour_completed"
  | "done"
  | null;

/** Role options for the role selection step */
export type UserRole =
  | "Immigration Attorney"
  | "Paralegal"
  | "HR Professional"
  | "Employer/Petitioner"
  /** Picked at sign-up ("Managing cases"), before setup asks which job. */
  | "Managing cases"
  /**
   * The person the case is ABOUT, rather than anyone filing it.
   *
   * Every other role here files on someone else's behalf. Without this one a
   * beneficiary reaching this step would have to pick "Other: Exploring PERM
   * Tracker" and land in a caseload manager, though they are the larger
   * public audience and the site's own information architecture sends them
   * here.
   */
  | "Waiting on my own case"
  | "Other";

/** Valid checklist item IDs */
export type ChecklistItemId =
  | "create_case"
  | "add_dates"
  | "explore_calendar"
  | "setup_notifications"
  | "try_assistant"
  | "explore_settings";

/** Checklist item definition */
export interface ChecklistItem {
  id: ChecklistItemId;
  label: string;
  description: string;
  href?: string;
}

/** Tour phase — each phase targets a specific page */
export type TourPhase =
  | "dashboard"
  | "cases"
  | "calendar"
  | "settings"
  | "chat"
  | null;

/** A single tour step targeting a DOM element */
export interface TourStepConfig {
  element: string;
  title: string;
  description: string;
}

/** A tour phase with its target page and steps */
export interface TourPhaseConfig {
  phase: TourPhase;
  /** What the tour's progress line calls this part ("Step 1/2 • Getting around"). */
  label: string;
  page: string;
  steps: TourStepConfig[];
}

/** The case (or cases) added in this visit's setup: the first one's employer and job, and how many came by number. */
export interface OnboardingCaseInfo {
  employerName: string;
  positionTitle: string;
  count?: number;
  /** The cases came from the person's own list, never from DOL's records. */
  ownList?: boolean;
}

/** Onboarding context value */
export interface OnboardingContextValue {
  /** Which side of the app the account is on (sideOf), null until its profile is read */
  side: Side | null;
  /** Whether the account has the assistant (convex/lib/assistant.ts); null until its profile is read. */
  hasAssistant: boolean | null;
  /** That side's tour (tourPhasesFor), null until the side is known */
  tourPhases: TourPhaseConfig[] | null;
  /** Current onboarding step from DB */
  step: OnboardingStep;
  /** Whether the wizard should be shown (blocking modal) */
  showWizard: boolean;
  /** Whether the tour should be launched */
  showTour: boolean;
  /** Current tour phase for multi-page tour */
  tourPhase: TourPhase;
  /** Completed checklist items */
  completedChecklistItems: (ChecklistItemId | string)[];
  /** Whether the checklist is dismissed */
  isChecklistDismissed: boolean;
  /** Whether onboarding is loading */
  isLoading: boolean;
  /** Case ID created during onboarding wizard */
  onboardingCaseId: string | null;
  /** Case info created during wizard (for display in completion step); `count` when several came by number */
  onboardingCaseInfo: OnboardingCaseInfo | null;
  /** Actions */
  advanceWizardStep: (step: NonNullable<OnboardingStep>) => Promise<void>;
  skipWizard: () => Promise<void>;
  setOnboardingCaseId: (id: string) => void;
  setOnboardingCaseInfo: (info: OnboardingCaseInfo) => void;
  completeChecklistItem: (itemId: ChecklistItemId) => Promise<void>;
  dismissChecklist: () => Promise<void>;
  startTour: () => void;
  skipTour: () => void;
  advanceTourPhase: () => void;
  restartTour: () => Promise<void>;
}
