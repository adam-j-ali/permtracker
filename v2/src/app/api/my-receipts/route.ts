import { NextResponse } from "next/server";
import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import type { FunctionReturnType } from "convex/server";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import {
  OWN_RECEIPTS_MAX,
  getBlockFiguresFor,
  getBlockMixAsOf,
  getBlockMixes,
  getBlockReceivedSpans,
  getGroupsAround,
  getReceiptVisits,
  getReceiptsLastStatus,
  getSampleMonths,
  getSampleSteps,
  type ReceiptVisits,
} from "@/lib/db/uscisSample";
import { AROUND_SPAN } from "@/components/uscis/AroundNumbers";
import { RECEIPT_LAST_STATUS_SHOWN, orderGroups } from "@/lib/uscisSample";
import { blockOfReceipt, receiptFigures, type MyReceiptsPayload, type ReceiptSources } from "@/lib/myReceipts";

export const dynamic = "force-dynamic";

/**
 * GET /api/my-receipts[?case=<id>]
 *
 * The receipt sample's figures for a signed-in person's own receipts: the last status the sample saw for each
 * number, its block's card and the receipt month USCIS has reached for its form (src/lib/myReceipts.ts). The
 * receipts come from Convex with the person's own session (caseReceipts.forCase or caseReceipts.mine), never from
 * the request, so nobody can read a number that isn't on their own cases; signed out answers 401. Never cached
 * anywhere: `private, no-store`.
 *
 * Each source reads on its own: one that fails is named in `unreadable` and the rest still answer, so the app says
 * "couldn't be read" for that part and never "not checked yet".
 */

type Source = MyReceiptsPayload["unreadable"][number];
/** The most receipts one answer draws a road for, or counts the neighbours of: each is one indexed read. */
const ROADS_MAX = 20;
const HEADERS = { "Cache-Control": "private, no-store" };

export async function GET(request: Request): Promise<NextResponse> {
  let token: string | undefined;
  try {
    token = await convexAuthNextjsToken();
  } catch (error) {
    console.warn("[my-receipts] couldn't read the session:", String(error));
  }
  if (!token) return NextResponse.json({ ok: false, message: "Sign in to see your receipts." }, { status: 401, headers: HEADERS });

  const caseId = new URL(request.url).searchParams.get("case");
  let list: FunctionReturnType<typeof api.caseReceipts.mine>;
  try {
    list = caseId
      ? await fetchQuery(api.caseReceipts.forCase, { caseId: caseId as Id<"cases"> }, { token })
      : await fetchQuery(api.caseReceipts.mine, {}, { token });
  } catch (error) {
    console.warn("[my-receipts] couldn't read the account's receipts:", String(error));
    return NextResponse.json({ ok: false, message: "Your receipts couldn't be read just now." }, { status: 400, headers: HEADERS });
  }
  if (!list) return NextResponse.json({ ok: false, message: "That case wasn't found." }, { status: 404, headers: HEADERS });

  // One form per number: the first case field that holds it.
  const fieldForm = new Map<string, string>();
  for (const r of list.receipts) if (!fieldForm.has(r.receipt)) fieldForm.set(r.receipt, r.form);
  const receipts = [...fieldForm.keys()].slice(0, OWN_RECEIPTS_MAX);
  const blocks = [...new Set(receipts.map(blockOfReceipt).filter((b): b is string => b !== null))];

  const unreadable: Source[] = [];
  const read = async <T,>(source: Source, run: () => Promise<T>, empty: T): Promise<T> => {
    try {
      return await run();
    } catch (e) {
      console.error(`[my-receipts] ${source} read failed`, e);
      if (!unreadable.includes(source)) unreadable.push(source);
      return empty;
    }
  };
  const [seen, mixAsOf, mixes, blockFigures, reached, spans] = await Promise.all([
    read("sample", () => getReceiptsLastStatus(receipts), {}),
    blocks.length ? read("blocks", getBlockMixAsOf, null) : Promise.resolve(null),
    blocks.length ? read("blocks", () => getBlockMixes(blocks), {}) : Promise.resolve({}),
    blocks.length ? read("blocks", () => getBlockFiguresFor(blocks), {}) : Promise.resolve({}),
    receipts.length ? read("reached", getSampleMonths, null) : Promise.resolve(null),
    receipts.length ? read("reached", getBlockReceivedSpans, null) : Promise.resolve(null),
  ]);
  const src: ReceiptSources = { seen, mixAsOf, mixes, blockFigures, reached, spans };
  const figures = Object.fromEntries(receipts.map((r) => [r, receiptFigures(r, fieldForm.get(r) ?? "", src)]));

  // Each receipt's road, the way the public receipt page draws it: every status the sample saw it hold, with its
  // days, and once for all of them how long the next step usually takes. Only for receipts the sample has seen.
  const seenReceipts = receipts.filter((r) => seen[r]).slice(0, ROADS_MAX);
  const [visits, steps] = seenReceipts.length
    ? await Promise.all([
        Promise.all(seenReceipts.map((r) => read("sample", () => getReceiptVisits(r, seen[r] ?? null), null))),
        read("sample", getSampleSteps, null),
      ])
    : [[], null];
  const roads: Record<string, ReceiptVisits> = {};
  seenReceipts.forEach((r, i) => {
    const v = visits[i];
    if (v && v.visits.length > 0) roads[r] = v;
  });

  // How the numbers nearest each one stand, on a case's own page (the dashboard's list has no room for it).
  const around: NonNullable<MyReceiptsPayload["around"]> = {};
  if (caseId && RECEIPT_LAST_STATUS_SHOWN) {
    const near = receipts.slice(0, ROADS_MAX);
    const counted = await Promise.all(near.map((r) => read("sample", () => getGroupsAround(r, AROUND_SPAN), [])));
    near.forEach((r, i) => {
      if (counted[i]!.length > 0) around[r] = orderGroups(counted[i]!);
    });
  }
  const body: MyReceiptsPayload = { ok: true, figures, unreadable, roads, around, steps };
  return NextResponse.json(body, { headers: HEADERS });
}
