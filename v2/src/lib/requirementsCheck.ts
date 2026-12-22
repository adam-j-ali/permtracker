/**
 * What the requirements check checks: whether a job's degree and experience together ask for more preparation than DOL
 * assigns the occupation, which an employer has to justify as a business necessity.
 *
 * 20 CFR 656.17(h)(1): "The job opportunity's requirements, unless adequately documented as arising from business
 * necessity, must be those normally required for the occupation and must not exceed the Specific Vocational Preparation
 * level assigned to the occupation as shown in the O*NET Job Zones." (h)(2): "A foreign language requirement can not be
 * included, unless it is justified by business necessity."
 *
 * A degree counts as years of that preparation by DOL's Field Memorandum 48-94, section 7: a bachelor's 2, a master's
 * 4, a doctorate 7, a general associate's none and an associate's for a specific job 2. Experience is added to it. The
 * most each Job Zone holds is the top of its SVP levels (20 CFR 656.3; O*NET's Job Zones): 3 months, 1, 2, 4 and 10 years.
 *
 * It answers the ceiling alone. Whether a requirement is "normally required for the occupation", and whether it's the
 * employer's real minimum, are read from the job itself, so the words never say a requirement is fine.
 */
import { DEGREE_LABELS, type Degree, type Occupation } from "@/lib/wageLevelEstimate";

/** Months of preparation DOL counts for a degree; an associate's is 0 when general and 24 when it's for a specific job. */
const DEGREE_MONTHS: Record<Degree, readonly [number, number]> = {
  none: [0, 0],
  "high-school": [0, 0],
  associate: [0, 24],
  bachelor: [24, 24],
  master: [48, 48],
  doctorate: [84, 84],
};

/** The most months of preparation in each Job Zone's SVP range. */
export const ZONE_MOST_MONTHS: Record<Occupation["jobZone"], number> = { 1: 3, 2: 12, 3: 24, 4: 48, 5: 120 };

export interface RequirementsCheck {
  /** The degree and experience together, in months; two figures only for an associate's, which DOL counts two ways. */
  asks: readonly [number, number];
  most: number;
  /** "depends" is an associate's alone: over only when it's for a specific job. */
  verdict: "within" | "over" | "depends";
}

export function checkRequirements(jobZone: Occupation["jobZone"], degree: Degree, experienceMonths: number): RequirementsCheck {
  if (!Number.isFinite(experienceMonths) || experienceMonths < 0 || experienceMonths > 600) {
    throw new RangeError(`experience must be 0 to 600 months, not ${experienceMonths}`);
  }
  const [low, high] = DEGREE_MONTHS[degree];
  const asks = [low + experienceMonths, high + experienceMonths] as const;
  const most = ZONE_MOST_MONTHS[jobZone];
  return { asks, most, verdict: asks[0] > most ? "over" : asks[1] > most ? "depends" : "within" };
}

/** 6 is "6 months", 24 is "2 years", 30 is "2 years and 6 months". */
export function preparationText(months: number): string {
  const y = Math.floor(months / 12);
  const m = Math.round(months % 12);
  const years = y ? `${y} ${y === 1 ? "year" : "years"}` : "";
  const rest = m ? `${m} ${m === 1 ? "month" : "months"}` : "";
  return years && rest ? `${years} and ${rest}` : years || rest || "no time";
}

/** The check's answer in a sentence or two. */
export function requirementsText(c: RequirementsCheck, degree: Degree): string {
  const [low, high] = c.asks;
  const most = preparationText(c.most);
  if (c.verdict === "over") {
    return `That's ${preparationText(low)} of preparation, more than the ${most} DOL assigns this occupation. The employer has to document why the business needs it.`;
  }
  if (c.verdict === "depends") {
    return `If the ${DEGREE_LABELS[degree].toLowerCase()} trains for this specific job, it's ${preparationText(high)} of preparation, more than the ${most} DOL assigns this occupation, and the employer has to document why. A general one counts for none, and then it isn't over.`;
  }
  return `That's ${preparationText(high)} of preparation, no more than the ${most} DOL assigns this occupation.`;
}
