import { NextResponse } from "next/server";
import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";

import { api } from "@convex/_generated/api";

export const dynamic = "force-dynamic";

/**
 * GET /api/my-numbers
 *
 * The signed-in person's own numbers for the public site's lookup boxes (src/lib/search/ownNumbers.ts): the case
 * numbers, USCIS receipts and bulletin lines on their saved cases, each with a short label (convex/lookupNumbers.ts).
 * The account is the session's and nothing else; signed out answers 401. Never cached anywhere: `private, no-store`.
 *
 * A route of its own so the public pages stay static: they ask here from the browser, after they've loaded, and
 * only when this browser has signed in.
 */

const HEADERS = { "Cache-Control": "private, no-store" };

export async function GET(): Promise<NextResponse> {
  let token: string | undefined;
  try {
    token = await convexAuthNextjsToken();
  } catch (error) {
    console.warn("[my-numbers] couldn't read the session:", String(error));
  }
  if (!token) return NextResponse.json({ ok: false, message: "Sign in to see your numbers." }, { status: 401, headers: HEADERS });

  try {
    const numbers = await fetchQuery(api.lookupNumbers.mine, {}, { token });
    if (!numbers) return NextResponse.json({ ok: false, message: "Sign in to see your numbers." }, { status: 401, headers: HEADERS });
    return NextResponse.json(numbers, { headers: HEADERS });
  } catch (error) {
    console.warn("[my-numbers] couldn't read the account's numbers:", String(error));
    return NextResponse.json({ ok: false, message: "Your numbers couldn't be read just now." }, { status: 503, headers: HEADERS });
  }
}
