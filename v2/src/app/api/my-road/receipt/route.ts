import { NextResponse } from "next/server";

import { readStored } from "@/lib/db/uscisCaseStatus";
import { getReceiptLastStatus, getReceiptVisits } from "@/lib/db/uscisSample";

/**
 * GET /api/my-road/receipt?r=: what our records already say about a USCIS receipt someone is putting on their own road,
 * so the box names its form instead of asking and shows its status the way the public lookup does: the form, USCIS's
 * newest status and the day USCIS's own words give for it ("As of September 1, 2026, ..."), and the day USCIS received
 * it. USCIS's case status API first, then our sample's reading of USCIS's page; nothing when neither has seen it.
 * The same facts the public lookup shows for a typed receipt; a failed read answers 503, never "not seen".
 */
export const revalidate = 0;

const RECEIPT = /^[A-Z]{3}\d{10}$/;
const RECEIVED = /^Case Was Received\b/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: Request): Promise<Response> {
  const r = (new URL(req.url).searchParams.get("r") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 13);
  if (!RECEIPT.test(r)) return NextResponse.json({ error: "A USCIS receipt is three letters and ten digits." }, { status: 400 });
  try {
    const api = await readStored(r);
    const seen = await getReceiptLastStatus(r);
    const visits = seen ? await getReceiptVisits(r, seen) : null;
    const steps = visits?.source === "history" ? visits.visits : [];
    const newest = steps.at(-1) ?? null;
    const received = steps.find((v) => RECEIVED.test(v.status))?.firstSeen ?? null;
    const form = api?.formType ?? seen?.form ?? null;
    const status = api?.statusText ?? seen?.status ?? null;
    if (!form && !status) return NextResponse.json({ known: false }, { headers: { "Cache-Control": "private, max-age=120" } });
    return NextResponse.json(
      {
        known: true,
        form,
        status,
        // USCIS's own day for the newest status, when its history says it.
        statusOn: newest && newest.status === status && newest.firstSeen && DAY.test(newest.firstSeen) ? newest.firstSeen : null,
        receivedOn: received && DAY.test(received) ? received : null,
        checkedOn: seen?.checked_on ?? null,
      },
      { headers: { "Cache-Control": "private, max-age=120" } },
    );
  } catch {
    return NextResponse.json({ error: "Our records couldn't be read just now." }, { status: 503 });
  }
}
