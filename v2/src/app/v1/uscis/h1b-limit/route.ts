import { readH1bLimit } from "@/lib/api/figureReads";
import { apiGet } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/** The day six years of H-1B status end and the last day to file the PERM, from the caller's own dates. */
export const GET = apiGet(async ({ url }) => {
  const q = url.searchParams;
  return readH1bLimit({ start: q.get("start"), daysOutside: q.get("daysOutside"), permFiled: q.get("permFiled") });
});
