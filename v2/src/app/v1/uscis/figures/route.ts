import { readUscisQuarterlyFigures } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** USCIS's quarterly DACA, TPS, humanitarian, waiver and EB-5 figures, one ?family= a call. */
export const GET = apiGet(async ({ url }) => readUscisQuarterlyFigures(url.searchParams.get("family")));
