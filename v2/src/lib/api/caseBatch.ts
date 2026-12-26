/**
 * Many DOL case numbers in one request: `POST /v1/cases/batch`. Each number is answered as GET /cases/{caseNumber}
 * answers it, its own refusal included, in the order asked, so one bad number never fails the rest.
 *
 * COUNTED BY THE NUMBER, CHARGED BEFORE THE READ. Each distinct case number is one call against the account's day and
 * month, all or none: with fewer left than were asked for, nothing is read and the refusal says how many are left. What
 * isn't a case number is never charged, and a number our records couldn't be read for is given back, as with one case.
 * The request itself is one call against the minute: that limit stops bursts, and a batch reads each table once
 * whatever its length (readCases).
 *
 * DOL is never asked live here.
 */
import "server-only";

import { NextResponse } from "next/server";

import { SITE_URL } from "@/lib/constants/site";

import { CASE_BATCH_MAX, batchEntries, type BatchAsked, type CaseBatch, type CaseBatchEntry } from "./caseBatchShape";
import { caseAsked, readCases, type ApiMeta } from "./reads";
import { admitKeyed, apiError, readJsonBody, readResponse, settle, type Admitted } from "./route";
import { SANDBOX_SOURCE, sandboxCase } from "./sandbox";
import { countToolCall } from "./toolUsage";
import { chargeCalls, countCall } from "./usage";

const SHAPE = `Send a JSON body like {"caseNumbers": ["G-100-26045-123456"]}, with 1 to ${CASE_BATCH_MAX} case numbers and nothing else.`;
const SOURCE = "U.S. Department of Labor, FLAG case status (flag.dol.gov) and OFLC disclosure files";
/** How much of what was sent an entry repeats back: the longest a case number may be. */
const ASKED_MAX = 40;

/** The numbers a request's body asks for, or null when it isn't one list of 1 to 25 strings alone. */
function numbersIn(body: Record<string, unknown> | null): string[] | null {
  const list = body && Object.keys(body).length === 1 ? body.caseNumbers : null;
  return Array.isArray(list) && list.length >= 1 && list.length <= CASE_BATCH_MAX && list.every((n) => typeof n === "string") ? (list as string[]) : null;
}

/** The headers of a charged batch: the plan's use after it, as every other answer's say. */
function chargedHeaders(admitted: Admitted, used: { today: number; month: number }): Record<string, string> {
  const { perDay, perMonth } = admitted.caller.plan;
  return { ...settle(admitted, false), "X-Calls-Today": `${used.today}/${perDay}`, "X-Calls-Month": `${used.month}/${perMonth}` };
}

export async function postCaseBatch(request: Request): Promise<NextResponse> {
  const admitted = await admitKeyed(request);
  if (admitted instanceof NextResponse) return admitted;
  const { caller } = admitted;
  const numbers = new URL(request.url).search ? null : numbersIn(await readJsonBody(request));
  if (!numbers) return apiError(400, "bad_request", SHAPE, { headers: settle(admitted, false) });

  const asked = numbers.map((raw): BatchAsked => {
    const got = caseAsked(raw);
    return { asked: raw.slice(0, ASKED_MAX), ...(got.ok ? { ref: got.ref, refusal: null } : { ref: null, refusal: got }) };
  });
  const refs = [...new Map(asked.flatMap((a) => (a.ref ? [[a.ref.caseNumber, a.ref] as const] : []))).values()];
  const meta = (source: string): ApiMeta => ({ source, asOf: null, url: `${SITE_URL}/perm-case-status` });
  const answer = (entries: CaseBatchEntry[], counted: number, source: string, headers: Record<string, string>) =>
    readResponse({ ok: true, data: { cases: entries, counted } satisfies CaseBatch, meta: meta(source) }, headers);

  if (caller.sandbox) {
    const samples = new Map(refs.map((r) => [r.caseNumber, sandboxCase(r.caseNumber)]));
    return answer(batchEntries(asked, samples), 0, SANDBOX_SOURCE, settle(admitted, false));
  }

  const now = new Date();
  const charge = await chargeCalls(caller.account, caller.keyId, caller.plan, refs.length, now);
  if (!charge.ok) {
    const { plan } = caller;
    const [limit, period, reset] =
      charge.which === "day" ? [plan.perDay, "today", "at midnight UTC"] : [plan.perMonth, "this month", "on the first of the month, UTC"];
    return apiError(
      429,
      charge.which === "day" ? "daily_limit" : "monthly_limit",
      `This batch asks for ${refs.length} case numbers, each counted as one call, and this account has ${charge.left} left ${period} ` +
        `(${limit.toLocaleString("en-US")} on the ${plan.label} plan). Nothing was looked up or counted. ` +
        `${charge.left > 0 ? `Ask for ${charge.left} or fewer, or wait` : "Wait"}: it resets ${reset}.`,
      { retryAfter: charge.retryAfter, headers: settle(admitted, false) },
    );
  }

  let answers: Awaited<ReturnType<typeof readCases>>;
  try {
    answers = await readCases(refs);
  } catch (err) {
    console.error("[api] batch read failed", admitted.rateHeaders["X-Request-Id"], err instanceof Error ? err.message : err);
    countCall(caller.account, caller.keyId, now, -refs.length);
    return apiError(500, "internal_error", "Something went wrong on our side. Nothing was counted. Try again shortly.", { headers: settle(admitted, false) });
  }
  const unread = [...answers.values()].filter((r) => !r.ok && r.status === 503).length;
  if (unread > 0) countCall(caller.account, caller.keyId, now, -unread);
  countToolCall("v1", admitted.endpoint, ![...answers.values()].some((r) => r.ok));
  return answer(batchEntries(asked, answers), refs.length - unread, SOURCE, chargedHeaders(admitted, { today: charge.today - unread, month: charge.month - unread }));
}
