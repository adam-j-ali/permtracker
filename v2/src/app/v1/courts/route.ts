import { readCourts } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** Every immigration court's backlog, decisions and median wait. */
export const GET = apiGet(async () => readCourts());
