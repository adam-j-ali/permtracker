/**
 * The signed-in side of the popup: signing in with the site's own sign-in, the account's saved cases and receipts,
 * and its alerts, as plain data so the wording is tested without a page.
 *
 * HOW SIGN-IN WORKS. The popup asks Chrome to open /settings/extension in Chrome's own sign-in window
 * (`chrome.identity.launchWebAuthFlow`). The person signs in there however they sign in to the site, sees what the
 * extension may read, and says yes. The site hands a session token back to this extension alone, through
 * `https://<this extension's id>.chromiumapp.org/`, which only Chrome can open. The token is kept in this browser's
 * extension storage and sent only to permtracker.app, as `Authorization`. Signing out deletes it here and there.
 *
 * Two sides, one list. Someone waiting on their own case sees each case's status, receipts and next step; an
 * attorney, paralegal or employer sees the cases list with each one's person and its next deadline. Which side comes
 * from the role the account picked on the site (`audience`), and either way every case shows both.
 */
import { nextStepsFor } from "../../convex/lib/alertNextSteps";
import { formatInt, formatShare } from "../../convex/lib/format";
import { shortDate, monthLabel } from "../../convex/lib/months";
import { parseCutoff } from "../../convex/lib/perm/calculators/priorityDate";
import { canonicalStatus } from "../../src/lib/caseStatusVocabulary";
import { isProgramApproval, normaliseRecordCaseNumber } from "../../src/lib/flagCaseNumber";
import { caseStatusTint, prettyStatus } from "../../src/lib/statusTone";
import { API_ORIGIN } from "./api";
import { asTint, parseBulletin, type BulletinData, type Link, type Tint } from "./answers";
import { getJson, isNum, isObj, isStr, ours, sendJson, strOrNull, type Fetch, type Reply } from "./client";
import { parseBlocks } from "./blocks";
import type { UscisReading } from "./uscis/view";
import type { VisaReading } from "./visa/view";
import { cutoffLabel } from "../../convex/lib/perm/calculators/priorityDate";

export const TOKEN_KEY = "pt-session";
const TOKEN_RE = /^pt_ext_[0-9A-Za-z]{40}$/;

/** The page that signs this extension in. */
export function connectUrl(extensionId: string): string {
  return `${API_ORIGIN}/settings/extension?${new URLSearchParams({ connect: extensionId }).toString()}`;
}

/** The token in the address Chrome handed back, or why there isn't one. */
export function tokenFromRedirect(url: string | undefined, extensionId: string): { ok: true; token: string } | { ok: false; message: string } {
  const expected = `https://${extensionId}.chromiumapp.org/connected`;
  if (!url || !url.startsWith(`${expected}#`)) return { ok: false, message: "Sign-in didn't finish. Try again." };
  const params = new URLSearchParams(url.slice(expected.length + 1));
  if (params.get("error") === "cancelled") return { ok: false, message: "Sign-in was cancelled." };
  const token = params.get("token") ?? "";
  return TOKEN_RE.test(token) ? { ok: true, token } : { ok: false, message: "Sign-in didn't finish. Try again." };
}

export interface TokenStore {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(key: string): Promise<void>;
}

/** What the popup asks the service worker to do. */
export const SIGN_IN_MESSAGE = "pt-sign-in";
/** Set by a finished sign-in, so the next popup opens on the cases (session storage). */
export const SHOW_ACCOUNT_KEY = "pt-show-account";

/**
 * The whole sign-in, run by the service worker: Chrome closes the popup as soon as its sign-in window takes focus, so
 * a popup that ran this itself would be gone before the token came back.
 */
export async function signInWith(
  launch: (url: string) => Promise<string | undefined>,
  store: TokenStore,
  extensionId: string,
  session: Pick<TokenStore, "set">,
): Promise<{ ok: true } | { ok: false; message: string }> {
  let url: string | undefined;
  try {
    url = await launch(connectUrl(extensionId));
  } catch {
    url = undefined;
  }
  const got = tokenFromRedirect(url, extensionId);
  if (!got.ok) return got;
  await store.set({ [TOKEN_KEY]: got.token });
  await session.set({ [SHOW_ACCOUNT_KEY]: true });
  return { ok: true };
}

