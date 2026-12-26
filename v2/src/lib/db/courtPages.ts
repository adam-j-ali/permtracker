import "server-only";

import { shownCourts } from "@/lib/eoirCourts";
import { shownJudges } from "@/lib/eoirJudges";
import type { PackedCourtPage } from "@/lib/search/courtPages";
import { getEoirCourts } from "./eoirCourts";
import { getEoirJudges } from "./eoirJudges";

/** Every immigration court and judge with a page, the busiest first in each kind. Throws when either list can't be read. */
export async function getCourtPages(): Promise<PackedCourtPage[]> {
  const [courts, judges] = await Promise.all([getEoirCourts(), getEoirJudges()]);
  if (!courts || !judges) throw new Error("the immigration courts or judges couldn't be read");
  return [
    ...shownCourts(courts)
      .map((c): PackedCourtPage => ["c", c.slug, c.title, c.pending])
      .sort((a, b) => b[3] - a[3]),
    ...shownJudges(judges).map((j): PackedCourtPage => ["j", j.slug, j.display, j.decisions]),
  ];
}
