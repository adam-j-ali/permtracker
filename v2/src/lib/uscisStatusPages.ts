/**
 * Which USCIS statuses have a page of their own at /uscis-case-statuses/[status], and what each is called there. One
 * rule, read by the route, the sitemap, the index's links and the lookup: a title in USCIS_STATUS_GROUPS that the
 * sample watched at least STATUS_PAGE_FLOOR cases leave, counting every form together. Two spellings of one status
 * share the commoner one's page, and the other answers 308 to it.
 */
import { statusAnchor, USCIS_STATUS_GROUPS, type UscisStatusGroup } from "@/lib/uscis/statusGroups";
import type { NextEntry, NextStatusesDoc } from "@/lib/uscisNext";

export const STATUS_PAGE_FLOOR = 300;

/** USCIS's titles that word one status two ways. Only spelling and the word "Was": nothing that changes the meaning. */
export const SAME_STATUS: readonly (readonly [string, string])[] = [
  ["Case Transferred And New Office Has Jurisdiction", "Case Was Transferred And A New Office Has Jurisdiction"],
  ["Case Approved", "Case Was Approved"],
];

/**
 * A title USCIS's list still has that the cases we check no longer show, with the current wording whose figures stand
 * in on its page. It isn't one of SAME_STATUS's spellings: we don't know the two mean the same, so both keep a page.
 */
export const OLD_WORDINGS: readonly { title: string; standIn: string }[] = [
  { title: "Case Is Being Actively Reviewed By USCIS", standIn: "USCIS Is currently Processing the Case" },
];

export interface StatusPage {
  title: string;
  slug: string;
  group: UscisStatusGroup;
  /** Its all-forms figures: what came next, and how many cases left it. A stand-in page carries the other's. */
  entry: NextEntry;
  /** On an old wording's page, the current wording the figures are for, and whether any case still shows the old one. */
  standIn?: { title: string; seen: boolean };
  /** Other wordings that answer here. */
  also: string[];
}

const allForms = (doc: NextStatusesDoc, title: string) => doc.entries.find((e) => e.form === null && e.status === title) ?? null;

/** The wording of a pair that holds the page: the one more cases left, the first when level. */
function commoner(doc: NextStatusesDoc, pair: readonly [string, string]): string {
  return (allForms(doc, pair[1])?.moves ?? 0) > (allForms(doc, pair[0])?.moves ?? 0) ? pair[1] : pair[0];
}

/** An old wording's page, built while the current wording has one and the old one hasn't earned its own. */
function oldPages(doc: NextStatusesDoc, own: readonly StatusPage[]): StatusPage[] {
  return OLD_WORDINGS.flatMap(({ title, standIn }): StatusPage[] => {
    const group = USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title));
    const now = own.find((p) => p.title === standIn);
    if (!group || !now || own.some((p) => p.title === title)) return [];
    const seen = doc.entries.some((e) => e.status === title);
    return [{ title, slug: statusAnchor(title), group, entry: now.entry, also: [], standIn: { title: standIn, seen } }];
  });
}

/** Every status with a page: those with their own figures, the most moves first, then the old wordings. */
export function statusPages(doc: NextStatusesDoc | null): StatusPage[] {
  if (!doc) return [];
  const spare = new Set(SAME_STATUS.map((p) => (commoner(doc, p) === p[0] ? p[1] : p[0])));
  const own = USCIS_STATUS_GROUPS.flatMap((group) =>
    group.titles.flatMap((title): StatusPage[] => {
      const entry = allForms(doc, title);
      if (spare.has(title) || !entry || entry.moves < STATUS_PAGE_FLOOR) return [];
      const also = SAME_STATUS.filter((p) => p.includes(title)).map((p) => (p[0] === title ? p[1] : p[0]));
      return [{ title, slug: statusAnchor(title), group, entry, also }];
    }),
  ).sort((a, b) => b.entry.moves - a.entry.moves || a.title.localeCompare(b.title));
  return [...own, ...oldPages(doc, own)];
}

/** The page that answers a title, its own or the commoner wording's; null when neither has one. */
export function pageForTitle(doc: NextStatusesDoc | null, title: string): StatusPage | null {
  return statusPages(doc).find((p) => p.title === title || p.also.includes(title)) ?? null;
}

/** Its address, or null. */
export function statusHref(doc: NextStatusesDoc | null, title: string): string | null {
  const page = pageForTitle(doc, title);
  return page ? `/uscis-case-statuses/${page.slug}` : null;
}

