/**
 * Where Google sends its Cross-Account Protection events: one signed token a request, as the whole body. Convex checks
 * and acts on it (convex/googleSecurityEvents.ts); this passes it on and answers in Google's own terms: 202 taken, 400
 * refused, and a 5xx to be sent it again. It answers 404 while the feature is off. What can't be a token of Google's is
 * refused here, without asking Convex.
 */
import { fetchAction } from "convex/nextjs";

import { captureError } from "@/lib/sentry";
import { api } from "@convex/_generated/api";
import { keyNamedBy, TOKEN_MAX_CHARS } from "@convex/lib/googleSecurityToken";

const STATUS = { off: 404, taken: 202, refused: 400, later: 503 } as const;
const answer = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request): Promise<Response> {
  if (Number(request.headers.get("content-length") ?? 0) > TOKEN_MAX_CHARS) return answer(400);
  try {
    const token = (await request.text()).trim();
    if (!keyNamedBy(token)) return answer(400);
    return answer(STATUS[await fetchAction(api.googleSecurityEvents.receive, { token, serverSecret: process.env.API_SERVER_SECRET })]);
  } catch (error) {
    captureError(error, { operation: "googleSecurityEvents.pass" });
    return answer(503);
  }
}
