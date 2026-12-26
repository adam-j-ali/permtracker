import { careersLink } from "@/lib/db/careersLink";
import type { EmployerMatch } from "@/lib/db/employerSlugs";
import { neutralPageEntry } from "@/lib/privacy/withheld";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@convex/lib/time";

import { CareersLinkLine } from "./CareersLinkLine";

/** The link to the employer's own careers page, never on a neutral page. A failed read shows nothing. */
export async function CareersLink({ slug, match, className }: { slug: string; match: Pick<EmployerMatch, "where" | "args"> | null; className?: string }) {
  if (!match || neutralPageEntry("employer", slug)) return null;
  const today = easternDay();
  const got = await careersLink(match, today).catch(softFail("CareersLink.careersLink", null));
  return got ? <CareersLinkLine {...got} drawnOn={today} className={className} /> : null;
}
