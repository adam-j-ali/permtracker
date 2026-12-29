/**
 * PERM trackers, side by side: the facts behind /compare.
 *
 * The one page on the site that names other trackers (owner's call, Oct 27
 * 2026; every other surface says "a third party"). Every mark on a rival is
 * something read on that site's own pages or answers on the day in its own
 * `checkedOn`, with the address and a short quote, so a reader can check it
 * and so can the site it's about. A feature we looked for and couldn't find
 * is "no" with what we checked; one we couldn't check (behind a sign-up, an
 * app we can't open) is "unknown", never a guess.
 *
 * Our own column links our own pages. Estimates aren't a row: they're the
 * owner's tool, never listed as something the site offers.
 */

import { CLIENT_LINK_OPEN } from "@convex/lib/clientCaseLinks";
import { HEARING_DATES_OPEN } from "@convex/lib/courtHearings";
import { longDate, MONTH_NAMES } from "@convex/lib/months";
import { WORK_VISA_CASES_OPEN } from "@convex/lib/perm/workVisa";
import { phoneKind, type PhoneKind } from "./phones";
import { TELEGRAM_ON } from "@/lib/alertChannels";
import { SABRINA } from "@/lib/constants/about";
import { ACCOUNT_CODE_INFO } from "@/lib/uscis/accountCodes";
import { FORM_FACTS } from "@/lib/uscisFormFacts";
import { USCIS_READING_ENABLED } from "../../../extension/src/uscis/flags";
import { lowerFirst } from "@convex/lib/format";

export type Mark = "yes" | "partial" | "no" | "unknown";

export interface Evidence {
  /** The page or answer the mark was read from. */
  url: string;
  /** A few of its own words, under 25. Required on a rival's mark; our own column links the page itself. */
  quote?: string;
}

export interface Cell {
  mark: Mark;
  /** One plain line under the mark: what exactly, or what we checked. */
  note?: string;
  evidence?: Evidence;
  /**
   * "YYYY-MM-DD", the Eastern day this one mark was read, when that's later than its site's `checkedOn`: a question
   * added to the grid after the site was read is answered from the site's pages on the day it was added, and says so.
   */
  checkedOn?: string;
}

/** The questions, in the order someone waiting on a case asks them. */
export const ROWS = [
  { key: "lookup", label: "Look up a case by its number" },
  { key: "pending", label: "Cases still waiting as well as decided ones" },
  { key: "source", label: "Status read from DOL itself" },
  { key: "uscis", label: "USCIS case status by receipt number" },
  { key: "blocks", label: "How your USCIS receipt block is moving" },
  { key: "accountCodes", label: "What the codes in your USCIS account mean" },
  { key: "roads", label: "Family, citizenship, TPS and DACA cases, step by step" },
  { key: "nvc", label: "The NVC and DS-260 steps of a consular case" },
  { key: "court", label: "Immigration court figures or hearings" },
  { key: "wage", label: "Prevailing wage requests" },
  { key: "lca", label: "H-1B labor condition applications" },
  { key: "seasonal", label: "H-2A and H-2B" },
  { key: "alerts", label: "An email when a case changes" },
  { key: "push", label: "A phone or browser notification" },
  { key: "bulletinAlerts", label: "An alert when a new visa bulletin is out" },
  { key: "employers", label: "A page for every employer" },
  { key: "bulletin", label: "Visa bulletin" },
  { key: "forms", label: "Each USCIS form's fee, edition and wait" },
  { key: "community", label: "Timelines or reports from applicants" },
  { key: "attorney", label: "Deadline app for attorneys" },
  { key: "firmLink", label: "Your attorney or firm linked to your case" },
  { key: "app", label: "A phone app, or one you can install" },
  { key: "languages", label: "More than one language" },
  { key: "noAccount", label: "No account to look a case up" },
  { key: "free", label: "Free" },
  { key: "noAds", label: "No ads" },
  { key: "openData", label: "Data you can download or call" },
] as const;

export type RowKey = (typeof ROWS)[number]["key"];

