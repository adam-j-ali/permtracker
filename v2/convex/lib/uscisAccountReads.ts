/**
 * A person's own USCIS account, as it reaches their PERM Tracker account: the rules for what's accepted, how it
 * merges, and which of their saved cases it fills. Pure, so it's tested without Convex.
 *
 * WHAT ARRIVES. Only what the paste reader's one parser (`readAccountValue`, src/lib/uscis/accountReader.ts) keeps,
 * run in the person's browser: it never reads under a key that holds a person or their details, so what's left is
 * receipt numbers, forms, statuses, and each update's code and day. This module checks each field's shape again, and
 * a status that isn't plain words (a digit run, an "@") is dropped, so nothing that names a person is ever stored even
 * if a browser sent one.
 *
 * WHAT IT FILLS. A saved case whose receipt field already holds the receipt is that receipt's case. Otherwise, when
 * the account has exactly one open case of its own (not the sample) with that form's receipt field empty, the
 * receipt goes there, and the day USCIS received it fills the case's receipt date if that's empty. Nothing is ever
 * overwritten, and the case's stage (`caseStatus`, `progressStatus`) is never touched: the person's own record stays
 * theirs. Each fill is remembered on the read, so "Delete what it saved" can take back exactly those.
 *
 * BEHIND A SWITCH. Convex's `USCIS_ACCOUNT_READING` must be "on", and stays off until the owner approves the Privacy
 * Policy's line. Off, every write here refuses and nothing is kept.
 */
/** The consent's version: a new wording is a new version, and asks again. */
export const USCIS_READING_CONSENT_VERSION = "2026-11-29";

/** The consent line, word for word as the extension shows it (.planning M-extension-reading-policy-draft.md). */
export const USCIS_READING_CONSENT_TEXT =
  "Read my USCIS account in this browser. USCIS's account terms say you won't use a third-party tool to reach your account, and USCIS can close an account that does. It's your choice.";

export function readingEnabled(env: string | undefined): boolean {
  return env === "on";
}

/** The most receipts one save carries, and the most updates one receipt keeps. */
export const MAX_READS = 20;
export const MAX_UPDATES = 200;

