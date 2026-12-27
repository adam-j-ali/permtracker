import { shortDate } from "@convex/lib/months";

/** The first and last day a rule allows. */
export interface DayLimits {
  min?: string;
  max?: string;
}

export const NOT_A_SUNDAY = "This date must be a Sunday.";

/** What's wrong with a day outside its rule's limits, or null inside them. */
export function outsideLimits(day: string, { min, max }: DayLimits): string | null {
  if (min && day < min) return `Date must be on or after ${shortDate(min) ?? min}.`;
  if (max && day > max) return `Date must be on or before ${shortDate(max) ?? max}.`;
  return null;
}
