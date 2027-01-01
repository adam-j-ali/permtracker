import type { StepGroup } from "@/lib/reportedSummary";
import { formatInt } from "@/lib/format";

/**
 * The journey's stages and the words over its waiting steps, apart from StepFigures: a server page calls these,
 * and a client module can only be rendered from one.
 */

/** The journey's stages, each with the step groups it holds, in order. */
export const STAGE_GROUPS: readonly { groups: readonly StepGroup[]; title: string }[] = [
  // Only the family-based figures hold it (lib_reported_summary's `family_only`): elsewhere the stage has no steps and
  // isn't drawn.
  { groups: ["i130"], title: "The I-130" },
  { groups: ["h1b", "pwd", "perm"], title: "Before and during PERM" },
  { groups: ["i140"], title: "The I-140" },
  { groups: ["i485"], title: "The I-485" },
  { groups: ["consular"], title: "Consular processing" },
];

const stepCount = (n: number) => `${formatInt(n)} ${n === 1 ? "step" : "steps"}`;

/** The fold's line over the steps with too few cases: how many, said against whether any step above has a figure. */
export const waitingLine = (count: number, anyShown: boolean) =>
  anyShown
    ? `Too few cases yet for a figure: ${stepCount(count)}`
    : `No step here has enough cases for a figure yet: ${stepCount(count)}`;
