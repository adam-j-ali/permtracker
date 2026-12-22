import { readWageLevels } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** DOL's four prevailing wage levels for one occupation (?soc=) in each wage area of a state (?state=, or one ?area=). */
export const GET = apiGet(async ({ url }) =>
  readWageLevels({ soc: url.searchParams.get("soc"), state: url.searchParams.get("state"), area: url.searchParams.get("area") }),
);
