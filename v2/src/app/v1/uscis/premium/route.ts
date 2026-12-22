import { readUscisPremium } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** The premium processing clock for each filing that can have it (?form= for one), with how often our sample saw it met. */
export const GET = apiGet(async ({ url }) => readUscisPremium(url.searchParams.get("form")));
