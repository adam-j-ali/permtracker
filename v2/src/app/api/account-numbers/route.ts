import { NextResponse } from "next/server";
import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { readNumberStatuses } from "@/lib/db/numberStatuses";

export const dynamic = "force-dynamic";

/**
 * POST /api/account-numbers { search?, page, perPage }
 *
 * Where one page of the signed-in account's own numbers stands in our records, for the list in Settings
 * (src/lib/numberStatuses.ts). The numbers come from the list Convex keeps for the person's own session
 * (convex/accountNumbers.ts), never from the request; signed out answers 401. A search can hold a client's name, so
 * it travels in the body, out of every address and log. Nothing is written, and nothing is cached.
 */
const HEADERS = { "Cache-Control": "private, no-store" };
const refuse = (status: number, message: string) => NextResponse.json({ ok: false, message }, { status, headers: HEADERS });

export async function POST(request: Request): Promise<NextResponse> {
  const token = await convexAuthNextjsToken().catch((error: unknown) => {
    console.warn("[account-numbers] couldn't read the session:", String(error));
    return undefined;
  });
  if (!token) return refuse(401, "Sign in to see your numbers.");

  const asked = (await request.json().catch(() => null)) as { search?: unknown; page?: unknown; perPage?: unknown } | null;
  if (typeof asked?.page !== "number" || typeof asked.perPage !== "number") return refuse(400, "Malformed request.");
  const search = typeof asked.search === "string" ? asked.search : undefined;
  try {
    const list = await fetchQuery(api.accountNumbers.list, { search, page: asked.page, perPage: asked.perPage }, { token });
    if (!list) return refuse(401, "Sign in to see your numbers.");
    const cases = list.rows.filter((r) => r.kind === "case" && !r.live).map((r) => r.number);
    const receipts = list.rows.filter((r) => r.kind === "receipt").map((r) => r.number);
    return NextResponse.json(await readNumberStatuses(cases, receipts), { headers: HEADERS });
  } catch (error) {
    console.error("[account-numbers] couldn't read the statuses:", String(error));
    return refuse(503, "Your numbers couldn't be read just now.");
  }
}
