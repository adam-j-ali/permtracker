/**
 * The browser extension's sign-in, as plain rules, so they're tested without Convex.
 *
 * HOW A BROWSER SIGNS IN. The extension opens /settings/extension through Chrome's own sign-in window
 * (`chrome.identity.launchWebAuthFlow`). The person signs in there with whatever they use on the site (Google, a
 * password, an emailed code), sees what the extension will be able to read, and says yes. The page then asks Convex for
 * a session token (`extensionLink.connect`) and hands it back to that one extension through Chrome's own redirect
 * address, `https://<extension id>.chromiumapp.org/`, which only Chrome can open. The token is shown once and only
 * its SHA-256 is kept, like an API key.
 *
 * WHICH EXTENSIONS MAY ASK. Only the ids in Convex's `EXTENSION_IDS` (comma separated): the Chrome Web Store's id
 * once the listing exists, and a developer's unpacked copy. Any other extension that opens the page is told no before
 * a token is made, so a stranger's extension can't borrow the page to read someone's cases.
 *
 * WHAT A SIGNED-IN EXTENSION SEES. The account's saved cases (each one's stage, DOL's status, its next deadline, its
 * USCIS receipts, a family case's I-130 included, and its visa bulletin line) and the alerts sent to the account's
 * address. It can turn a saved case's
 * watch on or off, watch a looked-up case or receipt by the account's address, and stop an alert. It can't edit a
 * case, see documents or notes, or change anything else.
 */

