import { isAuthenticatedNextjs } from "@convex-dev/auth/nextjs/server";
import { NextResponse } from "next/server";

import { readDolRecord } from "@/lib/db/dolRecord";
import { fillsFromDol } from "@/lib/dolCarried";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";

/**
 * GET /api/my-road/record?case=: DOL's public record for a PERM case, wage request, LCA, H-2 or CW-1 number someone put on their own
 * road, to fill its step (src/lib/myCase/fillFromDol.ts): the employer, the job title, the filed and decided days and
 * DOL's status, read the way the public case page reads them. With no record yet, the day DOL's number itself carries
 * (G-100-26212-... is July 31, 2026) stands in as the filing day. An LCA's place and pay come beside it, for its step on
 * a saved H-1B (src/components/lca/SavedLcaPay.tsx). Public data only; a failed read answers 503, never an
 * empty record, and never asks DOL live (the sweep does).
 */
export const revalidate = 0;

const CACHED = { "Cache-Control": "private, max-age=300" };

export async function GET(req: Request): Promise<Response> {
  const raw = (new URL(req.url).searchParams.get("case") ?? "").slice(0, 64);
  const caseNumber = tidyCaseNumber(raw).toUpperCase();
  if (!fillsFromDol(caseNumber)) return NextResponse.json({ error: "Not a PERM case, wage request, LCA, H-2 or CW-1 number." }, { status: 400 });
  if (!(await isAuthenticatedNextjs())) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  try {
    return NextResponse.json(await readDolRecord(caseNumber), { headers: CACHED });
  } catch {
    return NextResponse.json({ error: "DOL's record couldn't be read just now." }, { status: 503 });
  }
}
