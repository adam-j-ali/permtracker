import { NextResponse, type NextRequest } from "next/server";
import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { convexHttpOrigin } from "@/lib/convexSite";
import { FOLLOW_PATHS } from "@/lib/followPaths";

export const dynamic = "force-dynamic";

/**
 * GET /api/follow: the signed-in account's own proved address, which a follow form fills in (null while following at
 * once is off, or the address was never proved). Signed out answers 401.
 *
 * POST /api/follow { path, body }: a follow form's own request, sent on with the session to the sign-up route it
 * would have posted to. The address followed is the account's own proved one, read with the session and never taken
 * from the body; a body naming another is refused. The visitor's address goes on as nginx set it, believed by the
 * sign-up route only from this server (convex/lib/callerIp.ts). JSON only, so another site can't send it from a form.
 * A session that can't be read answers 401, and the form then posts the ordinary way.
 *
 * A route of its own so the public pages stay static. Never cached: `private, no-store`.
 */

const HEADERS = { "Cache-Control": "private, no-store" };
/** A follow form's body is a few hundred bytes; a pasted list is the largest. */
const BODY_MAX = 32 * 1024;

const answer = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: HEADERS });

async function sessionToken(): Promise<string | undefined> {
  try {
    return await convexAuthNextjsToken();
  } catch (error) {
    console.warn("[follow] couldn't read the session:", String(error));
    return undefined;
  }
}

const signIn = () => answer({ ok: false, message: "Sign in to follow with your account's address." }, 401);

export async function GET(): Promise<NextResponse> {
  const token = await sessionToken();
  if (!token) return signIn();
  try {
    return answer({ email: await fetchQuery(api.accountAddress.mine, {}, { token }) });
  } catch (error) {
    console.warn("[follow] couldn't read the account's address:", String(error));
    return answer({ ok: false, message: "Your address couldn't be read just now." }, 503);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return answer({ ok: false, message: "Malformed request." }, 415);
  }
  const token = await sessionToken();
  if (!token) return signIn();
  const text = await request.text();
  if (text.length > BODY_MAX) return answer({ ok: false, message: "That's too much to send at once." }, 413);
  let sent: { path?: unknown; body?: unknown };
  try {
    sent = JSON.parse(text) as typeof sent;
  } catch {
    return answer({ ok: false, message: "Malformed request." }, 400);
  }
  const path = FOLLOW_PATHS.find((p) => p === sent?.path);
  const origin = convexHttpOrigin();
  if (!path || !origin || typeof sent.body !== "object" || sent.body === null || Array.isArray(sent.body)) {
    return answer({ ok: false, message: "Malformed request." }, 400);
  }
  let own: string | null;
  try {
    own = await fetchQuery(api.accountAddress.mine, {}, { token });
  } catch (error) {
    console.warn("[follow] couldn't read the account's address:", String(error));
    return signIn();
  }
  if (!own) return answer({ ok: false, message: "Your account has no confirmed address." }, 403);
  const { email: named, ...fields } = sent.body as Record<string, unknown>;
  if (named !== undefined && (typeof named !== "string" || named.trim().toLowerCase() !== own)) {
    return answer({ ok: false, message: "Only your own address can be followed here." }, 403);
  }
  const visitor = request.headers.get("x-real-ip")?.trim();
  try {
    const res = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        ...(visitor ? { "x-pt-client-ip": visitor } : {}),
      },
      body: JSON.stringify({ ...fields, email: own }),
    });
    return new NextResponse(await res.text(), { status: res.status, headers: { ...HEADERS, "Content-Type": "application/json" } });
  } catch (error) {
    console.warn("[follow] couldn't reach the sign-up route:", String(error));
    return answer({ ok: false, message: "That didn't go through. Try again in a moment." }, 502);
  }
}
