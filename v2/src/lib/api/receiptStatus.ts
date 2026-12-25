/**
 * One USCIS receipt number's last status, for `POST /v1/uscis/receipt-status` and the assistants' get_receipt_status.
 *
 * THE NUMBER STAYS IN THE REQUEST. It comes in the body, never in an address (a web server keeps those), and it's
 * never in a log line, an error, the answer or a count. What's logged about a failure is its kind alone, because a
 * database's own message can quote what it was asked.
 *
 * ONE NUMBER A REQUEST, AND A DAY'S CEILING. Receipt numbers run in order, so a lookup could be walked. The account's
 * own count for the UTC day (`perm_docs` row `api_receipt_<date>`, account to count) is charged before the read, then
 * every account's together (`all`, API_RECEIPT_DAILY_CAP), which an account past its own count never touches. A refusal
 * is decided without the read, so it can't say whether a number is one we hold.
 *
 * A number we haven't checked is answered so, with USCIS's own page: that isn't "no such case". Nothing is queued.
 */
import "server-only";

import { SITE_URL } from "@/lib/constants/site";
import { budgetResetEastern } from "@/lib/dolMiss";
import { bumpDocCount } from "@/lib/db/embedLookup";
import { one } from "@/lib/db/client";
import { getReceiptLastStatus, getReceiptVisits, type ReceiptLastStatus } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { RECEIPT_SHAPE_MESSAGE, normaliseReceipt } from "@/lib/uscis/receipt";
import { API_RECEIPT_DAILY_CAP, type ApiPlan } from "@convex/lib/apiPlans";

import type { ReadResult } from "./reads";
import type { KeyCaller } from "./route";
import { RECEIPT_STATUS_PAGE, UNCHECKED_RECEIPT, lastSeenNote, sandboxReceiptStatus, type ReceiptStatusAnswer } from "./receiptStatusWords";
import { resetsIn, utcDay } from "./usage";

const SOURCE = "USCIS's public Case Status page, as PERM Tracker last read it";
const ACCOUNT = /^acct_[0-9A-Za-z]{20}$/;

const counterKey = (now: Date) => `api_receipt_${utcDay(now)}`;
/** A failure's kind, never its message. */
const kindOf = (err: unknown) => (err instanceof Error ? err.name : typeof err);

/** Receipt lookups this account has used today, or null when the count can't be read. */
export async function receiptLookupsUsed(account: string, now: Date = new Date()): Promise<number | null> {
  if (!ACCOUNT.test(account)) return null;
  try {
    const row = await one<{ n: number | string | null }>("SELECT json_extract(json, ?) AS n FROM perm_docs WHERE key = ?", [
      `$."${account}"`,
      counterKey(now),
    ]);
    // A refused lookup is counted too, so the row can pass the plan's number.
    return Number(row?.n ?? 0) || 0;
  } catch (err) {
    console.error("[apiReceipt] count read failed:", kindOf(err));
    return null;
  }
}

type Refusal = Extract<ReadResult<never>, { ok: false }>;

async function charge(account: string, plan: ApiPlan, now: Date): Promise<Refusal | null> {
  const uncounted: Refusal = {
    ok: false,
    status: 503,
    code: "unavailable",
    message: "We couldn't count this lookup just now, so nothing was looked up. Try again in a minute.",
    retryAfter: 60,
  };
  if (!ACCOUNT.test(account)) return uncounted;
  const reset = `It resets at ${budgetResetEastern(now)} Eastern (midnight UTC).`;
  try {
    if ((await bumpDocCount(counterKey(now), account, now)) <= plan.receiptLookupsPerDay) {
      if ((await bumpDocCount(counterKey(now), "all", now)) <= API_RECEIPT_DAILY_CAP) return null;
      return {
        ok: false,
        status: 429,
        code: "receipt_api_limit",
        message: `The API's receipt lookups for today are used up (${API_RECEIPT_DAILY_CAP.toLocaleString("en-US")} across every account). ${reset}`,
        retryAfter: resetsIn(now).day,
      };
    }
  } catch (err) {
    console.error("[apiReceipt] counter failed:", kindOf(err));
    return uncounted;
  }
  return {
    ok: false,
    status: 429,
    code: "receipt_daily_limit",
    message: `This account has used its ${plan.receiptLookupsPerDay} receipt lookups for today on the ${plan.label} plan. ${reset}`,
    retryAfter: resetsIn(now).day,
  };
}

/** The day USCIS's own words give for the newest status; null when we don't have it, undefined when it couldn't be read. */
async function uscisDay(receipt: string, seen: ReceiptLastStatus): Promise<string | null | undefined> {
  try {
    const newest = (await getReceiptVisits(receipt, seen))?.visits.at(-1);
    return newest?.status === seen.status ? (newest.uscOn ?? null) : null;
  } catch (err) {
    console.error("[apiReceipt] history read failed:", kindOf(err));
    return undefined;
  }
}

/** The answer for what a caller sent as the receipt number, under the caller's own day. */
export async function lookUpReceipt(caller: KeyCaller, asked: unknown, now: Date = new Date()): Promise<ReadResult<ReceiptStatusAnswer>> {
  const receipt = typeof asked === "string" && asked.length <= 40 ? normaliseReceipt(asked) : null;
  // USCIS prints a masked number (an asterisk for a digit) in places; it names no one case.
  if (!receipt || receipt.includes("*")) return { ok: false, status: 400, code: "bad_request", message: `${RECEIPT_SHAPE_MESSAGE} Send one number a request.` };
  if (caller.sandbox) return sandboxReceiptStatus(receipt);

  const refused = await charge(caller.account, caller.plan, now);
  if (refused) return refused;

  let seen: ReceiptLastStatus | null;
  try {
    seen = await getReceiptLastStatus(receipt);
  } catch (err) {
    console.error("[apiReceipt] read failed:", kindOf(err));
    return { ok: false, status: 503, code: "unavailable", message: "Our records couldn't be read just now. Try again in a minute.", retryAfter: 60 };
  }
  const url = `${SITE_URL}/uscis-case-status`;
  if (!seen) return { ok: true, data: UNCHECKED_RECEIPT, meta: { source: SOURCE, asOf: null, url } };
  const since = await uscisDay(receipt, seen);
  return {
    ok: true,
    data: {
      checked: true,
      form: seen.form,
      status: seen.status,
      group: seen.grp,
      checkedOn: seen.checked_on,
      statusSince: since ?? null,
      firstSeenOn: seen.since_on,
      receivedMonth: seen.month ?? null,
      note: lastSeenNote(formatAsOf(seen.checked_on) ?? seen.checked_on),
      uscisUrl: RECEIPT_STATUS_PAGE,
      unreadable: since === undefined ? ["statusSince"] : [],
    },
    meta: { source: SOURCE, asOf: seen.checked_on, url },
  };
}
