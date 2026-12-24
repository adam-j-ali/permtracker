import { NextResponse } from "next/server";
import { fetchMutation } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { apiError } from "@/lib/api/route";
import { accountFor, extensionSession, sessionCors } from "@/lib/extension/server";
import { parseVisaRequest } from "@/lib/extension/visaRequest";

export const dynamic = "force-dynamic";

/**
 * POST /api/extension/visa: a signed-in browser's reading of the visa status page the person is looking at. The body is
 * `{ "do": "consent", version }`, `{ "do": "save", status, … }`, `{ "do": "note", what }` or `{ "do": "off", deleteSaved }`
 * (src/lib/extension/visaRequest.ts); each goes to its function in convex/visaStatus.ts, which refuses every save while
 * Convex's VISA_STATUS_OPEN isn't "on". Nothing from the body is ever logged.
 */
export async function POST(request: Request): Promise<Response> {
  const cors = sessionCors(request.headers.get("origin"));
  const session = await extensionSession(request);
  if (!session.ok) return session.response;

  const text = await request.text().catch(() => "");
  const req = parseVisaRequest(text);
  if (!req) return apiError(400, "bad_request", "That isn't in the shape the extension sends, so nothing was saved. Update the extension and try again.", { headers: cors });

  const { tokenHash } = session;
  try {
    if (!(await accountFor(tokenHash))) {
      return apiError(401, "signed_out", "This browser is signed out. Sign in again from the extension.", { headers: cors });
    }
    let result: { ok: boolean; message: string };
    if (req.do === "consent") {
      result = await fetchMutation(api.visaStatus.consentFromExtension, { tokenHash, version: req.version });
    } else if (req.do === "off") {
      result = await fetchMutation(api.visaStatus.turnOffFromExtension, { tokenHash, deleteSaved: req.deleteSaved });
    } else if (req.do === "note") {
      result = await fetchMutation(api.visaStatus.noteFromExtension, { tokenHash, what: req.what });
    } else {
      const { status, kind, statedOn, createdOn, caseNumber, caseId } = req;
      result = await fetchMutation(api.visaStatus.saveFromExtension, { tokenHash, status, kind, statedOn, createdOn, caseNumber, caseId });
    }
    return NextResponse.json({ data: result }, { status: result.ok ? 200 : 422, headers: { ...cors, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  } catch {
    // The error isn't logged: its text could repeat the arguments, a case number among them.
    console.error("[extension] visa status save failed");
    return apiError(503, "unavailable", "PERM Tracker couldn't save that just now. Try again in a minute.", { retryAfter: 60, headers: cors });
  }
}

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: sessionCors(request.headers.get("origin")) });
}
