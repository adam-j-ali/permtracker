import { NextResponse } from "next/server";

import { sandboxDemoOpen } from "@/lib/uscis/demoOpen";
import {
  SANDBOX_COOKIE,
  SANDBOX_SESSION_MS,
  isAdminSession,
  sandboxCookieValue,
} from "@/lib/uscis/sandboxSession";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };
const refuse = (status: number, message: string) => NextResponse.json({ ok: false, message }, { status, headers: HEADERS });

/**
 * POST /api/uscis-sandbox {"on": true | false}: point this admin's browser at USCIS's test system, or back.
 *
 * It only sets or clears the cookie that says which browser asked; every lookup proves the admin again for itself
 * (src/lib/uscis/sandboxSession.ts). JSON only, which another site can't send here without this site's permission.
 * With the demo closed the route answers as if it weren't there.
 */
export async function POST(req: Request): Promise<NextResponse> {
  if (!sandboxDemoOpen()) return refuse(404, "Not found.");
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return refuse(415, "Send JSON.");
  if (!(await isAdminSession())) return refuse(403, "Admin only.");
  const body = (await req.json().catch(() => null)) as { on?: unknown } | null;
  if (typeof body?.on !== "boolean") return refuse(400, "Say on: true or on: false.");
  const res = NextResponse.json({ ok: true, on: body.on }, { headers: HEADERS });
  res.cookies.set(SANDBOX_COOKIE, body.on ? sandboxCookieValue(Date.now()) : "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: body.on ? SANDBOX_SESSION_MS / 1000 : 0,
  });
  return res;
}