/** What an address shows: the page, a 308 to the commoner wording's page, or nothing. */
export function statusAt(doc: NextStatusesDoc | null, slug: string): { page: StatusPage } | { to: string } | null {
  const pages = statusPages(doc);
  const page = pages.find((p) => p.slug === slug);
  if (page) return { page };
  const other = pages.find((p) => p.also.some((t) => statusAnchor(t) === slug));
  return other ? { to: `/uscis-case-statuses/${other.slug}` } : null;
}

/** Every address the route answers: each page's own, and each other wording that answers 308 to one. */
export function statusSlugs(doc: NextStatusesDoc | null): string[] {
  return statusPages(doc).flatMap((p) => [p.slug, ...p.also.map(statusAnchor)]);
}

/** The titles too long for a page title, shortened without changing what each says. */
const SHORT_TITLE: Readonly<Record<string, string>> = {
  "Cancellation Notice for Request for Additional Evidence": "Cancellation Notice for Evidence Request",
  "Case Transferred And New Office Has Jurisdiction": "Case Transferred, New Office Has It",
  "Case Was Received and A Receipt Notice Was Sent": "Case Received and Receipt Notice Sent",
  "Case Was Returned To USCIS By The Executive Office for Immigration Review": "Case Returned to USCIS by EOIR",
  "Case Was Submitted For Quality Review Based On An Approval Recommendation": "Submitted for Quality Review to Approve",
  "Case Was Transferred And A New Office Has Jurisdiction": "Case Transferred, New Office Has It",
  "Case Was Updated To Show Fingerprints Were Taken": "Fingerprints Were Taken",
  "Case Was Updated To Show That No One Appeared for In-Person Processing": "No One Appeared for In-Person Processing",
  "Case is Ready to Be Scheduled for An Interview": "Case Ready to Be Scheduled for Interview",
  "Correspondence Was Received And USCIS Is Reviewing It": "Correspondence Received and Under Review",
  "Department of State Sent Case to USCIS For Review": "State Department Sent Case to USCIS",
  "Interview Was Completed And My Case Must Be Reviewed": "Interview Completed, Case Under Review",
  "Premium Processing Clock Was Restarted for My Case": "Premium Processing Clock Restarted",
  "Premium Processing Clock Was Stopped For My Case": "Premium Processing Clock Stopped",
  "Request For Premium Processing Services Was Received": "Premium Processing Request Received",
  "Response Was Received And My Premium Processing Clock Was Restarted": "Response Received, Premium Clock Restarted",
  "Response To USCIS' Notice of Intent Was Received": "Notice of Intent Response Received",
  "Response To USCIS' Request For Evidence Was Received": "Evidence Request Response Received",
  "Visa Bulletin Not Current Or Case Held In Abeyance": "Visa Bulletin Not Current or Case Held",
  "Request for Initial and Additional Evidence Was Mailed": "Initial and Added Evidence Request Mailed",
  "Card Is Being Returned to USCIS by Post Office": "Post Office Is Returning Card to USCIS",
  "Card Was Determined As Undeliverable By The Post Office": "Post Office Found Card Undeliverable",
  "Card Was Picked Up By The United States Postal Service": "Card Was Picked Up By USPS",
  "Case Was Approved And USCIS Notified The U.S. Consulate or Port of Entry": "Approved, Consulate or Port Notified",
  "Special Immigrant Juvenile Deferred Action Granted": "SIJ Deferred Action Granted",
  "Special Immigrant Juvenile Deferred Action Not Granted": "SIJ Deferred Action Not Granted",
  "Special Immigrant Juvenile Form I-360 Approved With Deferred Action": "SIJ I-360 Approved With Deferred Action",
  "Travel Document Was Destroyed After USCIS Held It For 60 Days": "Travel Document Destroyed After 60 Days",
  "Abandoned for Undeliverable Requests to Appear for Fingerprinting": "Abandoned, Fingerprint Notice Undelivered",
  "Notice Of USCIS' Intent To Terminate My Status Was Mailed": "USCIS Intent to Terminate Status Mailed",
  "Case Rejected Because The Version Of The Form I Sent Is No Longer Accepted": "Case Rejected, Old Form Version",
  "Case Rejected For Form Not Signed And Incorrect Form Version": "Rejected: Not Signed, Wrong Form Version",
  "Case Rejected For Incorrect Fee And Form Not Signed": "Rejected: Wrong Fee, Form Not Signed",
  "Case Rejected For Incorrect Fee And Incorrect Form Version": "Rejected: Wrong Fee, Wrong Form Version",
  "Case Rejected For Incorrect Fee, Payment Not Signed And Incorrect Form Version": "Rejected: Fee, Signature, Form Version",
  "Case Was Rejected Because I Did Not Sign My Form": "Case Rejected, Form Not Signed",
  "Case Was Rejected Because It Was Improperly Filed": "Case Rejected, Improperly Filed",
  "Form G-28 Was Rejected Because It Was Improperly Filed": "G-28 Rejected, Improperly Filed",
  "Parole-based I-765, Application for Employment Authorization rejected, and fee returned": "Parole-based I-765 Rejected, Fee Returned",
  "Petition/Application Was Rejected For Insufficient Funds": "Rejected for Insufficient Funds",
  "Notice Was Returned To USCIS Because The Post Office Could Not Deliver It": "Notice Returned Undeliverable",
};