export async function savedToken(store: TokenStore): Promise<string | null> {
  const got = await store.get(TOKEN_KEY).catch((): Record<string, unknown> => ({}));
  const t = got[TOKEN_KEY];
  return typeof t === "string" && TOKEN_RE.test(t) ? t : null;
}

/* ------------------------------------------------------------------ */
/* The account answer                                                  */
/* ------------------------------------------------------------------ */

export interface SavedCase {
  id: string;
  employer: string;
  position: string;
  beneficiary: string | null;
  caseNumber: string | null;
  stage: string;
  progress: string;
  open: boolean;
  sample: boolean;
  dolStatus: string | null;
  dolStatusFinal: boolean;
  watching: boolean;
  watchable: boolean;
  nextDeadline: { label: string; date: string; daysUntil: number } | null;
  receipts: { form: string; receipt: string }[];
  bulletinLine: { category: string; country: string } | null;
  /** The priority date the line is counted from, in words; null when our server doesn't send one. */
  priorityDate: string | null;
}

export interface SavedReceipt {
  receipt: string;
  url: string;
  form: string | null;
  seen: { status: string; word: string; tint: string; since: string; checked: string } | null;
  block: { block: string; url: string } | null;
  month: { month: string; counted: number; approved: number; waiting: number } | null;
}

export interface AlertRow {
  kind: "case" | "uscis" | "bulletin" | "employer" | "block" | "queue";
  id: string;
  label: string;
  active: boolean;
  confirmed: boolean;
}

export interface Account {
  email: string | null;
  audience: string;
  cases: SavedCase[];
  totalCases: number;
  truncated: boolean;
  receipts: SavedReceipt[];
  bulletin: Record<string, BulletinData | null>;
  alerts: AlertRow[] | null;
  /** Reading the person's own USCIS account; null from a site that doesn't send it yet. */
  uscisReading: UscisReading | null;
  visaReading: VisaReading | null;
}

/** The account's USCIS reading state, as convex/uscisAccountReads.ts `readingFor` sends it. */
export function parseUscisReading(d: unknown): UscisReading | null {
  if (!isObj(d) || typeof d.open !== "boolean" || typeof d.on !== "boolean" || !isStr(d.consentVersion) || !Array.isArray(d.reads)) return null;
  const reads: UscisReading["reads"] = [];
  for (const r of d.reads) {
    if (!isObj(r) || !isStr(r.receipt) || !isNum(r.readAt) || typeof r.onCase !== "boolean") continue;
    const last = isObj(r.lastUpdate) && isStr(r.lastUpdate.on) ? { on: r.lastUpdate.on, code: strOrNull(r.lastUpdate.code) } : null;
    reads.push({ receipt: r.receipt, form: strOrNull(r.form), status: strOrNull(r.status), lastUpdate: last, readAt: r.readAt, onCase: r.onCase });
  }
  return { open: d.open, on: d.on, consentVersion: d.consentVersion, consentedAt: isNum(d.consentedAt) ? d.consentedAt : null, reads, view: parseBlocks(d.view) };
}

