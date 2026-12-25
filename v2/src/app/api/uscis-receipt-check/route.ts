import { NextResponse } from "next/server";

import { secretMatches } from "@/lib/secretMatch";
import { sandboxDemoOpen } from "@/lib/uscis/demoOpen";
import { checkReceipts } from "@/lib/uscis/receiptCheck";
import { SANDBOX_KNOWN_RECEIPT, SANDBOX_UNKNOWN_RECEIPT } from "@/lib/uscis/sandboxReceipts";
import { SANDBOX_CALLER_HEADER } from "@/lib/uscis/torchClient";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "no-store" };
const TOLD_MAX = 200;

/**
 * POST /api/uscis-receipt-check: the receipt-alert check run by hand against USCIS's sandbox, for
 * scripts/uscis_receipt_check.py on the server. Behind the site's own secret, and absent while the demo is closed.
 *
 * It takes no receipt numbers. The two it asks about are fixed: one the sandbox holds, for a success, and one it
 * doesn't, for an error. The body may carry `told`, the status to compare the first one with. Nothing is written to the
 * alerts and nothing is sent (src/lib/uscis/receiptCheck.ts).
 */
export async function POST(req: Request): Promise<NextResponse> {
  if (!sandboxDemoOpen()) return NextResponse.json({ error: "Not found." }, { status: 404, headers: HEADERS });
  if (!(await secretMatches(req.headers.get(SANDBOX_CALLER_HEADER), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401, headers: HEADERS });
  }
  const body = (await req.json().catch(() => null)) as { told?: unknown } | null;
  const told = typeof body?.told === "string" ? body.told.trim().slice(0, TOLD_MAX) || null : null;
  const lines = await checkReceipts([
    { receipt: SANDBOX_KNOWN_RECEIPT, told },
    { receipt: SANDBOX_UNKNOWN_RECEIPT, told: null },
  ]);
  return NextResponse.json({ lines, sent: 0 }, { headers: HEADERS });
}
