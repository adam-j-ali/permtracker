import { readTimelines } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** The timelines people reported, for everyone, one ?consulate=, or one ?office= (family-based cases with ?basis=family, overall or by office). */
export const GET = apiGet(async ({ url }) =>
  readTimelines({ office: url.searchParams.get("office"), consulate: url.searchParams.get("consulate"), basis: url.searchParams.get("basis") }),
);
