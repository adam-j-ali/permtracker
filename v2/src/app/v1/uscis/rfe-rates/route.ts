import { readUscisRfeRates } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** How often USCIS sent a request for evidence on an I-129: every visa by fiscal year, or ?visa= for one with its months. */
export const GET = apiGet(async ({ url }) => readUscisRfeRates(url.searchParams.get("visa"), url.searchParams.get("time")));