function parseCase(c: unknown): SavedCase | null {
  if (!isObj(c) || !isStr(c.id) || !isStr(c.employer) || !isStr(c.position) || !isStr(c.stage) || !isStr(c.progress)) return null;
  if (typeof c.open !== "boolean" || typeof c.watching !== "boolean" || typeof c.watchable !== "boolean" || !Array.isArray(c.receipts)) return null;
  const d = isObj(c.nextDeadline) && isStr(c.nextDeadline.label) && isStr(c.nextDeadline.date) && isNum(c.nextDeadline.daysUntil)
    ? { label: c.nextDeadline.label, date: c.nextDeadline.date, daysUntil: c.nextDeadline.daysUntil }
    : null;
  const receipts = c.receipts.flatMap((r) => (isObj(r) && isStr(r.form) && isStr(r.receipt) ? [{ form: r.form, receipt: r.receipt }] : []));
  const line = isObj(c.bulletinLine) && isStr(c.bulletinLine.category) && isStr(c.bulletinLine.country)
    ? { category: c.bulletinLine.category, country: c.bulletinLine.country }
    : null;
  return {
    id: c.id,
    employer: c.employer,
    position: c.position,
    beneficiary: strOrNull(c.beneficiary),
    caseNumber: strOrNull(c.caseNumber),
    stage: c.stage,
    progress: c.progress,
    open: c.open,
    sample: c.sample === true,
    dolStatus: strOrNull(c.dolStatus),
    dolStatusFinal: c.dolStatusFinal === true,
    watching: c.watching,
    watchable: c.watchable,
    nextDeadline: d,
    receipts,
    bulletinLine: line,
    priorityDate: strOrNull(c.priorityDate),
  };
}

function parseReceipt(r: unknown): SavedReceipt | null {
  if (!isObj(r) || !isStr(r.receipt) || !ours(r.url)) return null;
  const s = isObj(r.seen) && isStr(r.seen.status) && isStr(r.seen.word) && isStr(r.seen.tint) && isStr(r.seen.since) && isStr(r.seen.checked)
    ? { status: r.seen.status, word: r.seen.word, tint: r.seen.tint, since: r.seen.since, checked: r.seen.checked }
    : null;
  const block = isObj(r.block) && isStr(r.block.block) && ours(r.block.url) ? { block: r.block.block, url: r.block.url } : null;
  const m = isObj(r.month) && isStr(r.month.month) && isNum(r.month.counted) && isNum(r.month.approved) && isNum(r.month.waiting)
    ? { month: r.month.month, counted: r.month.counted, approved: r.month.approved, waiting: r.month.waiting }
    : null;
  return { receipt: r.receipt, url: r.url, form: strOrNull(r.form), seen: s, block, month: m };
}

const ALERT_LISTS: { key: string; kind: AlertRow["kind"]; label: (row: Record<string, unknown>) => string | null }[] = [
  { key: "caseAlerts", kind: "case", label: (r) => (isStr(r.caseNumber) ? `Case ${r.caseNumber}` : null) },
  { key: "uscisAlerts", kind: "uscis", label: (r) => (isStr(r.receipt) ? `Receipt ${r.receipt}` : null) },
  {
    key: "bulletinAlerts",
    kind: "bulletin",
    label: (r) => (isStr(r.category) && isStr(r.country) ? `Visa bulletin, ${r.category} ${r.country}` : null),
  },
  { key: "employerAlerts", kind: "employer", label: (r) => (isStr(r.employerName) ? `Employer: ${r.employerName}` : null) },
  { key: "blockAlerts", kind: "block", label: (r) => (isStr(r.block) ? `Receipt block ${r.block}${isStr(r.form) ? `, ${r.form}` : ""}` : null) },
  { key: "queueAlerts", kind: "queue", label: (r) => (isStr(r.filingMonth) ? `DOL's line for ${monthLabel(r.filingMonth)} filings` : null) },
];

function parseAlerts(a: unknown): AlertRow[] | null {
  if (!isObj(a)) return null;
  const out: AlertRow[] = [];
  for (const list of ALERT_LISTS) {
    const rows = a[list.key];
    if (!Array.isArray(rows)) continue;
    for (const r of rows) {
      if (!isObj(r) || !isStr(r.id) || typeof r.active !== "boolean") continue;
      const label = list.label(r);
      if (label) out.push({ kind: list.kind, id: r.id, label, active: r.active, confirmed: r.confirmed === true });
    }
  }
  return out;
}

