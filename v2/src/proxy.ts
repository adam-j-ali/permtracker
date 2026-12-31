import {
  convexAuthNextjsMiddleware,
  createRouteMatcher,
  nextjsMiddlewareRedirect,
} from "@convex-dev/auth/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { refuseAuthPost } from "@/lib/auth/authGate";
import { afterSignIn, loginHrefFor } from "@/lib/auth/returnTo";
import { KEEP_COOKIE, KEEP_SECONDS, KEEP_SIGNED_IN_OPEN } from "@/lib/auth/keepSignedIn";
import { isGoogleSignInCode } from "@/lib/auth/googleCode";
import { googleWindowReturn } from "@/lib/auth/googleWindowReturn";
import { lockedGoogleAnswer } from "@/lib/auth/lockedGoogle";
import { noteSentTokens, signedInLately } from "@/lib/auth/recentSignIn";
import { TOKEN_COOKIE } from "@/lib/auth/tokenCookie";
import { SIGNED_IN_SECTIONS, isSignedInPath } from "@/lib/auth/signedInSections";
import { isNearFamily, nearAddress } from "@/lib/nearAddress";

// Protected routes (auth required) — unknown routes fall through to Next.js (404 naturally)
const isProtectedRoute = createRouteMatcher([
  // Each signed-in section and every page under it.
  ...SIGNED_IN_SECTIONS.flatMap((section) => [section, `${section}/(.*)`]),
  // Protected API routes
  "/api/chat",
  "/api/chat/(.*)",
  "/api/google/connect",
  "/api/google/disconnect",
]);

// Auth routes (should redirect to dashboard if already logged in)
const isAuthRoute = createRouteMatcher(["/login", "/signup"]);

// The installed app's opening page (manifest start_url): an attorney signed in goes to the dashboard, anyone
// else to the homepage. It had opened /dashboard for everyone, so a person who added a bulletin or case page to
// an iPhone's home screen (which iOS needs before it delivers a notification) met the sign-in page.
const isStartRoute = createRouteMatcher(["/start"]);

// @convex-dev/auth mounts its handlers at the single /api/auth path (confirmed
// by reading the package source — shouldProxyAuthAction matches only exact path
// with/without trailing slash). All flows (signUp, signIn, reset, OTP verify,
// signOut) go through this one endpoint, distinguished by body.action + body.flow.
// A token refresh is a POST here too (auth:signIn with a refreshToken); the
// sign-in limits skip it, so they never throttle normal page use.
const isConvexAuthApiRoute = createRouteMatcher(["/api/auth", "/api/auth/"]);

/**
 * Next 16 renamed this file convention from `middleware.ts` to `proxy.ts` and
 * the export from `default` to a named `proxy`. Convex Auth still documents
 * only the default export, so both are exported from one handler: the default
 * keeps Convex Auth's documented shape, and the named export is what Next 16
 * looks for.
 *
 * Without the named export the build emits `middleware.js` down the legacy
 * path while `Collecting build traces` looks for `proxy.js.nft.json`, and a
 * clean build fails with ENOENT after compiling successfully.
 */
const authWith = (cookieConfig: { maxAge: number | null }) => convexAuthNextjsMiddleware(
  async (request, { convexAuth }) => {
    const needsAuth = isProtectedRoute(request);
    const isAuth = isAuthRoute(request);

    if (isStartRoute(request)) {
      return nextjsMiddlewareRedirect(request, (await convexAuth.isAuthenticated()) ? "/dashboard" : "/");
    }

    // Skip auth check for routes that don't need it
    if (!needsAuth && !isAuth) {
      return;
    }

    const isAuthenticated = await (isSignedInPath(request.nextUrl.pathname) ? signedInLately(request, convexAuth) : convexAuth.isAuthenticated());

    // Redirect authenticated users away from login/signup pages. One who chose
    // "Save as a case" under the deadline calculator goes straight to the
    // new-case form with those dates (src/lib/carriedCase.ts).
    // A `?next=` page wins (an email link that met sign-in on another tab), then the calculator's dates.
    if (isAuth && isAuthenticated) {
      return nextjsMiddlewareRedirect(request, afterSignIn("login", request.nextUrl.search, ""));
    }

    // Redirect unauthenticated users to login (for protected routes only)
    // The page asked for comes back after sign-in (src/lib/auth/returnTo.ts); its #section rides along in
    // the browser, which keeps a fragment across a redirect. API routes get plain sign-in.
    if (needsAuth && !isAuthenticated) {
      const { pathname, search } = request.nextUrl;
      return nextjsMiddlewareRedirect(request, pathname.startsWith("/api/") ? "/login" : loginHrefFor(`${pathname}${search}`));
    }
  },
  {
    // Prevent Convex Auth from intercepting the Calendar OAuth callback
    // We have our own /api/google/callback route that handles Calendar OAuth separately
    shouldHandleCode: (request) => {
      // Don't let Convex Auth handle the code parameter for our Calendar OAuth callback
      if (request.nextUrl.pathname === "/api/google/callback") {
        return false;
      }
      // Google sign-in's own code alone: any other `?code=` belongs to the page (src/lib/auth/googleCode.ts).
      return isGoogleSignInCode(request.nextUrl.searchParams.get("code"));
    },
    cookieConfig,
  }
);
// The session's cookies end with the browser, or last as long as the session for a device that asked to be kept in.
const auth = authWith({ maxAge: null });
const keptAuth = authWith({ maxAge: KEEP_SECONDS });

