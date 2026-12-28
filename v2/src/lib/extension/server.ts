/**
 * What the Chrome extension's own routes (src/app/api/extension/) read, from the parts the pages use.
 *
 * WHY THESE AREN'T /v1 ENDPOINTS. The public API needs a key; an extension can't keep one (anyone can unzip it). The
 * keyless employer lookup is the one exception the API documents. These routes serve only the extension's popup,
 * under the same shared limits as that lookup (src/lib/api/keyless.ts), and a signed-in browser's own account.
 *
 * A TYPED RECEIPT'S STATUS. /uscis-case-status shows a typed receipt's last status from our sample behind Cloudflare's
 * check and nginx's lookup limits, so the sample can't be read out number by number (plan section H). No keyless route
 * here answers it. A signed-in account's OWN saved receipts come back with their status through its session
 * (`savedReceipts`), and a receipt it types does through POST /api/extension/receipt (`typedReceiptAnswer`), which
 * Convex charges against the account's daily share and the day's ceiling before the sample is read
 * (convex/extensionLink.ts `lookUpReceipt`). That route stays off until its switch is on
 * (extension/src/typedReceipt.ts).
 */
import { answerNamed, type NamedKind } from "@/lib/namedLookups";
import "server-only";

import { fetchQuery } from "convex/nextjs";

import { api } from "@convex/_generated/api";
import { hashApiKey } from "@convex/lib/apiKeyFormat";
import { isFamilyLine, LINE_CATEGORY_SHORT, LINE_COUNTRY_SHORT, linePath } from "@convex/lib/bulletinLineNames";
import { uscisChartSentence } from "@convex/lib/bulletinChartWords";
import { SESSION_TOKEN_RE } from "@convex/lib/extensionIds";
import { takeMinute } from "@/lib/api/usage";
import { apiError } from "@/lib/api/route";
import type { ReadResult } from "@/lib/api/reads";
import { lineOf, LINE_COUNTRIES } from "@/lib/bulletinLineHistory";
import { receiptPageHref } from "@/lib/cases/publicLinks";
import { SITE_URL } from "@/lib/constants/site";
import { courtRows, matchCourt, type CourtRow } from "@/lib/courtAnswer";
import { categoriesIn } from "@/lib/db/bulletin";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getFamilyBulletinSeries, getVisaBulletinSeries } from "@/lib/db/publicData";
import { getReceiptLastStatus, getSampleMonths, type ReceiptLastStatus } from "@/lib/db/uscisSample";
import { courtHeading, courtHref } from "@/lib/eoirCourts";
import type { CountryKey } from "@/lib/perm";
import { softFail } from "@/lib/softRead";
import { getUscisChartMonths } from "@/lib/uscisChartsFetch";
import { blockFromInput, monthFigures, SAMPLE_GROUP_TINT, SAMPLE_GROUP_WORD, type SampleMonthsDoc } from "@/lib/uscisSample";

const STATE_SOURCE = "U.S. Department of State, Visa Bulletin";
const EOIR_SOURCE = "Justice Department, immigration court case data";
const SAMPLE_SOURCE = "PERM Tracker's sample of USCIS case statuses";

/** Calls a minute one signed-in browser may make: a person opening the popup makes a few. */
export const SESSION_PER_MINUTE = 30;

/** Origins that may read these routes from a browser: the site and Chrome extensions. */
const EXTENSION_ORIGIN = /^chrome-extension:\/\/[a-p]{32}$/;

export function sessionCors(origin: string | null): Record<string, string> {
  const allowed = origin && (origin === new URL(SITE_URL).origin || EXTENSION_ORIGIN.test(origin)) ? origin : null;
  return allowed
    ? {
        "Access-Control-Allow-Origin": allowed,
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, X-PT-Extension",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : { Vary: "Origin" };
}

export type SessionOutcome = { ok: true; tokenHash: string } | { ok: false; response: Response };

/**
 * The signed-in browser's token, checked for shape and the minute limit before Convex is asked. The token travels
 * only as `Authorization: Bearer pt_ext_...`, never in an address.
 */
export async function extensionSession(request: Request): Promise<SessionOutcome> {
  const cors = sessionCors(request.headers.get("origin"));
  const m = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get("authorization") ?? "");
  const token = m?.[1] ?? "";
  if (token.length > 80 || !SESSION_TOKEN_RE.test(token)) {
    return { ok: false, response: apiError(401, "signed_out", "Sign in from the extension to see your cases.", { headers: cors }) };
  }
  const tokenHash = await hashApiKey(token);
  const minute = takeMinute(`extension-session:${tokenHash}`, SESSION_PER_MINUTE);
  if (!minute.ok) {
    return {
      ok: false,
      response: apiError(429, "rate_limited", `Too many requests from this browser. Try again in ${minute.reset} seconds.`, {
        retryAfter: minute.reset,
        headers: cors,
      }),
    };
  }
  return { ok: true, tokenHash };
}