const RECEIPT = /^[A-Z]{3}\d{10}$/;
const FORM = /^I-\d{3}[A-Z]?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const CODE = /^[A-Z][A-Z0-9]{1,5}$/;
/** A status in plain words: "Case Was Received", "Card Was Mailed To Me". No digit runs, no "@". */
const STATUS = /^[A-Za-z][A-Za-z ,.'()/&-]{2,118}[A-Za-z.)]$/;

export interface AccountRead {
  receipt: string;
  form: string | null;
  status: string | null;
  receivedOn: string | null;
  updates: { on: string; code: string | null }[];
  /** When USCIS last touched the case (its updatedAtTimestamp), in USCIS's own shape; null when it didn't say. */
  stamp: string | null;
}

/** A USCIS timestamp: the day, the time to the second, an optional fraction, Z. Checked apart, so no pattern nests. */
const STAMP_HEAD = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/;
const STAMP_TAIL = /^(?:Z|\.\dZ|\.\d\dZ|\.\d\d\dZ)$/;
function cleanStamp(v: string | null | undefined): string | null {
  if (typeof v !== "string" || v.length > 30) return null;
  return STAMP_HEAD.test(v) && STAMP_TAIL.test(v.slice(19)) && Number.isFinite(Date.parse(v)) ? v : null;
}

/** One read as sent, checked field by field; null when it isn't one. */
export function cleanRead(raw: {
  receipt: string;
  form?: string | null;
  status?: string | null;
  receivedOn?: string | null;
  updates: { on: string; code?: string | null }[];
  stamp?: string | null;
}): AccountRead | null {
  const receipt = raw.receipt.trim().toUpperCase();
  if (!RECEIPT.test(receipt)) return null;
  const form = raw.form && FORM.test(raw.form.trim().toUpperCase()) ? raw.form.trim().toUpperCase() : null;
  const status = raw.status && STATUS.test(raw.status.trim()) ? raw.status.trim() : null;
  const receivedOn = raw.receivedOn && DAY.test(raw.receivedOn) ? raw.receivedOn : null;
  const updates = raw.updates
    .slice(0, MAX_UPDATES * 2)
    .filter((u) => DAY.test(u.on))
    .map((u) => ({ on: u.on, code: u.code && CODE.test(u.code) ? u.code : null }));
  return { receipt, form, status, receivedOn, updates: mergeUpdates([], updates), stamp: cleanStamp(raw.stamp) };
}

/**
 * A silent update: USCIS touched the case (its timestamp moved forward) with no new event and no new status. People
 * watch for these by hand; USCIS doesn't say what changed. Never on a first read, and never when anything else moved,
 * since that's an ordinary change. The new timestamp when it is one, else null.
 */
export function silentUpdate(
  prev: { stamp?: string; status?: string; updates: readonly { on: string; code?: string | null }[] } | null,
  read: AccountRead,
): string | null {
  if (!prev?.stamp || !read.stamp) return null;
  if (Date.parse(read.stamp) <= Date.parse(prev.stamp)) return null;
  if (read.status && prev.status && read.status !== prev.status) return null;
  const seen = new Set(prev.updates.map((u) => `${u.on}|${u.code ?? ""}`));
  if (read.updates.some((u) => !seen.has(`${u.on}|${u.code ?? ""}`))) return null;
  return read.stamp;
}

/** A USCIS timestamp as people read it, in Eastern time: "Dec 8, 2026 at 3:12 PM ET". */
export function easternStamp(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  return `${day} at ${time} ET`;
}

/** Two lists of updates as one: each day and code once, oldest first, the newest MAX_UPDATES kept. */
export function mergeUpdates(
  a: readonly { on: string; code: string | null }[],
  b: readonly { on: string; code: string | null }[],
): { on: string; code: string | null }[] {
  const seen = new Map<string, { on: string; code: string | null }>();
  for (const u of [...a, ...b]) seen.set(`${u.on}|${u.code ?? ""}`, { on: u.on, code: u.code });
  return [...seen.values()].sort((x, y) => x.on.localeCompare(y.on) || (x.code ?? "").localeCompare(y.code ?? "")).slice(-MAX_UPDATES);
}

/** A saved case's receipt field and receipt-date field for each form. */
export const FORM_FIELDS: Record<string, { receipt: string; date?: string }> = {
  "I-140": { receipt: "i140ReceiptNumber", date: "i140ReceiptDate" },
  "I-485": { receipt: "i485ReceiptNumber", date: "i485ReceiptDate" },
  "I-485J": { receipt: "i485ReceiptNumber", date: "i485ReceiptDate" },
  "I-765": { receipt: "eadReceiptNumber" },
  "I-131": { receipt: "apReceiptNumber" },
};

export const RECEIPT_FIELDS = ["i140ReceiptNumber", "i485ReceiptNumber", "eadReceiptNumber", "apReceiptNumber"] as const;

const tidyReceipt = (v: unknown) => (typeof v === "string" ? v.toUpperCase().replace(/[^A-Z0-9]/g, "") : "");

export interface CaseLike {
  _id: string;
  caseStatus: string;
  isSample?: boolean;
  [field: string]: unknown;
}

export type Placement =
  | { kind: "held"; caseId: string }
  | { kind: "fill"; caseId: string; fields: Record<string, string> }
  | { kind: "none" };

/** Where a read receipt belongs among the account's saved cases, by the rule at the top of this file. */
export function placeRead(read: AccountRead, cases: readonly CaseLike[]): Placement {
  const holder = cases.find((c) => RECEIPT_FIELDS.some((f) => tidyReceipt(c[f]) === read.receipt));
  if (holder) return { kind: "held", caseId: holder._id };
  const where = read.form ? FORM_FIELDS[read.form] : undefined;
  if (!where) return { kind: "none" };
  const own = cases.filter((c) => c.isSample !== true && c.caseStatus !== "closed" && c.caseStatus !== "complete");
  if (own.length !== 1) return { kind: "none" };
  const c = own[0]!;
  if (tidyReceipt(c[where.receipt]) !== "") return { kind: "none" };
  const fields: Record<string, string> = { [where.receipt]: read.receipt };
  if (where.date && read.receivedOn && !c[where.date]) fields[where.date] = read.receivedOn;
  return { kind: "fill", caseId: c._id, fields };
}

/** A receipt as a notification shows it: the letters and the last four digits. */
export function maskedReceipt(receipt: string): string {
  return `${receipt.slice(0, 3)}••••••${receipt.slice(-4)}`;
}