import { shownWorker } from "./caseLabel";
import { formatCaseStatus, formatProgressStatus } from "./notificationHelpers";
import { extractDeadlines } from "./dashboardHelpers";
import { bulletinCategoryOf, bulletinCountryOf, chargeabilityOf, petitionFormOf, type CaseBasis, type EbCategory } from "./perm/greenCard";
import { UNDER_AUDIT } from "./perm/deadlines/auditAnswer";
import { shownProgress } from "./perm/statusCalculation";
import { isCaseOpen } from "./perm/statusTypes";
import { normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";
import { savedPriorityDate } from "./savedPriorityDate";

import { EXTENSION_ID_RE } from "./extensionIds";

export { EXTENSION_ID_RE, SESSION_TOKEN_BODY, SESSION_TOKEN_PREFIX, SESSION_TOKEN_RE, redirectFor } from "./extensionIds";

/** How long a browser stays signed in before the extension asks again. */
export const SESSION_DAYS = 180;

/** Browsers one account may have signed in at once; the oldest is signed out to make room. */
export const MAX_SESSIONS = 10;

/** The most saved cases one answer carries, open cases first. */
export const CASES_SHOWN = 50;

/** The extension ids allowed to sign in, read from Convex's `EXTENSION_IDS`. */
export function allowedExtensionIds(env: string | undefined): string[] {
  return (env ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => EXTENSION_ID_RE.test(s));
}

/** The USCIS receipts a saved case holds, named by form. */
const RECEIPT_FIELDS = [
  ["i130ReceiptNumber", "I-130"],
  ["i140ReceiptNumber", "I-140"],
  ["i485ReceiptNumber", "I-485"],
  ["eadReceiptNumber", "I-765"],
  ["apReceiptNumber", "I-131"],
] as const;

export interface CaseForExtension {
  _id: string;
  caseNumber?: string;
  employerName: string;
  positionTitle: string;
  beneficiaryIdentifier?: string;
  caseStatus: string;
  progressStatus: string;
  isSample?: boolean;
  liveStatus?: string;
  liveStatusSeenAt?: number;
  liveStatusIsFinal?: boolean;
  watchEnabled?: boolean;
  i130ReceiptNumber?: string;
  i140ReceiptNumber?: string;
  i485ReceiptNumber?: string;
  eadReceiptNumber?: string;
  apReceiptNumber?: string;
  ebCategory?: string;
  i140Category?: string;
  countryOfBirth?: string;
  chargeabilityCountry?: string;
  caseBasis?: CaseBasis;
  derivative?: boolean;
  eta9089FilingDate?: string;
  i130FilingDate?: string;
  i140FilingDate?: string;
  retainedPriorityDate?: string;
}

export interface CaseSummary {
  id: string;
  employer: string;
  position: string;
  /** The firm's own name for the person, for an attorney's or employer's list. */
  beneficiary: string | null;
  /** The DOL number when it's one DOL's case status knows. */
  caseNumber: string | null;
  stage: string;
  progress: string;
  open: boolean;
  sample: boolean;
  dolStatus: string | null;
  dolStatusSeenAt: number | null;
  dolStatusFinal: boolean;
  /** Whether the app watches DOL for this case now. */
  watching: boolean;
  /** Whether it can: a DOL number, and not the sample case. */
  watchable: boolean;
  nextDeadline: { label: string; date: string; daysUntil: number } | null;
  receipts: { form: string; receipt: string }[];
  bulletinLine: { category: string; country: string } | null;
  /** The priority date the line is counted from, in words, only for an account that allows it here (lib/savedPriorityDate.ts). */
  priorityDate?: string;
}

const RECEIPT_SHAPE = /^[A-Z]{3}\d{10}$/;

/**
 * One saved case as the extension shows it, from the app's own rules: the deadlines the dashboard lists
 * (`extractDeadlines`), the stage names the app writes, the watch switch the app's DOL sweep reads, and the bulletin
 * line the case's alerts use.
 */
export function summarizeCase(c: CaseForExtension, todayISO: string, accountWatchOn: boolean, priorityAllowed = false): CaseSummary {
  const parsed = c.caseNumber ? normaliseFlagCaseNumber(c.caseNumber) : null;
  const sample = c.isSample === true;
  const watchable = !!parsed && !sample;
  const open = isCaseOpen(c);
  const progress = shownProgress(c as Parameters<typeof shownProgress>[0], todayISO);
  let nextDeadline: CaseSummary["nextDeadline"] = null;
  if (open) {
    // The dashboard's own list, soonest first: an overdue one is the most urgent next step.
    const all = extractDeadlines(c as Parameters<typeof extractDeadlines>[0], todayISO);
    const first = [...all].sort((a, b) => a.date.localeCompare(b.date))[0];
    if (first) nextDeadline = { label: first.label, date: first.date, daysUntil: first.daysUntil };
  }
  const receipts: CaseSummary["receipts"] = [];
  for (const [field, form] of RECEIPT_FIELDS) {
    const raw = c[field]?.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (raw && RECEIPT_SHAPE.test(raw)) receipts.push({ form: field === "i140ReceiptNumber" ? petitionFormOf(c as { ebCategory?: EbCategory }) : form, receipt: raw });
  }
  const category = bulletinCategoryOf({ ebCategory: c.ebCategory, i140Category: c.i140Category } as Parameters<typeof bulletinCategoryOf>[0]);
  const country = bulletinCountryOf(chargeabilityOf(c));
  const priorityDate = category && country ? savedPriorityDate(c as Parameters<typeof savedPriorityDate>[0], priorityAllowed) : null;
  return {
    id: c._id,
    employer: c.employerName,
    position: c.positionTitle,
    beneficiary: shownWorker(c.beneficiaryIdentifier) || null,
    caseNumber: parsed?.caseNumber ?? null,
    stage: formatCaseStatus(c.caseStatus, petitionFormOf(c as { ebCategory?: EbCategory })),
    progress: progress.underAudit ? UNDER_AUDIT : formatProgressStatus(progress.progressStatus),
    open,
    sample,
    dolStatus: c.liveStatus ?? null,
    dolStatusSeenAt: c.liveStatusSeenAt ?? null,
    dolStatusFinal: c.liveStatusIsFinal === true,
    watching: watchable && accountWatchOn && c.watchEnabled !== false,
    watchable,
    nextDeadline,
    receipts,
    bulletinLine: category && country ? { category, country } : null,
    ...(priorityDate ? { priorityDate } : {}),
  };
}

/** Open cases first, then the soonest deadline, then the rest by employer. */
export function orderSummaries(cases: CaseSummary[]): CaseSummary[] {
  return [...cases].sort((a, b) => {
    if (a.open !== b.open) return a.open ? -1 : 1;
    const da = a.nextDeadline?.date ?? "9999";
    const db = b.nextDeadline?.date ?? "9999";
    if (da !== db) return da.localeCompare(db);
    return a.employer.localeCompare(b.employer);
  });
}
