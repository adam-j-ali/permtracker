/**
 * What may leave the person's browser from their own USCIS account page: an allowlist, never a list of what to remove.
 * USCIS publishes no format for the account's data, so a person's name could sit under any label; this keeps only
 * values whose shape can't be a person's details, and drops everything else, whatever its label says.
 *
 * Kept:
 * - a receipt number (three letters and ten digits), a form number ("I-485"), a date or a timestamp;
 * - a short code ("IAF", "FTA0", "CASE_RECEIVED") under a label that names one (a code, a type, a status, an event);
 * - plain words (a status, an event's description) only under a label that names one, and only with no "@" and no run
 *   of four or more digits;
 * - true and false; a number only under a label that names a time (an epoch timestamp), or when it's small (a count).
 * Never kept: anything under a label naming a person or their details (`isPersonKey`), whatever its value.
 *
 * The extension runs it in the page before anything is handed on (extension/src/uscis-main.ts), and the site runs it
 * again before reading what arrived (src/app/api/extension/uscis/route.ts), so a page that slipped one past the first
 * still never reaches a save. Pure, so both are tested without a browser.
 */
import { isPersonKey } from "./accountReader";

export const SCRUB_MAX_DEPTH = 12;
export const SCRUB_MAX_ARRAY = 200;
export const SCRUB_MAX_KEYS = 300;
/** The most a scrubbed answer may weigh; an account's cases run to a few kilobytes. */
export const SCRUB_MAX_BYTES = 120_000;

const RECEIPT = /^[A-Z]{3}\d{10}$/;
const RECEIPT_ANYWHERE = /[A-Z]{3}\d{10}/;
const FORM = /^(I|G|N|AR|EOIR)-\d{1,4}[A-Z]{0,2}$/i;
const DAY_OR_TIME = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const US_DAY = /^\d{1,2}\/\d{1,2}\/\d{4}$/;
const CODE = /^[A-Z][A-Z0-9_]{1,23}$/;
const CODE_LABEL = /code|type|status|event|kind|form|category|action|state|stage|center|office|class/i;
const WORDS_LABEL = /status|state|stage|event|description|action|type|category|title|message|text|reason|outcome|result|step/i;
const TIME_LABEL = /time|date|stamp|updated|created|modified|(^|[a-z])at$|_at$|when/i;
const UNSAFE_WORDS = /@|\d{4,}/;

function keepString(key: string, v: string): string | undefined {
  const s = v.trim();
  if (s.length === 0 || s.length > 300) return undefined;
  if (RECEIPT.test(s) || FORM.test(s) || DAY_OR_TIME.test(s) || US_DAY.test(s)) return s;
  if (CODE.test(s) && CODE_LABEL.test(key)) return s;
  if (WORDS_LABEL.test(key) && !UNSAFE_WORDS.test(s) && s.length <= 200) return s;
  return undefined;
}

function keepNumber(key: string, v: number): number | undefined {
  if (!Number.isFinite(v)) return undefined;
  if (TIME_LABEL.test(key)) return v;
  return Math.abs(v) < 100_000 ? v : undefined;
}

function walk(key: string, v: unknown, depth: number): unknown {
  if (v === null || typeof v === "boolean") return v;
  if (typeof v === "string") return keepString(key, v);
  if (typeof v === "number") return keepNumber(key, v);
  if (depth >= SCRUB_MAX_DEPTH) return undefined;
  if (Array.isArray(v)) {
    const out = v.slice(0, SCRUB_MAX_ARRAY).map((x) => walk(key, x, depth + 1)).filter((x) => x !== undefined);
    return out.length ? out : undefined;
  }
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    let any = false;
    for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, SCRUB_MAX_KEYS)) {
      if (k.length > 80 || isPersonKey(k)) continue;
      const kept = walk(k, x, depth + 1);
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