/** The account behind a session, or null when it's unknown, signed out or past its day. */
export async function accountFor(tokenHash: string, now = Date.now()) {
  const account = await fetchQuery(api.extensionLink.account, { tokenHash });
  return account && account.expiresAt > now ? account : null;
}

export interface BulletinLineAnswer {
  category: string;
  country: CountryKey;
  name: string;
  month: string;
  finalAction: string | null;
  datesForFiling: string | null;
  previous: { month: string; finalAction: string | null; datesForFiling: string | null } | null;
  /** Which chart USCIS accepts for this line, in words naming its month; null when its notice wasn't read. */
  uscisChart: string | null;
}

/** One employment or family line in the newest bulletin and the one before, as State printed each cell. */
export async function readBulletinLine(category: string, country: string): Promise<ReadResult<BulletinLineAnswer>> {
  const cat = category.trim().toUpperCase();
  const where = country.trim().toLowerCase() as CountryKey;
  if (!/^[A-Z0-9]{2,6}$/.test(cat) || !LINE_COUNTRIES.includes(where)) {
    return { ok: false, status: 400, code: "bad_request", message: "Send a category such as EB2 and a country: worldwide, china, india, mexico or philippines." };
  }
  const set = isFamilyLine(cat) ? "family" : "employment";
  const series = await (set === "family" ? getFamilyBulletinSeries() : getVisaBulletinSeries());
  if (!categoriesIn(series).includes(cat)) {
    return { ok: false, status: 404, code: "not_found", message: `The bulletin archive holds no ${cat} line.` };
  }
  const months = lineOf(set, cat, where, series).months;
  const newest = months[months.length - 1];
  if (!newest) return { ok: false, status: 404, code: "not_found", message: "The bulletin archive is empty." };
  const before = months[months.length - 2] ?? null;
  const uscisChart = uscisChartSentence(await getUscisChartMonths(), newest.month, cat);
  return {
    ok: true,
    data: {
      category: cat,
      country: where,
      name: `${LINE_CATEGORY_SHORT[cat] ?? cat}, ${LINE_COUNTRY_SHORT[where]}`,
      month: newest.month,
      finalAction: newest.finalAction,
      datesForFiling: newest.datesForFiling,
      previous: before ? { month: before.month, finalAction: before.finalAction, datesForFiling: before.datesForFiling } : null,
      uscisChart,
    },
    meta: { source: STATE_SOURCE, asOf: `${newest.month}-01`, url: `${SITE_URL}${linePath(cat, where)}` },
  };
}

export interface CourtAnswer {
  name: string;
  rows: CourtRow[];
}

/** One immigration court's figures, as its page prints them, or the courts the words could be. */
export async function readCourt(asked: string): Promise<ReadResult<CourtAnswer>> {
  const doc = await getEoirCourts();
  // No document is a failed read (a 500), never "no such court".
  if (!doc) throw new Error("no immigration court figures could be read");
  const picked = matchCourt(asked, doc);
  if ("none" in picked) return { ok: false, status: 404, code: "not_found", message: "No immigration court matches that. Type its city, such as Miami immigration court." };
  if ("some" in picked) {
    return { ok: false, status: 404, code: "not_found", message: `That could be ${picked.some.map((c) => c.title).join("; ")}${picked.more > 0 ? `; or ${picked.more} more` : ""}. Type one of them with "immigration court" after it.` };
  }
  const c = picked.one;
  return {
    ok: true,
    data: { name: courtHeading(c), rows: courtRows(c, doc) },
    meta: { source: EOIR_SOURCE, asOf: doc.as_of, url: `${SITE_URL}${courtHref(c)}` },
  };
}

