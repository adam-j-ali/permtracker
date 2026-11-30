import { NextResponse } from "next/server";
import { fetchMutation } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { apiError } from "@/lib/api/route";
import {
  accountFor,
  extensionSession,
  readBulletinLine,
  SAVED_RECEIPT_SOURCE,
  savedReceipts,
  sessionCors,
  type BulletinLineAnswer,
} from "@/lib/extension/server";
import { SITE_URL } from "@/lib/constants/site";
import { softFail } from "@/lib/softRead";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

/**
 * GET /api/extension/account: a signed-in browser's account (convex/extensionLink.ts `account`), with each saved
 * receipt's last status in our sample and each saved case's bulletin line, in one answer.
 */
export async function GET(request: Request): Promise<Response> {
  const cors = sessionCors(request.headers.get("origin"));
  const session = await extensionSession(request);
  if (!session.ok) return session.response;
  let account;
  try {
    account = await accountFor(session.tokenHash);
  } catch (err) {
    console.error("[extension] account read failed", err instanceof Error ? err.message : err);
    return apiError(503, "unavailable", "PERM Tracker couldn't read your account just now. Try again in a minute.", { retryAfter: 60, headers: cors });
  }
  if (!account) return apiError(401, "signed_out", "This browser is signed out. Sign in again from the extension.", { headers: cors });

  const receipts = account.cases.flatMap((c) => c.receipts.map((r) => r.receipt));
  const lines = new Map<string, { category: string; country: string }>();
  for (const c of account.cases) if (c.bulletinLine) lines.set(`${c.bulletinLine.category}:${c.bulletinLine.country}`, c.bulletinLine);
  const [saved, bulletin] = await Promise.all([
    savedReceipts(receipts),
    Promise.all(
      [...lines].map(async ([key, l]): Promise<[string, BulletinLineAnswer | null]> => {
        const r = await readBulletinLine(l.category, l.country).catch(softFail("extension.bulletinLine", null));
        return [key, r?.ok ? r.data : null];
      }),
    ),
  ]);
  return NextResponse.json(
    {
      data: { ...account, receipts: saved, bulletin: Object.fromEntries(bulletin) },
      meta: { source: `Your PERM Tracker account, and ${SAVED_RECEIPT_SOURCE}`, asOf: null, url: `${SITE_URL}/dashboard` },
    },
    { headers: { ...cors, ...NO_STORE } },
  );
}

/** DELETE /api/extension/account: sign this browser out. */
export async function DELETE(request: Request): Promise<Response> {
  const cors = sessionCors(request.headers.get("origin"));
  const session = await extensionSession(request);
  if (!session.ok) return session.response;
  try {
    await fetchMutation(api.extensionLink.disconnect, { tokenHash: session.tokenHash });
  } catch (err) {
    console.error("[extension] sign-out failed", err instanceof Error ? err.message : err);
    return apiError(503, "unavailable", "PERM Tracker couldn't sign this browser out just now. Try again in a minute.", { retryAfter: 60, headers: cors });
  }
  return new Response(null, { status: 204, headers: { ...cors, ...NO_STORE } });
}

export function OPTIONS(request: Request): Response {
  return new Response(null, { status: 204, headers: sessionCors(request.headers.get("origin")) });
}
