import { readLcaWages } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** What employers offered in certified H-1B LCAs for one occupation (?soc=), by state and fiscal year. */
export const GET = apiGet(async ({ url }) =>
  readLcaWages({ soc: url.searchParams.get("soc"), state: url.searchParams.get("state"), fiscalYear: url.searchParams.get("fiscalYear") }),
);
