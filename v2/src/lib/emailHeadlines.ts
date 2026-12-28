/**
 * What an alert email says in large type: the one thing that happened, in a sentence, with the colour that status
 * carries everywhere on the site. The government's own words for it follow right under, on the strip.
 */
import { prettyStatus, type CaseStatusTint } from "./statusTone";
import { USCIS_STATUS_GROUPS } from "./uscis/statusGroups";
import { readVisaStatus, visaStatus } from "../../convex/lib/visaStatus";

/** A status as an email prints it: DOL's capitals as a name, anything else (a short name like PWD too) as it's written. */
export const shownStatus = (status: string): string => (/^[A-Z][A-Z -]{4,}$/.test(status) ? prettyStatus(status) : status);

/** What a DOL case did: "Your PERM case is certified". `lead` is "This" for a case someone tracks for another person. */
export function caseHeadline(noun: string, status: string, lead: "Your" | "This" = "Your"): string {
  const s = status.trim().toUpperCase();
  const it = `${lead} ${noun}`;
  const its = `${lead.toLowerCase()} ${noun}`;
  if (/^DENIED\b/.test(s)) return `DOL denied ${its}`;
  switch (s) {
    case "CERTIFIED":
      return `${it} is certified`;
    case "WITHDRAWN":
      return `${it} was withdrawn`;
    case "DETERMINATION ISSUED":
      return "DOL issued the prevailing wage";
    case "RFI ISSUED":
      return "DOL asked for more information";
    case "ANALYST REVIEW":
      return `${it} is in analyst review`;
    case "APPLICATION ON HOLD":
      return `DOL put ${its} on hold`;
    default:
      return `${it} moved to ${shownStatus(status)}`;
  }
}

/** A USCIS title's group on the site's one list of USCIS's wordings, or undefined for one it doesn't hold. */
const uscisGroup = (title: string) => USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title))?.key;

/** A USCIS title's colour, by its group; anything undecided, or not on the list, waits. */
export function uscisTint(title: string): CaseStatusTint {
  const group = uscisGroup(title);
  if (group === "approved") return "good";
  if (group === "denied" || group === "rejected" || group === "revoked") return "bad";
  if (group === "withdrawn") return "withdrawn";
  return group === "closed" || group === "decided" ? "flat" : "wait";
}

const MOVED = (what: string): string => `Your ${what} moved at USCIS`;

/**
 * A status its group's verdict would get wrong: a notice of intent asks for an answer and decides nothing yet, and a missed
 * appointment has to be moved within days.
 */
const OWN_HEADLINE: Readonly<Record<string, (what: string) => string>> = {
  "Notice of Intent to Deny Was Sent": (what) => `USCIS sent a notice of intent to deny your ${what}`,
  "Intent to Revoke Notice Was Issued": (what) => `USCIS sent a notice of intent to revoke your ${what}`,
  "Intent to Revoke Notice Was Sent": (what) => `USCIS sent a notice of intent to revoke your ${what}`,
  "Notice Of USCIS' Intent To Terminate My Status Was Mailed": () => "USCIS sent a notice of intent to end your status",
  // Ten days to ask for a new one, so the headline says what was missed.
  "Failure to Appear for Interview": (what) => `USCIS says the interview for your ${what} was missed`,
  "Failure to Appear for Biometrics Appointment": (what) => `USCIS says the fingerprint appointment for your ${what} was missed`,
  "TPS Country Designation Terminated by FRN": MOVED,
  "Withdrawal Notice Was Sent": MOVED,
  "Appeal/Motion Was Dismissed": () => "USCIS dismissed an appeal or motion",
};

const VERDICT: Readonly<Record<string, string>> = {
  approved: "USCIS approved",
  denied: "USCIS denied",
  rejected: "USCIS rejected",
  revoked: "USCIS revoked",
  closed: "USCIS closed",
  decided: "USCIS decided",
};

/**
 * What a USCIS receipt did: "USCIS approved your I-140". A verdict is said only when the status before it wasn't one of
 * the same kind: a card mailed after an approval is a step, never a second approval.
 */
export function receiptHeadline(form: string | null, from: string, to: string): string {
  const what = form ?? "receipt";
  const own = OWN_HEADLINE[to];
  if (own && from !== to) return own(what);
  const group = uscisGroup(to);
  if (group && group !== uscisGroup(from)) {
    const verdict = VERDICT[group];
    if (verdict) return `${verdict} your ${what}`;
    if (group === "rfe") return "USCIS asked for more evidence";
  }
  return MOVED(what);
}

/** The colour of a saved case's own line: a consulate's status, else USCIS's title. */
export function progressTint(status: string): CaseStatusTint {
  const key = readVisaStatus(status);
  if (!key) return uscisTint(status);
  const tone = visaStatus(key)?.tone;
  return tone === "good" || tone === "bad" ? tone : "wait";
}
