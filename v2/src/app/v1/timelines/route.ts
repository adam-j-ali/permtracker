import { readTimelines } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/**
 * The timelines people reported, for everyone, one ?consulate=, or one ?office= (family-based cases with ?basis=family,
 * overall or by office), or one ?step= over any ?time= frame.
 * ?view=places gives one ?step= at every place, or every step at one ?office=, ?center= or ?consulate=.
 */
export const GET = apiGet(async ({ url }) => {
  const q = (name: string) => url.searchParams.get(name);
  return readTimelines({ office: q("office"), consulate: q("consulate"), center: q("center"), view: q("view"), basis: q("basis"), step: q("step"), time: q("time"), countedBy: q("countedBy") });
});
