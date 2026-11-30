import { readTimelines } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** The timelines people reported, for everyone, one ?consulate=, or one ?office= (its family-based cases with ?basis=family). */
export const GET = apiGet(async ({ url }) =>
  readTimelines({ office: url.searchParams.get("office"), consulate: url.searchParams.get("consulate"), basis: url.searchParams.get("basis") }),
);
