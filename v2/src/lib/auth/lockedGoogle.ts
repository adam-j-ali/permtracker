/**
 * A Google sign-in the server refused because the admin locked the account. Convex Auth's middleware answers any failed
 * exchange the same way: it goes on to the page asked for with the sign-in cookies cleared. So the proxy asks why, and
 * sends a locked account to the sign-in page, which says so (`?locked=1`).
 */
import { fetchQuery } from "convex/nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { api } from "@convex/_generated/api";
import { isGoogleSignInCode } from "@/lib/auth/googleCode";
import { TOKEN_COOKIE } from "@/lib/auth/tokenCookie";

const VERIFIER = /__convexAuthOAuthVerifier$/;

/** The way to the sign-in page's words for a locked account, or null when that isn't why the sign-in ended. */
export async function lockedGoogleAnswer(request: NextRequest, answer: Response | undefined | null | void): Promise<NextResponse | null> {
  const code = request.nextUrl.searchParams.get("code");
  if (request.method !== "GET" || !isGoogleSignInCode(code) || !(answer instanceof NextResponse) || !answer.headers.has("location")) return null;
  const set = answer.cookies.getAll();
  if (set.some((c) => TOKEN_COOKIE.test(c.name) && c.value)) return null;
  const verifier = request.cookies.getAll().find((c) => VERIFIER.test(c.name))?.value;
  if (!verifier) return null;
  try {
    if (!(await fetchQuery(api.accountLock.googleSignInLocked, { code: code!, verifier }))) return null;
  } catch {
    // The sign-in is refused either way; the page says only that it didn't finish.
    return null;
  }
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "?locked=1";
  const locked = NextResponse.redirect(url);
  for (const cookie of set) locked.cookies.set(cookie);
  return locked;
}
