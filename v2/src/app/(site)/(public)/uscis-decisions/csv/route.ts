import { getDayDecisions, getDecisionDays, getDecisionSpans } from "@/lib/db/uscisDecisions";
import { softFail } from "@/lib/softRead";
import { decisionsCsv, readDecisionsAsk } from "@/lib/uscisDecisions";

/**
 * The /uscis-decisions list as a file, under the address's own filters and order (src/lib/uscisDecisions.ts): the same
 * masked numbers the page prints, at most 1,000 rows, kept out of search.
 */
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const q = Object.fromEntries(new URL(request.url).searchParams);
  const days = await getDecisionDays();
  const ask = readDecisionsAsk(q, days);
  const [rows, spans] = await Promise.all([
    ask.day ? getDayDecisions(ask.day) : Promise.resolve([]),
    getDecisionSpans().catch(softFail("uscis-decisions/csv.spans", {})),
  ]);
  const { csv, filename } = decisionsCsv(rows, ask, spans);
  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "x-robots-tag": "noindex, nofollow",
    },
  });
}
