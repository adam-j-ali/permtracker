import { jobOpenings } from "@/lib/db/jobOpenings";
import type { EmployerMatch } from "@/lib/db/employerSlugs";
import { neutralPageEntry } from "@/lib/privacy/withheld";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@convex/lib/time";

import { JobOpeningList } from "./JobOpeningList";

/**
 * The jobs on the employer's own job list. Drawn only when there are some, and
 * never on a neutral page.
 */
export async function JobOpenings({
  slug,
  match,
  name,
  className,
}: {
  /** The page's own slug. */
  slug: string;
  match: Pick<EmployerMatch, "where" | "args"> | null;
  name: string;
  className?: string;
}) {
  if (!match || neutralPageEntry("employer", slug)) return null;
  const today = easternDay();
  const got = await jobOpenings(match, today).catch(softFail("JobOpenings.jobOpenings", null));
  return got?.openings.length ? <JobOpeningList {...got} name={name} drawnOn={today} className={className} /> : null;
}