/** A page's title, short enough that " | PERM Tracker" still fits in 60 characters. */
export function statusPageTitle(title: string): string {
  const room = 60 - " | PERM Tracker".length;
  for (const name of [title, SHORT_TITLE[title] ?? title]) {
    const fits = [`${name}: what it means`, `${name} meaning`, name].find((t) => t.length <= room);
    if (fits) return fits;
  }
  return title;
}

/**
 * A line of its own where the group's says too little, each from a USCIS page read on the day named. A status with no
 * such page keeps its group's line.
 */
export interface OwnMeaning {
  means: string;
  source: { label: string; href: string };
}

const BIOMETRICS = {
  label: "USCIS: preparing for your biometric services appointment",
  href: "https://www.uscis.gov/forms/filing-guidance/preparing-for-your-biometric-services-appointment",
};
const EVIDENCE = { label: "USCIS Policy Manual, evidence", href: "https://www.uscis.gov/policy-manual/volume-1-part-e-chapter-6" };
const PREMIUM = {
  label: "USCIS: how do I request premium processing",
  href: "https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing",
};

export const OWN_MEANINGS_READ = "Dec 24, 2026";

export const OWN_MEANING: Readonly<Record<string, OwnMeaning>> = {
  "Biometrics Appointment Was Scheduled": {
    means: "USCIS set a visit to an Application Support Center to take your fingerprints, photo or signature.",
    source: BIOMETRICS,
  },
  "Case Was Updated To Show Fingerprints Were Taken": {
    means: "USCIS has your fingerprints, which it uses to confirm who you are and run background checks.",
    source: BIOMETRICS,
  },
  "Request for Initial Evidence Was Sent": {
    means: "USCIS asked for required evidence that wasn't sent with the filing.",
    source: EVIDENCE,
  },
  "Request for Additional Evidence Was Sent": {
    means: "USCIS has the required evidence, finds it doesn't fully show eligibility, and asks for more.",
    source: EVIDENCE,
  },
  "Notice of Intent to Deny Was Sent": {
    means: "USCIS says it plans to deny, explains why, and gives a set time to answer.",
    source: EVIDENCE,
  },
  "Case Was Changed To A Premium Processing Case": {
    means: "Premium processing now applies: USCIS acts on the case within a set number of business days.",
    source: PREMIUM,
  },
};

/** The page's one sentence: its own where there is one, else the group's first. */
export function statusMeans(page: Pick<StatusPage, "title" | "group">): string {
  return OWN_MEANING[page.title]?.means ?? /^.*?\.(?=\s|$)/.exec(page.group.means)?.[0] ?? page.group.means;
}

/** The longest description Google shows whole. */
const DESCRIPTION_ROOM = 155;

/** What a search result says under the title: the meaning itself first, then what else the page answers, as far as it fits. */
export function statusDescription(page: Pick<StatusPage, "title" | "group" | "standIn">): string {
  const more = page.standIn
    ? ["what to do, and figures for the wording cases show now"]
    : ["what to do, and what usually comes next and how soon", "what to do and what usually comes next"];
  const means = statusMeans(page);
  const choices = [page.title, SHORT_TITLE[page.title] ?? page.title].flatMap((title) => [
    ...more.map((m) => `“${title}”: ${means} See ${m}.`),
    `“${title}”: ${means}`,
    ...more.map((m) => `What “${title}” means on a USCIS case, ${m}.`),
  ]);
  return choices.find((d) => d.length <= DESCRIPTION_ROOM) ?? means;
}
