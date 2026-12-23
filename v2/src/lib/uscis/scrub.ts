/**
 * What may leave the person's browser from their own USCIS account page: an allowlist, never a list of what to remove.
 * USCIS publishes no format for the account's data, so a person's name could sit under any label; this keeps only
 * values whose shape can't be a person's details, and drops everything else, whatever its label says.
 *
 * Kept:
 * - a receipt number (three letters and ten digits), a form number ("I-485"), a date or a timestamp;
 * - a short code ("IAF", "FTA0", "CASE_RECEIVED") under a label that names one (a code, a type, a status, an event);
 * - words only where they're one of USCIS's own enumerated values: under a status label, one of USCIS's case statuses
 *   (src/lib/uscis/statusGroups.ts `uscisStatusTitle`), never a sentence that could carry a name; under an office's
 *   description, an office the office list holds (src/lib/uscisOffices.ts `officeCode`); and, inside a case's list of
 *   notices or documents only, a notice's type in plain words (no "@", no comma, no run of four digits) when it names a
 *   kind of notice ("Appointment Scheduled"), and a document's source as one of USCIS's two values ("USCIS Generated").
 *   Inside a case's `processingTimes` only (USCIS's own estimate), a step's name that names a step of a case
 *   ("Interview scheduled"). No other prose passes, an event's description included;
 * - true and false; a number only under a label that names a time (an epoch timestamp), or when it's small (a count).
 * Never kept: anything under a label naming a person or their details (`isPersonKey`), whatever its value.
 *
 * The extension runs it in the page before anything is handed on (extension/src/uscis-main.ts), and the site runs it
 * again before reading what arrived (src/app/api/extension/uscis/route.ts), so a page that slipped one past the first
 * still never reaches a save. Pure, so both are tested without a browser.
 */
import { estimateStep } from "../../../convex/lib/uscisAccountReads";
import { officeCode } from "../uscisOffices";
import { isPersonKey } from "./accountReader";
import { uscisStatusTitle } from "./statusGroups";

export const SCRUB_MAX_DEPTH = 12;
export const SCRUB_MAX_ARRAY = 200;
export const SCRUB_MAX_KEYS = 300;
/** The most a scrubbed answer may weigh; an account's cases run to a few kilobytes. */
export const SCRUB_MAX_BYTES = 120_000;

const RECEIPT = /^[A-Z]{3}\d{10}$/;
const RECEIPT_ANYWHERE = /[A-Z]{3}\d{10}/;
const FORM = /^(I|G|N|AR|EOIR)-\d{1,4}[A-Z]{0,2}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** A timestamp: the day and minute, then only seconds, fractions and a zone (checked apart, so no pattern nests). */
const ISO_HEAD = /^\d{4}-\d\d-\d\d[T ]\d\d:\d\d/;
/** After the minute: an optional ":ss", an optional fraction of 1 to 9 digits, then an optional zone, in that order. */
function isoTail(t: string): boolean {
  let i = 0;
  if (t[i] === ":") {
    if (!/^\d\d$/.test(t.slice(i + 1, i + 3))) return false;
    i += 3;
    if (t[i] === ".") {
      const m = /^\d{1,9}/.exec(t.slice(i + 1));
      if (!m) return false;
      i += 1 + m[0].length;
    }
  }
  const zone = t.slice(i);
  return zone === "" || zone === "Z" || /^[+-]\d\d:?\d\d$/.test(zone);
}
const isoTime = (s: string): boolean => ISO_HEAD.test(s) && isoTail(s.slice(16)) && Number.isFinite(Date.parse(s.replace(" ", "T")));
const US_DAY = /^\d{1,2}\/\d{1,2}\/\d{4}$/;
/** USCIS's status history writes "12-08-2026 15:12:00"; its receipt details "Fri, 15 Aug 2025 00:00:00 GMT". */
const US_DASH_DAY = /^\d{2}-\d{2}-\d{4}$/;
const US_DASH_TIME = /^\d\d-\d\d-\d{4} \d\d:\d\d(?::\d\d)?$/;
const HTTP_DATE = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/;
const CODE = /^[A-Z][A-Z0-9_]{1,23}$/;
/** The exact labels whose short codes are kept: USCIS's event, action and form codes and its office codes. */
const CODE_LABELS = new Set(["eventcode", "actioncode", "currentactioncode", "statuscode", "formtype", "form", "jurisdiction", "location", "elischanneltype", "actiontype", "status"]);
/**
 * The labels whose words are kept only as one of USCIS's case statuses ("Case Was Received"): a status in any other
 * words, which could hold a name, never passes. Narrative fields (a title, a message, a reason, a status's long text)
 * never pass at all.
 */
const STATUS_LABELS = new Set(["status", "statustitle", "currentstatus", "casestatus"]);
/** The label whose words are kept only as an office the office list holds ("NATIONAL BENEFITS CENTER"). */
const OFFICE_LABELS = new Set(["jurisdictiondescription"]);
/**
 * The lists that hold a case's notices: its `notices` and its `documents` (the letters USCIS generated beside the
 * person's own uploads). Inside one, and nowhere else, a notice's type (`actionType`, a document's `type`) and its
 * source keep their words, so either label anywhere else stays a code at most. A document's file name and its content
 * id are never kept.
 */
const NOTICE_LISTS = new Set(["notices", "documents"]);
const NOTICE_WORDS_LABELS = new Set(["type", "actiontype", "sourcetype"]);
/**
 * A notice's type names what the notice is ("Appointment Scheduled", "Account Acceptance Notice", "I-765 C09
 * Standalone Approval"), so it must hold one of these whole words: a name under the label never passes, and neither
 * does a type the person gave their own upload ("Other").
 */
