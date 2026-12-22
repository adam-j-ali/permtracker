import { readUscisDecisions } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** One form's approvals and denials over any ?time= frame: our daily count and USCIS's monthly one, never added. */
export const GET = apiGet(async ({ url }) => readUscisDecisions(url.searchParams.get("form"), url.searchParams.get("time")));
