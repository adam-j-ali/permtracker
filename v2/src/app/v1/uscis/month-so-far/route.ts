import { readUscisMonthSoFar } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** One form's approvals and denials this month by day, and the filing months being approved; I-485 unless ?form= says. */
export const GET = apiGet(async ({ url }) => readUscisMonthSoFar(url.searchParams.get("form")));