export function parseAccount(d: unknown): Account | null {
  if (!isObj(d) || !Array.isArray(d.cases) || !isNum(d.totalCases) || !isStr(d.audience)) return null;
  const cases = d.cases.map(parseCase);
  if (cases.some((c) => c === null)) return null;
  const receipts = Array.isArray(d.receipts) ? d.receipts.flatMap((r) => { const p = parseReceipt(r); return p ? [p] : []; }) : [];
  const bulletin: Record<string, BulletinData | null> = {};
  if (isObj(d.bulletin)) for (const [k, v] of Object.entries(d.bulletin)) bulletin[k] = v === null ? null : parseBulletin(v);
  return {
    email: strOrNull(d.email),
    audience: d.audience,
    cases: cases as SavedCase[],
    totalCases: d.totalCases,
    truncated: d.truncated === true,
    receipts,
    bulletin,
    alerts: d.alerts === null ? null : parseAlerts(d.alerts),
    uscisReading: parseUscisReading(d.uscisReading),
    visaReading: isObj(d.visaReading) && typeof d.visaReading.open === "boolean" && typeof d.visaReading.on === "boolean" ? { open: d.visaReading.open, on: d.visaReading.on } : null,
  };
}

/* ------------------------------------------------------------------ */
/* Requests                                                            */
/* ------------------------------------------------------------------ */

export interface AccountDeps {
  fetch: Fetch;
  version: string;
}

export function loadAccount(deps: AccountDeps, token: string): Promise<Reply<Account>> {
  return getJson(deps.fetch, "/api/extension/account", parseAccount, { version: deps.version, token });
}

export type AlertChange =
  | { do: "saved"; caseId: string; enabled: boolean }
  | { do: "watch"; kind: "case" | "receipt"; number: string }
  | { do: "stop"; kind: AlertRow["kind"]; id: string };

export function changeAlert(deps: AccountDeps, token: string, change: AlertChange) {
  return sendJson(deps.fetch, "/api/extension/alerts", "POST", change, { version: deps.version, token });
}

export function signOutRemote(deps: AccountDeps, token: string) {
  return sendJson(deps.fetch, "/api/extension/account", "DELETE", undefined, { version: deps.version, token });
}

/* ------------------------------------------------------------------ */
/* What the popup shows                                                */
/* ------------------------------------------------------------------ */

export interface ReceiptLine {
  form: string;
  receipt: string;
  status: { text: string; tint: Tint } | null;
  detail: string;
  link: Link;
}

export interface CaseCard {
  id: string;
  title: string;
  subtitle: string;
  stage: string;
  status: { text: string; tint: Tint } | null;
  /** The next deadline, or the step after DOL's decision. */
  next: { text: string; urgent: boolean } | null;
  receipts: ReceiptLine[];
  bulletin: string | null;
  /** "Priority date Mar 3, 2019, kept from an earlier approved I-140" */
  priority: string | null;
  watch: { watching: boolean } | null;
  link: Link;
}

export interface AccountView {
  heading: string;
  side: "practice" | "own";
  cards: CaseCard[];
  more: string | null;
  alerts: AlertRow[] | null;
  alertsNote: string | null;
}

/** "in 12 days", "today", "3 days overdue". */
export function whenWords(daysUntil: number): string {
  if (daysUntil === 0) return "today";
  if (daysUntil < 0) return `${formatInt(-daysUntil)} ${daysUntil === -1 ? "day" : "days"} overdue`;
  return `in ${formatInt(daysUntil)} ${daysUntil === 1 ? "day" : "days"}`;
}

function nextFor(c: SavedCase): CaseCard["next"] {
  if (c.nextDeadline) {
    const d = shortDate(c.nextDeadline.date) ?? c.nextDeadline.date;
    return { text: `${c.nextDeadline.label}: ${d}, ${whenWords(c.nextDeadline.daysUntil)}`, urgent: c.nextDeadline.daysUntil <= 7 };
  }
  // No deadline ahead: the step after DOL's word, as the alert emails say it.
  const ref = c.caseNumber ? normaliseRecordCaseNumber(c.caseNumber) : null;
  if (!ref || !c.dolStatus) return null;
  const status = canonicalStatus(c.dolStatus);
  const steps = nextStepsFor({
    program: ref.program,
    caseNumber: ref.caseNumber,
    status,
    isFinal: c.dolStatusFinal,
    approved: isProgramApproval(ref.program, status),
    employerName: c.employer,
    jobTitle: c.position,
  });
  const first = steps?.steps[0];
  return first ? { text: `${first.title}: ${first.body}`, urgent: false } : null;
}

