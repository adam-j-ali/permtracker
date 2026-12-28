/**
 * One source for how each PERM stage looks: its fill, the ink that reads on
 * that fill, the ink for text on paper, its label and its icon.
 *
 * Ink on fill is measured, not assumed. White reads on the PWD blue (4.9:1),
 * the recruitment purple (5.4:1) and the closed grey (4.8:1); black is needed
 * on the ETA 9089 amber (white measured 3.2:1) and the I-140 teal (white 3.8:1).
 * Past the I-140: white on the I-485 cyan (5.4:1) and the consulate rose
 * (6.0:1), black on the complete green (9.8:1). A family case's I-130: white
 * on the orange (5.2:1).
 */
import { ownKindTag, type CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import {
  MegaphoneIcon,
  MoneyIcon,
  FileTextIcon,
  SealCheckIcon,
  ArchiveIcon,
  IdentificationCardIcon,
  AirplaneTiltIcon,
  CheckCircleIcon,
  UsersThreeIcon,
  BriefcaseIcon,
  CalendarDotsIcon,
  PulseIcon,
} from "@phosphor-icons/react/ssr";
// A type import is erased at compile, so the client-only main entry is safe here.
import type { Icon } from "@phosphor-icons/react";

import type { CaseStatus } from "@/lib/perm";
import { CASE_TYPE_LABELS, caseTypeOf, type CaseType } from "@convex/lib/perm/workVisa";

export interface StageVisual {
  /** Full name, as the rest of the app writes it. */
  label: string;
  /** Short code for tight spaces (a chip, a track block). */
  code: string;
  /** Background fill. */
  fill: string;
  /** Text that reads on `fill`. */
  onFill: string;
  /** Text in the stage colour that reads on the page (paper or ink). */
  ink: string;
  /** Border in the stage colour. */
  border: string;
  icon: Icon;
}

export const STAGE_VISUALS: Record<CaseStatus, StageVisual> = {
  pwd: {
    label: "PWD",
    code: "PWD",
    fill: "bg-stage-pwd",
    onFill: "text-white",
    ink: "text-stage-pwd-ink",
    border: "border-stage-pwd",
    icon: MoneyIcon,
  },
  recruitment: {
    label: "Recruitment",
    code: "Recruit",
    fill: "bg-stage-recruitment",
    onFill: "text-white",
    ink: "text-stage-recruitment-ink",
    border: "border-stage-recruitment",
    icon: MegaphoneIcon,
  },
  eta9089: {
    label: "ETA 9089",
    code: "9089",
    fill: "bg-stage-eta9089",
    onFill: "text-black",
    ink: "text-stage-eta9089-ink",
    border: "border-stage-eta9089",
    icon: FileTextIcon,
  },
  i130: {
    label: "I-130",
    code: "I-130",
    fill: "bg-stage-i130",
    onFill: "text-white",
    ink: "text-stage-i130-ink",
    border: "border-stage-i130",
    icon: UsersThreeIcon,
  },
  i140: {
    label: "I-140",
    code: "I-140",
    fill: "bg-stage-i140",
    onFill: "text-black",
    ink: "text-stage-i140-ink",
    border: "border-stage-i140",
    icon: SealCheckIcon,
  },
  i485: {
    label: "I-485",
    code: "I-485",
    fill: "bg-stage-i485",
    onFill: "text-white",
    ink: "text-stage-i485-ink",
    border: "border-stage-i485",
    icon: IdentificationCardIcon,
  },
  consular: {
    label: "Consulate",
    code: "Consul",
    fill: "bg-stage-consular",
    onFill: "text-white",
    ink: "text-stage-consular-ink",
    border: "border-stage-consular",
    icon: AirplaneTiltIcon,
  },
  complete: {
    label: "Complete",
    code: "Done",
    fill: "bg-stage-complete",
    onFill: "text-black",
    ink: "text-stage-complete-ink",
    border: "border-stage-complete",
    icon: CheckCircleIcon,
  },
  closed: {
    label: "Closed",
    code: "Closed",
    fill: "bg-stage-closed",
    onFill: "text-white",
    ink: "text-stage-closed-ink",
    border: "border-stage-closed",
    icon: ArchiveIcon,
  },
};

/** The four working stages, in filing order. */
export const PERM_PATH: readonly CaseStatus[] = ["pwd", "recruitment", "eta9089", "i140"];

/** An H-1B or H-2 case's colours: one stage of its own, which is no step of a green card. */
export const WORK_VISA_COLORS = {
  fill: "bg-stage-work-visa",
  onFill: "text-background",
  ink: "text-stage-work-visa",
  border: "border-stage-work-visa",
} as const;

/** A case on a road with no I-485 (asylum, TPS and the rest), named by its kind: one colour for all of them. */
export const OWN_KIND_COLORS = { fill: "bg-stage-own-road", onFill: "text-background", ink: "text-stage-own-road", border: "border-stage-own-road" } as const;

/** A road step that's no stage of a case, in the page's ink. */
const NO_STAGE = { fill: "bg-foreground", onFill: "text-background" } as const;

/** The road's steps that are a stage of a case. */
const STEP_STAGE: Partial<Record<string, CaseStatus>> = {
  pwd: "pwd",
  recruitment: "recruitment",
  perm: "eta9089",
  i130: "i130",
  i140: "i140",
  i485: "i485",
  consular: "consular",
  card: "complete",
} satisfies Partial<Record<CaseRoadStepId, CaseStatus>>;

/** The marks of the public road's stops that are no stage of a case (src/lib/roadStops.ts). */
const STOP_ICON: Partial<Record<string, Icon>> = { h1b: BriefcaseIcon, bulletin: CalendarDotsIcon, "uscis-day": PulseIcon };

/** A road step's own fill, what reads on it and its mark: its stage's, or the page's ink on a step that's no stage (the Visa Bulletin, asylum, TPS). */
export function roadStepLook(step: string): Pick<StageVisual, "fill" | "onFill" | "icon"> {
  const stage = STEP_STAGE[step];
  return stage ? STAGE_VISUALS[stage] : { ...NO_STAGE, icon: STOP_ICON[step] ?? FileTextIcon };
}

/**
 * The visual a case's tab or chip shows: its stage for a green card case, or its kind for a case with no such stage: an
 * H-1B or H-2 case, and a road with no I-485 (ownKindTag). A closed case keeps the closed visual, and a complete one of
 * those roads the complete visual.
 */
export function caseStageVisual(c: {
  caseStatus: CaseStatus;
  /** The petition's own form (petitionFormOf), which names the petition stage: the I-360 for an EB-4, the I-526 for an EB-5. */
  petitionForm?: string;
  caseType?: CaseType | null;
  caseBasis?: unknown;
  i485FilingDate?: string | null;
  i485ReceiptDate?: string | null;
  i485ReceiptNumber?: string | null;
}): StageVisual {
  const kind = caseTypeOf({ caseType: c.caseType ?? undefined });
  if (c.caseStatus === "closed") return STAGE_VISUALS[c.caseStatus];
  const label = kind !== "green-card" ? CASE_TYPE_LABELS[kind] : c.caseStatus === "complete" ? null : ownKindTag(c);
  if (label === null) return c.caseStatus === "i140" && c.petitionForm ? { ...STAGE_VISUALS.i140, label: c.petitionForm } : STAGE_VISUALS[c.caseStatus];
  return { label, code: label, icon: BriefcaseIcon, ...(kind !== "green-card" ? WORK_VISA_COLORS : OWN_KIND_COLORS) };
}
