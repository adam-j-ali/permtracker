/**
 * A signed-in page's first-screen queries, read on its server so the person's own figures are in the first HTML
 * instead of waiting for the scripts, the socket and the sign-in (useFirstQuery takes them, then listens as ever).
 * The page holding them is rendered for this request alone (dynamic = "force-dynamic") and answered private,
 * no-store: what's read here is one person's.
 */
import "server-only";

import { headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { getFunctionName, type FunctionReference } from "convex/server";

import { api } from "@convex/_generated/api";
import { firstReadKey, type FirstReads } from "@/lib/firstReadKey";
import { sideOf } from "@/lib/audience";

/** Past this the page is left to the browser's own queries, so a slow read never holds the page back. */
const DEADLINE_MS = 800;
/** A longer answer (a firm with hundreds of cases) would weigh the document more than it saves: the browser asks. */
export const MOST_CHARS = 40_000;
/** On a case and never drawn by a first screen, so never written into a document. */
const NEVER_SENT = new Set([
  "employerFein", "notes", "recruitmentNotes", "documents", "jobDescription", "tags",
  // The profile's keys to the person's Google account and devices. lib/profileKeys drops the Google ones at the source;
  // this holds whatever a query answers.
  "googleAccessToken", "googleRefreshToken", "googleTokenExpiry", "googleScopes", "googleEmail", "pushSubscription",
]);

/** The value without the fields above, however deep they sit. */
const trim = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(trim)
    : value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype
      ? Object.fromEntries(Object.entries(value).filter(([k]) => !NEVER_SENT.has(k)).map(([k, v]) => [k, trim(v)]))
      : value;

export async function readFirstScreen(queries: readonly FunctionReference<"query">[]): Promise<FirstReads | null> {
  try {
    // A move inside the app has these already, live: only a loaded document reads them.
    if ((await headers()).get("sec-fetch-dest") !== "document") return null;
    const token = await convexAuthNextjsToken();
    if (!token) return null;
    const all = [api.users.currentUser, api.users.currentUserProfile, ...queries];
    const read = Promise.all(all.map((q) => fetchQuery(q, {}, { token })));
    const values = await Promise.race([read, new Promise<null>((resolve) => setTimeout(resolve, DEADLINE_MS, null))]);
    const [me, profile] = (values ?? []) as [{ _id?: string } | null | undefined, (Parameters<typeof sideOf>[0] & { privacyModeEnabled?: boolean }) | null | undefined];
    // A session that ended answers every query empty, which would read as an account with nothing in it. With the
    // account's screen mask on, a browser that hasn't learned of it yet would paint the details bare: it asks itself.
    if (!values || !me?._id || profile?.privacyModeEnabled || sideOf(profile) === "waiting") return null;
    const kept = all.map((q, i) => [firstReadKey(getFunctionName(q)), trim(values[i])] as const);
    return { owner: me._id, values: Object.fromEntries(kept.filter(([, v]) => (JSON.stringify(v)?.length ?? 0) <= MOST_CHARS)) };
  } catch (error) {
    unstable_rethrow(error);
    console.error("[first reads]", error instanceof Error ? error.message : error);
    return null;
  }
}
