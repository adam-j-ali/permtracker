import { NextResponse } from "next/server";
import { fetchMutation } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { apiError } from "@/lib/api/route";
import { accountFor, extensionSession, sessionCors } from "@/lib/extension/server";
import { parseUscisRequest } from "@/lib/extension/uscisRequest";

export const dynamic = "force-dynamic";

/**
 * POST /api/extension/uscis: a signed-in browser's reading of the person's own USCIS account. The body is one of
 * `{ "do": "consent", version }`, `{ "do": "save", reads }` or `{ "do": "off", deleteSaved }`
 * (src/lib/extension/uscisRequest.ts); each goes to its Convex function in convex/uscisAccountReads.ts, the one save
 * path, which refuses everything while Convex's USCIS_ACCOUNT_READING isn't "on". What arrives was stripped of every
 * identifier in the person's browser, and Convex scrubs it again.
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
    const result =
      req.do === "consent"
        ? await fetchMutation(api.uscisAccountReads.consentFromExtension, { tokenHash, version: req.version })
        : req.do === "save"
          ? await fetchMutation(api.uscisAccountReads.saveFromExtension, { tokenHash, reads: req.reads })
          : await fetchMutation(api.uscisAccountReads.turnOffFromExtension, { tokenHash, deleteSaved: req.deleteSaved });
    return NextResponse.json(
      { data: result },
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
