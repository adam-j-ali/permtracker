/**
 * The proxy's last step for a Google sign-in that ran in its own window (googleWindow.ts). Convex Auth answers a good
 * code and a refused one with the same redirect, and only its cookies tell them apart, so the window's page is told here
 * how it ended. The answer's cookies are left exactly as they are.
 */
import { NextResponse, type NextRequest } from "next/server";
import { GOOGLE_WINDOW_PATH, type GoogleWindowOutcome } from "@/lib/auth/googleWindow";
import { TOKEN_COOKIE } from "@/lib/auth/tokenCookie";

export function googleWindowReturn<T>(request: NextRequest, answer: T, locked: boolean): T {
  if (request.nextUrl.pathname !== GOOGLE_WINDOW_PATH) return answer;
  if (!(answer instanceof NextResponse) || !answer.headers.has("location")) return answer;
  const signedIn = answer.cookies.getAll().some((c) => TOKEN_COOKIE.test(c.name) && c.value);
  const outcome: GoogleWindowOutcome = locked ? "locked" : signedIn ? "done" : "unfinished";
  const url = request.nextUrl.clone();
  url.search = `?ended=${outcome}`;
  answer.headers.set("location", url.toString());
  return answer;
}
