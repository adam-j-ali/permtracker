import { NextResponse } from "next/server";

import { CONSULAR_PAUSE, pauseActive } from "@/lib/consular/facts";
import { schedulingReadings } from "@/lib/consular/interviewEstimate";
import { getPostDetail } from "@/lib/db/consularPosts";
import { POST_SLUG } from "@convex/lib/consularReport";

/**
 * GET /api/consular-scheduling?post=mumbai
 *
 * One consulate's interview scheduling: State's updates of the month NVC is scheduling there, by kind of case, oldest
 * first (src/lib/db/consularPosts.ts), and State's worldwide pause while it lasts. A saved case's green card tab reads
 * it in the browser and sets its own documentarily complete month against it (src/lib/consular/interviewEstimate.ts),
 * so it takes no case data. A post the site doesn't list answers 404; a failed read answers 503 and says so, never an
 * empty history.
 */

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const post = (new URL(req.url).searchParams.get("post") ?? "").trim();
  if (!POST_SLUG.test(post)) {
    return NextResponse.json({ ok: false, message: "post, a consulate page's address such as mumbai, is required." }, { status: 400 });
  }
  let detail;
  try {
    detail = await getPostDetail(post);
  } catch (e) {
    console.error("[consular-scheduling] read failed", e);
    return NextResponse.json(
      { ok: false, message: "The consulate's scheduling couldn't be read just now. Try again in a minute." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!detail) {
    return NextResponse.json({ ok: false, message: `The site lists no consulate at ${post}.` }, { status: 404 });
  }
  return NextResponse.json(
    {
      ok: true,
      name: detail.name,
      readings: schedulingReadings(detail.history),
      pausedSince: pauseActive(CONSULAR_PAUSE) ? CONSULAR_PAUSE.sinceLabel : null,
    },
    // State updates its table about once a month; a day behind it is the most a reader sees.
    { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400" } },
  );
}
