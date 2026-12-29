import { createHash } from "node:crypto";

/** How long a session's yes stands before Convex is asked again. */
export const REMEMBERED_MS = 60_000;
const MOST = 5_000;
const asked = new Map<string, number>();

interface Session {
  getToken: () => Promise<string | undefined>;
  isAuthenticated: () => Promise<boolean>;
}

/**
 * Whether the browser asking for a signed-in PAGE is signed in, with a yes remembered for REMEMBERED_MS: every move
 * between the app's pages waited on this question before it was answered. For pages alone, whose HTML holds nothing of
 * the account: Convex checks the session again on every read of a case, and an open page notices an ended session at
 * once (SessionKeeper). A no is never remembered, and sign-in pages and data routes ask each time.
 */
export async function signedInLately(session: Session, now: number = Date.now()): Promise<boolean> {
  const token = await session.getToken();
  if (!token) return false;
  const key = createHash("sha256").update(token).digest("base64");
  const at = asked.get(key);
  if (at !== undefined && now - at < REMEMBERED_MS) return true;
  asked.delete(key);
  if (!(await session.isAuthenticated())) return false;
  if (asked.size >= MOST) asked.delete(asked.keys().next().value!);
  asked.set(key, now);
  return true;
}
