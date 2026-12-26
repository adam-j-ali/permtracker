import { seasonalOpenings } from "@/lib/db/seasonalOpenings";
import type { EmployerMatch } from "@/lib/db/employerSlugs";
import { neutralPageEntry } from "@/lib/privacy/withheld";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@convex/lib/time";

import { SeasonalOpeningList } from "./SeasonalOpeningList";

/**
 * The employer's seasonal jobs that still take applications. Drawn only when
 * there are some: an employer without one gets nothing, and a failed read says
 * nothing either, never "none". A neutral page gets none of it.
 */
export async function SeasonalOpenings({
  slug,
  match,
  readOn,
  className,
}: {
  /** The page's own slug. */
  slug: string;
  match: Pick<EmployerMatch, "where" | "args"> | null;
  /** The day the list was last read from DOL's job site, or null when that isn't known. */
  readOn: string | null;
  className?: string;
}) {
  if (!match || neutralPageEntry("employer", slug)) return null;
  const today = easternDay();
  const openings = await seasonalOpenings(match, today).catch(softFail("SeasonalOpenings.seasonalOpenings", null));
  return openings?.length ? <SeasonalOpeningList openings={openings} readOn={readOn} drawnOn={today} className={className} /> : null;
}