function receiptLine(r: { form: string; receipt: string }, saved: SavedReceipt | undefined, account: string | null): ReceiptLine {
  const seen = saved?.seen ?? null;
  const parts: string[] = [];
  if (seen) parts.push(`${seen.status}, since ${shortDate(seen.since) ?? seen.since}; checked ${shortDate(seen.checked) ?? seen.checked}`);
  // The same popup lists what their own account showed further down, so this line never reads as if nothing is known.
  else parts.push(account ? `Your USCIS account showed: ${account}` : "Not checked by us yet");
  if (saved?.month) {
    parts.push(
      `Received ${monthLabel(saved.month.month)}: ${formatShare(saved.month.approved)} of that month's ${saved.form ?? r.form} cases approved, ${formatShare(saved.month.waiting)} waiting`,
    );
  }
  return {
    form: r.form,
    receipt: r.receipt,
    status: seen ? { text: seen.word, tint: asTint(seen.tint) } : null,
    detail: parts.join(". "),
    link: { href: saved?.url ?? `${API_ORIGIN}/uscis-case-status?receipt=${encodeURIComponent(r.receipt)}`, text: `See receipt ${r.receipt}` },
  };
}

function bulletinWords(line: BulletinData | null | undefined): string | null {
  if (!line) return null;
  const fa = cutoffLabel(parseCutoff(line.finalAction ?? undefined));
  const df = line.datesForFiling === null ? "" : `, dates for filing ${cutoffLabel(parseCutoff(line.datesForFiling))}`;
  return `${line.name}: final action ${fa}${df} in the ${monthLabel(line.month)} bulletin`;
}

export function accountView(a: Account): AccountView {
  const side = a.audience === "practice" ? "practice" : a.audience === "own-case" ? "own" : a.cases.length > 1 ? "practice" : "own";
  const byReceipt = new Map(a.receipts.map((r) => [r.receipt, r]));
  const shownByAccount = new Map(a.uscisReading?.reads.map((r) => [r.receipt, r.status]));
  const cards = a.cases.map((c): CaseCard => {
    const who = c.beneficiary && side === "practice" ? `${c.beneficiary}, ${c.employer}` : c.employer;
    return {
      id: c.id,
      title: c.sample ? `${who} (sample case)` : who,
      subtitle: c.position,
      stage: `${c.stage}, ${c.progress.toLowerCase()}`,
      status: c.dolStatus ? { text: `DOL: ${prettyStatus(c.dolStatus)}`, tint: caseStatusTint(c.dolStatus) } : null,
      next: c.open ? nextFor(c) : null,
      receipts: c.receipts.map((r) => receiptLine(r, byReceipt.get(r.receipt), shownByAccount.get(r.receipt) ?? null)),
      bulletin: c.bulletinLine ? bulletinWords(a.bulletin[`${c.bulletinLine.category}:${c.bulletinLine.country}`]) : null,
      priority: c.priorityDate ? `Priority date ${c.priorityDate}` : null,
      watch: c.watchable ? { watching: c.watching } : null,
      link: { href: `${API_ORIGIN}/cases/${encodeURIComponent(c.id)}`, text: "Open in PERM Tracker" },
    };
  });
  const shown = a.cases.length;
  return {
    heading: side === "practice" ? "Your cases" : shown === 1 ? "Your case" : "Your cases",
    side,
    cards,
    more: a.totalCases > shown || a.truncated ? `Showing ${formatInt(shown)} of ${formatInt(a.totalCases)}${a.truncated ? " or more" : ""}, soonest deadline first.` : null,
    alerts: a.alerts,
    alertsNote: a.alerts === null ? "Confirm your account's email address on PERM Tracker to see and stop your alerts here." : null,
  };
}

