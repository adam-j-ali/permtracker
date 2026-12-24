/**
 * GET /api/nvc-times
 *
 * State's weekly NVC Timeframes readings, newest first: what /nvc-processing-times draws. A saved case waiting on the
 * National Visa Center reads it in the browser and sets its own day against it (src/lib/nvcOwnDay.ts), so the route
 * takes no case data. A failed read answers 503 and says so, never an empty list.
 */
import { NextResponse } from "next/server";

import { getNvcReadings } from "@/lib/db/nvcTimes";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const readings = await getNvcReadings();
    // State posts one week at a time: an hour behind it is the most a reader sees.
    return NextResponse.json({ readings }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600" } });
  } catch (e) {
    console.error("[nvc-times] read failed", e);
    return NextResponse.json(
      { message: "The National Visa Center's dates couldn't be read just now. Try again in a minute." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
