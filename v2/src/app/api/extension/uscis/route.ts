import { NextResponse } from "next/server";
import { fetchMutation } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { apiError } from "@/lib/api/route";
import { accountFor, extensionSession, sessionCors } from "@/lib/extension/server";
import { READING_POLICY } from "@/lib/extension/readingPolicy";
import { capReads, leftOverLine, parseUscisRequest, readsFromCapture } from "@/lib/extension/uscisRequest";
import { caseBody, keyPaths } from "@/lib/uscis/scrub";

export const dynamic = "force-dynamic";

/**
 * POST /api/extension/uscis: a signed-in browser's reading of the person's own USCIS account. The body is one of
 * `{ "do": "consent", version }`, `{ "do": "capture", items }` (what the person's own page received, scrubbed in their
 * browser, each answer's body alone: the address it came from stays there), the older `{ "do": "save", reads }`, or
 * `{ "do": "off", deleteSaved }` (src/lib/extension/uscisRequest.ts).
 * A capture is scrubbed again and read here, so a change in USCIS's layout is fixed on the site with no new extension;
 * each request goes to its Convex function in convex/uscisAccountReads.ts, the one save path, which refuses everything
 * while Convex's USCIS_ACCOUNT_READING isn't "on" and checks every field once more. A save's answer carries the
 * reading's timing (READING_POLICY). Only labels are ever logged, never a value.
 */
export async function POST(request: Request): Promise<Response> {
  const cors = sessionCors(request.headers.get("origin"));
  const session = await extensionSession(request);
  if (!session.ok) return session.response;

  let text = "";
  try {
    text = await request.text();
  } catch {
    // A body that can't be read is an empty one: the parser below refuses it as a 400.
  }
  const parsed = parseUscisRequest(text);
  if (!parsed.ok) return apiError(400, "bad_request", parsed.message, { headers: cors });

  try {
    if (!(await accountFor(session.tokenHash))) {
      return apiError(401, "signed_out", "This browser is signed out. Sign in again from the extension.", { headers: cors });
    }
    const tokenHash = session.tokenHash;
    const req = parsed.value;
    let result: { ok: boolean; message: string };
    if (req.do === "consent") {
      result = await fetchMutation(api.uscisAccountReads.consentFromExtension, { tokenHash, version: req.version });
    } else if (req.do === "session") {
      result = await fetchMutation(api.uscisAccountReads.sessionFromExtension, { tokenHash, background: req.background, signedIn: req.signedIn });
    } else if (req.do === "off") {
      result = await fetchMutation(api.uscisAccountReads.turnOffFromExtension, { tokenHash, deleteSaved: req.deleteSaved });
    } else {
      // More receipts than one save carries: the ones USCIS touched most recently go, and the answer says how many didn't.
      const { reads, left } = req.do === "save" ? { reads: req.reads, left: 0 } : capReads(readsFromCapture(req.items));
      if (req.do === "capture") {
        // USCIS's layout, learned from labels alone: which fields an account's answers carry, never what they hold.
        const labels = new Set(req.items.flatMap((i) => keyPaths(caseBody(i.body))));
        console.log("[extension] uscis layout", [...labels].sort().join(" ").slice(0, 4_000));
      }
      // A page with no case on it is nothing to save, never a refusal: a refusal (422) turns reading off.
      result = reads.length === 0 ? { ok: true, message: "No cases on that page." } : await fetchMutation(api.uscisAccountReads.saveFromExtension, { tokenHash, reads });
      if (result.ok && left > 0) result = { ...result, message: `${result.message}${leftOverLine(left)}` };
    }
    return NextResponse.json(
      { data: req.do === "consent" || req.do === "off" || req.do === "session" ? result : { ...result, policy: READING_POLICY } },
      { status: result.ok ? 200 : 422, headers: { ...cors, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
    );
  } catch (err) {
    console.error("[extension] USCIS reading failed", err instanceof Error ? err.message : err);
    return apiError(503, "unavailable", "PERM Tracker couldn't save that just now. Try again in a minute.", { retryAfter: 60, headers: cors });
  }
}

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: sessionCors(request.headers.get("origin")) });
}
