import { readJudges } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** The immigration judges, or one court's. */
export const GET = apiGet(async ({ url }) => readJudges(url.searchParams.get("court")));