const NOTICE_TYPE_WORD =
  /\b(?:notices?|appointments?|(?:re)?scheduled|approv(?:al|ed)|requests?|evidence|receipts?|acceptance|denial|denied|intent|interviews?|biometrics?|transfer(?:red)?|welcome|cards?|decisions?|reject(?:ion|ed)|termination|revocation|withdrawal|reopen(?:ed)?|refund|fees?|letters?|actions?)\b/i;
/** The answer that holds USCIS's own estimate, and the labels inside it whose words are a step's name. */
const ESTIMATE_ANSWER = "processingtimes";
const STEP_LABELS = new Set(["display_text", "ordered_display_text"]);
/** A step names what happens in a case, so it holds one of these whole words: a name under the label never passes. */
const STEP_WORD = /\b(?:biometrics?|appointments?|interviews?|scheduled|decisions?|oath|ceremony|cards?|evidence|review(?:ed)?|approv(?:al|ed)|naturalization|fingerprints?)\b/i;
/** A document's source, as USCIS writes it: one of its two values, nothing else. */
const SOURCE_TYPES = new Set(["uscis generated", "applicant provided"]);
/** A label that reads as a label: never a value used as a key (a name, a receipt, a number). */
const SAFE_LABEL = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/;
const TIME_LABEL = /time|date|stamp|updated|created|modified|(^|[a-z])at$|_at$|when/i;
const UNSAFE_WORDS = /[@,]|\d{4,}/;

/** Which answer a value sits in, for the few labels whose words are kept only there. */
type Inside = "notices" | "estimate" | null;

function keepString(key: string, v: string, inside: Inside): string | undefined {
  const s = v.trim();
  if (s.length === 0 || s.length > 300) return undefined;
  if (RECEIPT.test(s) || FORM.test(s) || DAY.test(s) || isoTime(s) || US_DAY.test(s) || US_DASH_DAY.test(s) || US_DASH_TIME.test(s) || HTTP_DATE.test(s)) return s;
  const label = key.toLowerCase();
  if (CODE.test(s) && CODE_LABELS.has(label)) return s;
  if (STATUS_LABELS.has(label)) return uscisStatusTitle(s) !== null ? s : undefined;
  if (OFFICE_LABELS.has(label)) return officeCode(s) !== null ? s : undefined;
  if (inside === "estimate") return STEP_LABELS.has(label) && STEP_WORD.test(s) ? (estimateStep(s) ?? undefined) : undefined;
  if (inside !== "notices" || !NOTICE_WORDS_LABELS.has(label)) return undefined;
  if (label === "sourcetype") return SOURCE_TYPES.has(s.toLowerCase()) ? s : undefined;
  return !UNSAFE_WORDS.test(s) && s.length <= 120 && NOTICE_TYPE_WORD.test(s) ? s : undefined;
}

function keepNumber(key: string, v: number): number | undefined {
  if (!Number.isFinite(v)) return undefined;
  if (TIME_LABEL.test(key)) return v;
  return Math.abs(v) < 100_000 ? v : undefined;
}

function walk(key: string, v: unknown, depth: number, inside: Inside = null): unknown {
  if (v === null || typeof v === "boolean") return v;
  if (typeof v === "string") return keepString(key, v, inside);
  if (typeof v === "number") return keepNumber(key, v);
  if (depth >= SCRUB_MAX_DEPTH) return undefined;
  if (Array.isArray(v)) {
    const out = v.slice(0, SCRUB_MAX_ARRAY).map((x) => walk(key, x, depth + 1, inside)).filter((x) => x !== undefined);
    return out.length ? out : undefined;
  }
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    let any = false;
    for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, SCRUB_MAX_KEYS)) {
      if (!SAFE_LABEL.test(k) || /\d{4,}/.test(k) || isPersonKey(k)) continue;
      const label = k.toLowerCase();
      const kept = walk(k, x, depth + 1, NOTICE_LISTS.has(label) ? "notices" : label === ESTIMATE_ANSWER ? "estimate" : inside);
      if (kept !== undefined) {
        out[k] = kept;
        any = true;
      }
    }
    return any ? out : undefined;
  }
  return undefined;
}

/** Only what may leave the browser, or undefined when nothing does. */
export function scrubAccount(value: unknown): unknown {
  return walk("", value, 0);
}

/**
 * Whether an answer holds nothing the allowlist would drop or change. The browser scrubs before it sends, so on the
 * site this is false only for an answer that never went through the scrub, or went through an older, wider one.
 */
export function onlyAllowed(value: unknown): boolean {
  return JSON.stringify(scrubAccount(value)) === JSON.stringify(value);
}

/**
 * The part of a USCIS account answer worth handing on: scrubbed, holding at least one receipt (so a page's other data,
 * like its settings, never goes), and under the size cap. Null otherwise.
 */
export function caseBody(value: unknown): unknown | null {
  const body = scrubAccount(value);
  if (body === undefined) return null;
  const text = JSON.stringify(body);
  if (text.length > SCRUB_MAX_BYTES || !RECEIPT_ANYWHERE.test(text)) return null;
  return body;
}

/** The labels in a scrubbed answer, as paths ("cases[].events[].eventCode"), never a value: to learn USCIS's layout. */
export function keyPaths(value: unknown, prefix = "", out = new Set<string>(), depth = 0): string[] {
  if (depth < SCRUB_MAX_DEPTH && out.size < 500) {
    if (Array.isArray(value)) {
      for (const x of value.slice(0, 5)) keyPaths(x, `${prefix}[]`, out, depth + 1);
    } else if (value && typeof value === "object") {
      for (const [k, x] of Object.entries(value as Record<string, unknown>)) {
        const p = prefix ? `${prefix}.${k}` : k;
        out.add(p);
        keyPaths(x, p, out, depth + 1);
      }
    }
  }
  return [...out].sort();
}