/** What /compare/uscis-apps needs beyond the marks, read from the same pages. */
export interface AppFacts {
  /** Whether it reads your own USCIS account or only a receipt number; "notSaid" where its pages don't say. */
  reads: "account" | "receipt" | "notSaid";
  /** Its pages or store listing name Spanish for the tracker itself. */
  spanish: boolean;
}

export interface Tracker {
  slug: string;
  name: string;
  url: string;
  /** Who runs it, as the site itself says, or null when it doesn't say. */
  operator: string | null;
  /** What it costs, in its own terms. */
  price: string;
  /** Which list it sits in: the trackers built around PERM, or the wider green card sites people weigh beside them. */
  group: GroupKey;
  /** Present when it's in the app comparison: it follows a USCIS receipt (the category, held by a test). */
  apps?: AppFacts;
  /** "YYYY-MM-DD", the Eastern day every mark below was read. */
  checkedOn: string;
  /**
   * The newest data the site showed that day, by its own stamp, as an
   * Eastern day; null when it shows none we could read.
   */
  newestData: { day: string | null; evidence?: Evidence; note?: string };
  cells: Record<RowKey, Cell>;
  /** Our own pages that answer what people go to it for, where no row of the grid does: linked from its page. */
  here?: readonly { href: string; label: string }[];
  /** What it does well, honestly; a reader picking a tracker should know. */
  strengths: string[];
  /** Who it suits best, in one line, from its strengths and marks. Never an overall winner. */
  bestFor: string;
  /** Where its data comes from, in a few words, from its `source` mark. */
  dataFrom: string;
  /** What it does that PERM Tracker doesn't, each from its strengths. Empty when we found nothing. */
  beatsUs: string[];
}

/** The two lists, in the order the page shows them. */
export const GROUPS = [
  { key: "perm", label: "PERM trackers" },
  { key: "greenCard", label: "Green card sites" },
] as const;

export type GroupKey = (typeof GROUPS)[number]["key"];

/**
 * The days the sites were read, in words: "October 27 and 28, 2026" when they
 * share a month, else each day in full. Past four days across months it's how many
 * and from when to when: a line of nine dates isn't read, and each site's entry
 * prints its own day.
 */
