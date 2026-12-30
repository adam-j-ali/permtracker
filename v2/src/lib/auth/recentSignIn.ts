import { createHash } from "node:crypto";
import type { NextRequest } from "next/server";

import { TOKEN_COOKIE } from "@/lib/auth/tokenCookie";

/** How long a session's yes stands before Convex is asked again. */
export const REMEMBERED_MS = 60_000;
const MOST = 5_000;
const asked = new Map<string, number>();
const sent = new WeakMap<NextRequest, ReadonlySet<string>>();

interface Session {
  getToken: () => Promise<string | undefined>;
  isAuthenticated: () => Promise<boolean>;
}

/**
 * Keeps every token the browser sent. Called before the sign-in library, which writes a renewed session's token over it on
 * the same request.
 */
export function noteSentTokens(request: NextRequest): void {
  sent.set(request, new Set(request.cookies.getAll().filter((c) => TOKEN_COOKIE.test(c.name)).map((c) => c.value)));
}

/** Whether Convex renewed this request's session a moment ago: a sign-out or a lock leaves nothing to renew it with. */
const justRenewed = (request: NextRequest, token: string): boolean => sent.get(request)?.has(token) === false;

/**
 * Whether the browser asking for a signed-in PAGE is signed in, with a yes remembered for REMEMBERED_MS: every move
 * between the app's pages waited on this question before it was answered. For pages alone: Convex checks the session
 * again on every read of a case, the first screen's own (firstReads.ts) included, and an open page notices an ended
 * session at once (SessionKeeper). A no is never remembered, and sign-in pages and data routes ask each time.
 */
export async function signedInLately(request: NextRequest, session: Session, now: number = Date.now()): Promise<boolean> {
  const token = await session.getToken();
  if (!token) return false;
  const key = createHash("sha256").update(token).digest("base64");
  const at = asked.get(key);
  if (at !== undefined && now - at < REMEMBERED_MS) return true;
  asked.delete(key);
  if (!justRenewed(request, token) && !(await session.isAuthenticated())) return false;
  if (asked.size >= MOST) asked.delete(asked.keys().next().value!);
  asked.set(key, now);
  return true;
}
