import { readUscisFilingCharts } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** Which visa bulletin chart USCIS accepts for an I-485, employment and family, for each month its notice states. */
export const GET = apiGet(async () => readUscisFilingCharts());
