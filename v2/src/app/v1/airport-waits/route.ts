import { readAirportWaits } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** Passport control waits at US airports: every airport, or one with its usual wait by arrival hour (?airport=&weekday=). */
export const GET = apiGet(async ({ url }) => readAirportWaits(url.searchParams.get("airport"), url.searchParams.get("weekday")));
