import { NextResponse } from "next/server";
import { fetchMutation } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { EXTENSION_RECEIPTS_PER_ACCOUNT } from "@convex/lib/alertBudgets";
import { apiError } from "@/lib/api/route";
import { parseReceiptRequest } from "@/lib/extension/receiptRequest";
import { extensionSession, SAVED_RECEIPT_SOURCE, sessionCors, typedReceiptAnswer } from "@/lib/extension/server";

import { TYPED_RECEIPT_STATUS_ENABLED } from "../../../../../extension/src/typedReceipt";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/**
 * POST /api/extension/receipt, body `{ "receipt": "IOE0000000000" }`: a receipt typed into a signed-in popup, with its
 * last status in our sample (the site's word and colour, USCIS's own words and the days), its block and its month.
 *
 * Only for a signed-in browser, under three limits, cheapest first: the token's shape and its minute limit
 * (`extensionSession`), then Convex charges the account's daily share and the day's ceiling across every account
 * BEFORE the sample is read (convex/extensionLink.ts `lookUpReceipt`; the numbers and why in
 * convex/lib/alertBudgets.ts). The same call adds the number to the sample's list of typed numbers by the lookup
 * page's own rule, so a number the sample hasn't read is read within minutes and the popup says so.
 *
 * A POST, so the number rides in the body and never in an address or a request log line. Off while the switch in
 * extension/src/typedReceipt.ts is off: 404 after the session checks.
 */
export async function POST(request: Request): Promise<Response> {
  const cors = sessionCors(request.headers.get("origin"));
  const session = await extensionSession(request);
  if (!session.ok) return session.response;
  if (!TYPED_RECEIPT_STATUS_ENABLED) {
    return apiError(404, "not_found", "The extension doesn't answer a receipt's status yet. The receipt page does.", { headers: cors });
  }

  let text = "";
  try {
    text = await request.text();
  } catch {
    // A body that can't be read is an empty one: the parser below refuses it as a 400.
  }
  const parsed = parseReceiptRequest(text);
  if (!parsed.ok) return apiError(400, "bad_request", parsed.message, { headers: cors });

  let charged;
  try {
    charged = await fetchMutation(api.extensionLink.lookUpReceipt, { tokenHash: session.tokenHash, receipt: parsed.receipt });
  } catch (err) {
    console.error("[extension] receipt charge failed", err instanceof Error ? err.message : err);
    return apiError(503, "unavailable", "PERM Tracker couldn't look that up just now. Try again in a minute.", { retryAfter: 60, headers: cors });
  }
  if (!charged.ok) {
    switch (charged.why) {
      case "signed_out":
        return apiError(401, "signed_out", "This browser is signed out. Sign in again from the extension.", { headers: cors });
      case "shape":
        return apiError(400, "bad_request", "That isn't a USCIS receipt number: three letters, then ten digits.", { headers: cors });
      case "account":
        return apiError(
          429,
          "rate_limited",
          `This account has looked up ${EXTENSION_RECEIPTS_PER_ACCOUNT.limit} receipts in the last 24 hours, the most for a day. The receipt page still answers it.`,
          { retryAfter: Math.max(60, Math.ceil(charged.resetInMs / 1000)), headers: cors },
        );
      case "day":
        return apiError(
          429,
          "rate_limited",
          "The extension has answered all the receipts it can for today. The receipt page still answers it.",
          { retryAfter: 3600, headers: cors },
        );
    }
  }

  let answer;
  try {
    answer = await typedReceiptAnswer(parsed.receipt);
  } catch (err) {
    console.error("[extension] receipt status read failed", err instanceof Error ? err.message : err);
    return apiError(503, "unavailable", "PERM Tracker couldn't read our receipt checks just now. Try again in a minute.", { retryAfter: 60, headers: cors });
  }
  return NextResponse.json(
    {
      data: { ...answer, joined: charged.joined, left: charged.left },
      meta: { source: SAVED_RECEIPT_SOURCE, asOf: answer.seen?.checked ?? null, url: answer.url },
    },
    { headers: { ...cors, ...NO_STORE } },
  );
}

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: sessionCors(request.headers.get("origin")) });
}
