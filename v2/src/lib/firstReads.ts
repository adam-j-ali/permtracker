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
/**
 * What the first screen draws of each answer. Nothing else goes into the document: a case carries its client's details
 * and a profile the keys to its person's Google account and devices. A part that draws another field names it here.
 */
const DRAWN: Readonly<Record<string, readonly string[] | "all">> = {
  "users:currentUser": ["_id", "_creationTime", "name"],
  "users:currentUserProfile": ["_id", "_creationTime", "createdAt", "jobTitle"],
  "dashboard:getSummary": "all",
  "dashboard:getDeadlines": "all",
  "cases:list": ["isSample"],
};

function drawn(name: string, value: unknown): unknown {
  const fields = DRAWN[name];
  if (fields === undefined) throw new Error(`${name} has no entry in DRAWN`);
  if (fields === "all" || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((v) => drawn(name, v));
  return Object.fromEntries(Object.entries(value).filter(([field]) => fields.includes(field)));
}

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
    const kept = all.map((q, i) => [firstReadKey(getFunctionName(q)), drawn(getFunctionName(q), values[i])] as const);
    return { owner: me._id, values: Object.fromEntries(kept.filter(([, v]) => (JSON.stringify(v)?.length ?? 0) <= MOST_CHARS)) };
  } catch (error) {
    unstable_rethrow(error);
    console.error("[first reads]", error instanceof Error ? error.message : error);
    return null;
  }
}
