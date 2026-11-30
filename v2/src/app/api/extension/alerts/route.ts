import { NextResponse } from "next/server";
import { fetchMutation } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { apiError } from "@/lib/api/route";
import { parseAlertRequest } from "@/lib/extension/alertRequest";
import { accountFor, extensionSession, sessionCors } from "@/lib/extension/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/extension/alerts: a signed-in browser watches or stops something, by the account's own address.
 * The body is one of `{ "do": "saved", caseId, enabled }`, `{ "do": "watch", kind: "case" | "receipt", number }` or
 * `{ "do": "stop", kind, id }` (src/lib/extension/alertRequest.ts). Each goes through the rule the site already has
 * for it (convex/extensionLink.ts).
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
  const parsed = parseAlertRequest(text);
  if (!parsed.ok) return apiError(400, "bad_request", parsed.message, { headers: cors });

  try {
    // The expiry is this server's clock to judge, as for an API key.
    if (!(await accountFor(session.tokenHash))) {
      return apiError(401, "signed_out", "This browser is signed out. Sign in again from the extension.", { headers: cors });
    }
    const tokenHash = session.tokenHash;
    const req = parsed.value;
    const result =
      req.do === "saved"
        ? await fetchMutation(api.extensionLink.setCaseWatch, { tokenHash, caseId: req.caseId, enabled: req.enabled })
        : req.do === "watch"
          ? await fetchMutation(api.extensionLink.watch, { tokenHash, kind: req.kind, number: req.number })
          : await fetchMutation(api.extensionLink.stop, { tokenHash, kind: req.kind, id: req.id });
    return NextResponse.json(
      { data: result },
      { status: result.ok ? 200 : 422, headers: { ...cors, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } },
    );
  } catch (err) {
    console.error("[extension] alert change failed", err instanceof Error ? err.message : err);
    return apiError(503, "unavailable", "PERM Tracker couldn't save that just now. Try again in a minute.", { retryAfter: 60, headers: cors });
  }
}

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: sessionCors(request.headers.get("origin")) });
}
