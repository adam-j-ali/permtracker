import { readBorderWaits } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** CBP's waits at the land crossings: every crossing, or one with its usual wait today (?crossing=). */
export const GET = apiGet(async ({ url }) => readBorderWaits(url.searchParams.get("crossing")));
