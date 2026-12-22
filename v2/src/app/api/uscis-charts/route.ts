/**
 * USCIS's monthly choice of visa bulletin chart, for the bulletin alert's email (convex/bulletinAlerts.ts): the months
 * its notice names, from the one read a day every bulletin page shares (src/lib/uscisChartsFetch.ts). `months` is null
 * when the notice couldn't be read, and the email then leaves the sentence out. Convex asks with the site's shared
 * secret; readers and scripts have the same months at /v1/visa-bulletin/uscis-charts.
 */
import { NextResponse } from "next/server";

import { secretMatches } from "@/lib/secretMatch";
import { getUscisChartMonths } from "@/lib/uscisChartsFetch";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json({ months: await getUscisChartMonths() }, { headers: { "Cache-Control": "no-store" } });
}