/**
 * The mark goes out again with the session's own cookies, from here: one a page writes is cut to seven days on an iPhone,
 * and with it gone the session would end with the browser. A sign-out empties the cookies, so it never gets the mark.
 */
function keepMark(answer: Response, https: boolean): void {
  const written = answer.headers.getSetCookie().some((line) => {
    const [name = "", value = ""] = line.split(";", 1)[0]!.split("=");
    return TOKEN_COOKIE.test(name) && value !== "";
  });
  if (written) answer.headers.append("Set-Cookie", `${KEEP_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${KEEP_SECONDS}${https ? "; Secure" : ""}`);
}

/**
 * Sign-in limits first: Convex Auth's middleware answers /api/auth itself
 * before it calls the handler above, so a check placed inside that handler
 * never ran for a sign-in (src/lib/auth/authGate.ts).
 */
async function handler(request: NextRequest, event: NextFetchEvent) {
  // A near address answers before anything else. A public address the rule leaves alone needs nothing from here,
  // unless it carries the code Google sign-in lands with.
  const { pathname } = request.nextUrl;
  if (isNearFamily(pathname)) {
    const near = nearAddress(pathname);
    if (near) {
      const to = new URL(near, request.url);
      to.search = request.nextUrl.search;
      return NextResponse.redirect(to, 308);
    }
    if (!request.nextUrl.searchParams.has("code")) return NextResponse.next();
  }
  if (request.method === "POST" && isConvexAuthApiRoute(request)) {
    const refused = await refuseAuthPost(request);
    if (refused) return refused;
  }
  noteSentTokens(request);
  const keep = KEEP_SIGNED_IN_OPEN && request.cookies.get(KEEP_COOKIE)?.value === "1";
  const answer = await (keep ? keptAuth : auth)(request, event);
  if (keep && answer) keepMark(answer, request.nextUrl.hostname !== "localhost");
  const locked = await lockedGoogleAnswer(request, answer);
  return googleWindowReturn(request, locked ?? answer, locked !== null);
}

export default handler;
export const proxy = handler;

export const config = {
  // ONLY WHERE THIS FILE HAS WORK TO DO. Matching every non-file path would
  // run the login check on every public page and every cached hit before the
  // page cache could answer, which is most requests, on pages with no login
  // at all. Public pages are static or ISR and need nothing from here.
  //
  // What still must run through it: the authenticated app (redirect to
  // /login), /login and /signup (redirect to /dashboard), the Convex Auth
  // endpoint and its IP rate limit, the chat and Google-calendar routes, and
  // any path carrying ?code= - that is where Convex Auth's OAuth exchange
  // lands after Google sign-in, and it is matched by query, not by path.
  matcher: [
    "/dashboard/:path*",
    "/cases/:path*",
    "/calendar/:path*",
    "/timeline/:path*",
    "/settings/:path*",
    "/notifications/:path*",
    "/admin/:path*",
    "/login",
    "/signup",
    "/start",
    "/api/auth/:path*",
    "/api/chat/:path*",
    "/api/google/:path*",
    // Settings > API keys reads its usage here with the signed-in session.
    "/api/developer/:path*",
    // The green card tab and the dashboard read the sample's figures for the account's own receipts here.
    "/api/my-receipts",
    // A case's file opens here with its owner's session.
    "/api/case-documents/:path*",
    // The public lookup boxes read the signed-in person's own numbers here, so the session is refreshed first.
    "/api/my-numbers",
    // A follow form reads the account's proved address and sends its follow with the session here.
    "/api/follow",
    // Settings reads where the account's own numbers stand here, with the signed-in session.
    "/api/account-numbers",
    // An H-1B or H-2 case page reads its employer's record here with the signed-in session.
    "/api/case-employer",
    // The admin's sandbox session for USCIS's demo (src/lib/uscis/sandboxSession.ts): the button that starts it, and the
    // lookup only for a browser carrying its cookie, so the session is fresh there and no visitor's lookup runs here.
    "/api/uscis-sandbox",
    { source: "/uscis-case-status", has: [{ type: "cookie", key: "pt_uscis_sandbox" }] },
    { source: "/api/uscis-case-status", has: [{ type: "cookie", key: "pt_uscis_sandbox" }] },
    // Addresses that are nearly one of ours (src/lib/nearAddress.ts), by the first part of each.
    "/employers/:name",
    "/employer/:name",
    "/company/:name",
    "/perm-sponsors/:name",
    "/h1b-employers/:name",
    "/perm-states/:state",
    "/i485-by-field-office/:office",
    "/n400-by-field-office/:office",
    "/uscis-field-offices/:office",
    "/uscis-case-status/:words",
    "/uscis-processing-times/:form/:rest*",
    "/visa-bulletin/:line/:rest*",
    "/uscis-receipt-blocks/:block/:rest*",
    { source: "/:path*", has: [{ type: "query", key: "code" }] },
  ],
};