export function checkedPhrase(days: readonly string[]): string {
  const sorted = [...new Set(days)].sort();
  if (sorted.length === 0) return "";
  const join = (xs: string[]) => (xs.length === 1 ? xs[0]! : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
  const month = sorted[0]!.slice(0, 7);
  if (sorted.every((d) => d.startsWith(month))) {
    const name = MONTH_NAMES[Number(month.slice(5, 7)) - 1];
    return `${name} ${join(sorted.map((d) => String(Number(d.slice(8, 10)))))}, ${month.slice(0, 4)}`;
  }
  const full = sorted.map((d) => longDate(d) ?? d);
  return full.length > 4 ? `${full.length} days from ${full[0]} to ${full[full.length - 1]}` : join(full);
}

/** Every day a mark on these sites rests on: each site's own day, and the day of any mark read later. */
export function readingDays(trackers: readonly Tracker[]): string[] {
  return trackers.flatMap((t) => [t.checkedOn, ...ROWS.flatMap((r) => t.cells[r.key].checkedOn ?? [])]);
}

const OURS = "https://permtracker.app";
const formsWithFacts = Object.values(FORM_FACTS).filter((f) => f.fee && f.edition).length;

export const PERM_TRACKER: Tracker = {
  slug: "permtracker",
  name: "PERM Tracker",
  url: OURS,
  operator: `${SABRINA.name}, an immigration attorney admitted in D.C.; the company is in Florida`,
  price: "Free",
  group: "perm",
  checkedOn: "2026-12-29",
  newestData: { day: null, note: "Pending and decided cases from DOL's case status. A watched case's change shows usually within minutes on weekdays" },
  cells: {
    lookup: { mark: "yes", note: "Any PERM, wage request, LCA, H-2A, H-2B or CW-1 number", evidence: { url: `${OURS}/perm-case-status` } },
    pending: { mark: "yes", note: "Every pending case DOL's case-status service returns", evidence: { url: `${OURS}/perm-queue` } },
    source: { mark: "yes", note: "DOL's case-status service and its quarterly disclosure files", evidence: { url: `${OURS}/methodology` } },
    uscis: {
      mark: "yes",
      note: `Free, no account: an email when USCIS changes a receipt's status (read within hours, not instantly), and the last status our sample saw for the number, with the decisions our sample saw each day, and under a waiting receipt how many filed the same month were decided${
        USCIS_READING_ENABLED ? ". Our Chrome extension, not on the Chrome Web Store yet, reads your own USCIS account, updates USCIS makes without a notice included" : ""
      }`,
      evidence: { url: `${OURS}/uscis-case-status` },
    },
    blocks: {
      mark: "yes",
      note: "Each block our daily receipt sample reaches: the share approved with its margin and the newest moves, with an email when the block moves. No receipt yet? Follow your form's filing month by email",
      evidence: { url: `${OURS}/uscis-receipt-blocks` },
    },
    accountCodes: {
      mark: "yes",
      note: `${ACCOUNT_CODE_INFO.length.toLocaleString("en-US")} codes, each meaning with where it comes from: USCIS's own code lists, people's own updates, or that USCIS doesn't say. What you paste stays in your browser`,
      evidence: { url: `${OURS}/uscis-account-reader` },
    },
    roads: {
      mark: "yes",
      note: "In the free app, each its own road of steps and dates: a family I-130, naturalization (N-400), TPS, DACA and asylum, and your own O-1 or OPT, beside the employment green card",
      evidence: { url: `${OURS}/changelog/every-program-at-a-glance-and-the-money-checks` },
    },
    nvc: { mark: "yes", note: "Your consular case's NVC, DS-260 and interview dates in the free app, the day NVC has reached each week and when it should reach yours, and each consulate's interview month. Our Chrome extension, not on the Chrome Web Store yet, keeps the status State's page shows when you check it yourself", evidence: { url: `${OURS}/nvc-processing-times` } },
    court: {
      mark: "yes",
      note: `Every immigration court's backlog, decisions a year, median wait and outcomes, and each judge's decisions, from the Justice Department's own case file. ${
        HEARING_DATES_OPEN ? "Your own hearing dates in the free app, with reminders, and a calculator for the asylum work permit clock. It doesn't read a case by A-number" : "No hearing tracking, and no case read by A-number"
      }`,
      evidence: { url: `${OURS}/immigration-courts` },
    },
    wage: { mark: "yes", evidence: { url: `${OURS}/pwd-cases` } },
    lca: { mark: "yes", note: "Every LCA in DOL's files since October 2015", evidence: { url: `${OURS}/lca-cases` } },
    seasonal: { mark: "yes", evidence: { url: `${OURS}/seasonal-cases` } },
    alerts: { mark: "yes", note: "Free. A DOL status change is emailed at once, a USCIS receipt's within hours, a receipt block's moves as they're checked, and a form's filing month once USCIS reaches it", evidence: { url: `${OURS}/perm-case-status` } },
    push: {
      mark: "yes",
      note: `A browser notification${TELEGRAM_ON ? " or a Telegram message" : ""} when a DOL case or a USCIS receipt changes, when a receipt block moves, or when a new bulletin is out for your line. No account needed`,
      evidence: { url: `${OURS}/perm-case-alerts` },
    },
    bulletinAlerts: { mark: "yes", note: `An email, a browser notification${TELEGRAM_ON ? " or a Telegram message" : ""} when your category's cutoff moves`, evidence: { url: `${OURS}/visa-bulletin/categories/eb2-india` } },
    employers: { mark: "yes", note: "Every employer in DOL's files, PERM or not", evidence: { url: `${OURS}/perm-employers` } },
    bulletin: { mark: "yes", note: "Every bulletin since October 2014, most back to June 2005", evidence: { url: `${OURS}/visa-bulletin` } },
    forms: {
      mark: "yes",
      note: `A page for each of ${formsWithFacts} USCIS forms with its fee from USCIS's fee schedule, its edition date and where to file, beside USCIS's own processing times quarter by quarter. For an N-400, each field office's page says when yours is likely decided at three speeds that office has worked at, how it ranks for someone filing now, whether its line grows, and what the same sum said before`,
      evidence: { url: `${OURS}/uscis-processing-times` },
    },
    community: { mark: "yes", note: "Applicants' green card timelines, their PERM dates checked against DOL, and consular interview reports with 221(g) requests. No forum", evidence: { url: `${OURS}/green-card-timelines` } },
    attorney: {
      mark: "yes",
      note: `Free, with every PERM deadline worked out per case${WORK_VISA_CASES_OPEN ? ", and H-1B, H-2A, H-2B and CW-1 cases' dates and reminders beside them" : ""}. Up to 50 PERM or wage request numbers pasted at once become cases, each filled from DOL's record`,
      evidence: { url: `${OURS}/for-attorneys` },
    },
    firmLink: CLIENT_LINK_OPEN
      ? {
          mark: "yes",
          note: "Free: a firm shares a case it keeps with its client's own account, read-only, and the client can turn on the case's DOL email. A person can share their own case read-only with their attorney, and end it any time. A firm can put our case lookup on its own site too",
          evidence: { url: `${OURS}/for-attorneys` },
        }
      : { mark: "no", note: "A person can't link their case to their attorney or firm. A firm can put our case lookup on its own site for its clients", evidence: { url: `${OURS}/for-attorneys` } },
    app: {
      mark: "partial",
      note: "Installs from the browser on a phone or computer. No app-store app. Signed in, your green card's page says what moved since you last looked, and a family's cases read together",
      evidence: { url: `${OURS}/app` },
    },
    languages: { mark: "no", note: "English only" },
    noAccount: { mark: "yes", evidence: { url: `${OURS}/perm-case-status` } },
    free: { mark: "yes", evidence: { url: `${OURS}/about` } },
    noAds: { mark: "yes" },
    openData: { mark: "yes", note: "A free API, an MCP server for AI assistants, and CC BY-NC 4.0 files", evidence: { url: `${OURS}/developers` } },
  },
  strengths: [],
  bestFor: "Following a case from PERM to the green card, with a free email at each DOL or USCIS change",
  dataFrom: "DOL, USCIS, State and CBP figures, and our own sample of USCIS receipts",
  beatsUs: [],
};

/** Names in a sentence: "A", "A and B", "A, B and C". */
export function nameList(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** The sites whose mark on a row is one of `marks`, alphabetically, so no site leads by our choice. */
export function namesWhere(trackers: readonly Tracker[], row: RowKey, marks: readonly Mark[]): string[] {
  return trackers
    .filter((t) => marks.includes(t.cells[row].mark))
    .map((t) => t.name)
    .sort((a, b) => a.localeCompare(b));
}

/**
 * The questions people ask when choosing a tracker, each answered from the
 * marks themselves, so an answer can't drift from the grid above it. A list
 * that comes out empty says so plainly rather than leaving a blank.
 */
export function compareFaq(trackers: readonly Tracker[]): { q: string; a: string }[] {
  const list = (row: RowKey, marks: readonly Mark[]) => nameList(namesWhere(trackers, row, marks)) || "none of them";
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  const phones = (kind: PhoneKind) => trackers.filter((t) => phoneKind(t.slug) === kind).map((t) => t.name).sort((a, b) => a.localeCompare(b));
  const freeNoAds = trackers.filter((t) => t.cells.free.mark === "yes" && t.cells.noAds.mark === "yes").map((t) => t.name).sort((a, b) => a.localeCompare(b));
  const freeAds = trackers.filter((t) => t.cells.free.mark === "yes" && t.cells.noAds.mark === "no").map((t) => t.name).sort((a, b) => a.localeCompare(b));
  // "partial": no ad code in its pages when read, but ads named in its policy or planned.
  const freeAdsLater = trackers.filter((t) => t.cells.free.mark === "yes" && t.cells.noAds.mark === "partial").map((t) => t.name).sort((a, b) => a.localeCompare(b));
  const paid = trackers.filter((t) => t.cells.free.mark !== "yes").map((t) => `${t.name} (${lowerFirst(t.price)})`);
  return [
    {
      q: "Which trackers read each case's status from DOL itself?",
      a: `${cap(list("source", ["yes"]))} read DOL's own records for each case. ${cap(list("source", ["partial"]))} build on DOL's published figures or files, or on other sources, and the grid says which. A tracker that doesn't read DOL's case-status service can't show a case DOL hasn't published yet.`,
    },
    {
      q: "Which are free, with no ads?",
      a: [
        freeNoAds.length ? `Free with no ads: ${nameList(freeNoAds)}.` : "",
        freeAds.length ? `Free with ads: ${nameList(freeAds)}.` : "",
        freeAdsLater.length ? `Free, with no ads in their pages yet but ads named in their policy or planned: ${nameList(freeAdsLater)}.` : "",
        paid.length ? `With paid parts: ${nameList(paid)}.` : "",
      ].filter(Boolean).join(" "),
    },
    {
      q: "Which have an Android app, and which are iPhone only?",
      a: `Apps for both: ${nameList(phones("both"))}. iPhone only: ${nameList(phones("iphoneOnly"))}.${phones("androidNamed").length ? ` An iPhone app, with an Android app its own policy names that we didn't find on Google Play: ${nameList(phones("androidNamed"))}.` : ""} The rest work in a browser, on any phone, and so does PERM Tracker.`,
    },
    {
      q: "Which let me look up a case without an account?",
      a: `${cap(list("noAccount", ["yes"]))}. Some of the others show figures without an account but need one, or an app, to follow a case.`,
    },
    {
      q: "Which cover prevailing wage requests, H-1B LCAs, and H-2A and H-2B?",
      a: `Prevailing wage requests: ${list("wage", ["yes", "partial"])}. H-1B labor condition applications: ${list("lca", ["yes", "partial"])}. H-2A and H-2B: ${list("seasonal", ["yes", "partial"])}.`,
    },
    {
      q: "Which email me when my case changes?",
      a: `${cap(list("alerts", ["yes"]))}${namesWhere(trackers, "alerts", ["partial"]).length ? `, and in part ${list("alerts", ["partial"])}` : ""}. Each one's note in the grid says what it sends and what it costs.`,
    },
    ...similarNames(trackers),
  ];
}

const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/.*$/, "");

/**
 * The day each of two similar names was registered, from the .app registry's own record (RDAP at
 * pubapi.registry.google, read Nov 10 2026). A date a reader can look up says which site came first, and the page
 * says nothing more about it.
 */
const REGISTERED: Record<string, string> = { permtracker: "2025-11-25", permtrack: "2026-03-22" };
const longDay = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/**
 * A site on this page whose name is ours with a letter or two changed: said to be another site, in a question of its
 * own, because the two get taken for one (a search engine's AI answered that they were the same, Nov 10 2026). Asked
 * only while that site is listed here, where a reader sees both names side by side.
 */
function similarNames(trackers: readonly Tracker[]): { q: string; a: string }[] {
  const ours = trackers.find((t) => t.slug === PERM_TRACKER.slug);
  if (!ours) return [];
  const squeeze = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
  return trackers
    .filter((t) => t.slug !== ours.slug && (squeeze(ours.name).startsWith(squeeze(t.name)) || squeeze(t.name).startsWith(squeeze(ours.name))))
    .map((t) => {
      const ourDay = REGISTERED[ours.slug];
      const theirDay = REGISTERED[t.slug];
      const dates = ourDay && theirDay
        ? ` The .app registry's record shows ${host(ours.url)} registered on ${longDay(ourDay)}, and ${host(t.url)} on ${longDay(theirDay)}.`
        : "";
      return {
        q: `Is ${ours.name} the same site as ${t.name}?`,
        a: `No. They're two different sites with similar names, run by different companies. ${ours.name} is this site, at ${host(ours.url)}. ${t.name} is at ${host(t.url)}.${dates} Neither is affiliated with the other.`,
      };
    });
}