/** One office, form, consulate, job or premium clock by name, in the bot's own words, or the names it could be. */
export async function readNamed(kind: NamedKind, q: string): Promise<ReadResult<{ kind: NamedKind; title: string; lines: string[]; page: string }>> {
  const a = await answerNamed(kind, q);
  if (!a.found) {
    const message = a.choices.length
      ? `That could be ${a.choices.join("; ")}${a.more > 0 ? `; or ${a.more} more` : ""}. Type the whole name of one.`
      : `Nothing matches "${a.asked}". Check the spelling, or see the list on ${a.index.label}.`;
    return { ok: false, status: 404, code: "not_found", message, url: `${SITE_URL}${a.index.path}` };
  }
  return {
    ok: true,
    data: { kind, title: a.title, lines: a.lines, page: a.link.label },
    meta: { source: "PERM Tracker, from the agencies' own figures and people's reports, each named in its line.", asOf: null, url: `${SITE_URL}${a.link.path}` },
  };
}

export interface SavedReceiptAnswer {
  receipt: string;
  url: string;
  form: string | null;
  seen: { status: string; group: string; word: string; tint: string; since: string; checked: string } | null;
  block: { block: string; url: string } | null;
  month: { month: string; counted: number; approved: number; waiting: number } | null;
}

/** The most saved receipts one account answer carries. */
export const SAVED_RECEIPTS_MAX = 40;

/**
 * The account's own saved receipts: each one's last status in our sample, its block and its receipt month with that
 * month's shares for its form. A read that fails leaves that receipt's status null, never the whole answer.
 */
export async function savedReceipts(receipts: readonly string[]): Promise<SavedReceiptAnswer[]> {
  const unique = [...new Set(receipts)].slice(0, SAVED_RECEIPTS_MAX);
  const months = unique.length > 0 ? await getSampleMonths().catch(softFail("extension.sampleMonths", null)) : null;
  return Promise.all(
    unique.map(async (receipt): Promise<SavedReceiptAnswer> => {
      const seen = await getReceiptLastStatus(receipt).catch(softFail("extension.receiptLastStatus", null));
      return receiptAnswer(receipt, seen, months);
    }),
  );
}

/**
 * A receipt typed into a signed-in popup (src/app/api/extension/receipt/route.ts, once Convex has charged the
 * lookup): the same answer as a saved receipt's, except that a failed read of its status THROWS, so the popup never
 * says "we haven't checked it" about a number it couldn't read. The month's shares are extra and may fail softly.
 */
export async function typedReceiptAnswer(receipt: string): Promise<SavedReceiptAnswer> {
  const [seen, months] = await Promise.all([
    getReceiptLastStatus(receipt),
    getSampleMonths().catch(softFail("extension.sampleMonths", null)),
  ]);
  return receiptAnswer(receipt, seen, months);
}

/** One receipt's answer: its status in the site's word and colour with USCIS's own words, its block, its month. */
function receiptAnswer(receipt: string, seen: ReceiptLastStatus | null, months: SampleMonthsDoc | null): SavedReceiptAnswer {
  const block = blockFromInput(receipt);
  const form = seen?.form ?? null;
  const m = seen?.month && form && months ? monthFigures(months, form).find((x) => x.month === seen.month) : undefined;
  return {
    receipt,
    url: `${SITE_URL}${receiptPageHref(receipt) ?? "/uscis-case-status"}`,
    form,
    seen: seen
      ? {
          status: seen.status,
          group: seen.grp,
          word: SAMPLE_GROUP_WORD[seen.grp] ?? seen.grp,
          tint: SAMPLE_GROUP_TINT[seen.grp] ?? "flat",
          since: seen.usc_on ?? seen.since_on,
          checked: seen.checked_on,
        }
      : null,
    block: block ? { block, url: `${SITE_URL}/uscis-receipt-blocks/${block}` } : null,
    month: m
      ? {
          month: m.month,
          counted: m.figure.counted,
          approved: m.figure.groups.approved.share,
          waiting: m.figure.groups.waiting.share,
        }
      : null,
  };
}

export const SAVED_RECEIPT_SOURCE = SAMPLE_SOURCE;
