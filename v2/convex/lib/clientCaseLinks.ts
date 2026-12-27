/**
 * The rules for sharing a case with a client that need no database (convex/clientCaseLinks.ts holds the table's
 * functions): the switch the Privacy Policy holds, the limits, the invitation's key and its hash, the link in the
 * email, who the email says asked, and which of a case's fields the client's account may read.
 *
 * @module
 */
import type { Doc } from "../_generated/dataModel";
import { SITE_URL } from "./links";
import { TEXT_LEGAL_LINE } from "./textFooter";
import { A_PERM_CASE, safeCaseLine, sentenceStart, SOMEONE } from "./reminderRecipients";
import { clientSuggestsOpen } from "./suggestedDates";
import { MS_PER_DAY } from "./time";
import { namedRfeForm, requestNoticeOf, type RequestNotice, type RfeEntryForm } from "./perm/rfeForms";
import { hasNoGreenCard, isAsylum, isCaseBasis, isFamilyBased, PERSONAL_ONLY_BASES, withoutPersonalOnlyDetails, type GreenCardFields } from "./perm/greenCard";

/**
 * On while the Privacy Policy's section 2 describes a case a law firm shares with you (since Dec 7 2026).
 * src/lib/__tests__/policy-covers-switches.test.ts holds it to that text.
 */
export const CLIENT_LINK_OPEN = true;

// ============================================================================
// A PERSON SHARING THEIR OWN CASE
// ============================================================================

/**
 * A person waiting on their own case shares it, read-only, with someone they choose (their attorney, a family member),
 * through the same invitation a case manager sends a client. Closed until the Privacy Policy describes it: the switch is
 * the Convex env var OWN_CASE_SHARING_OPEN, set with `npx convex env set OWN_CASE_SHARING_OPEN on`; anything but "on"
 * is off. While off, the card on the person's own case page hides (clientCaseLinks.ownSharingOpen), an invitation or a
 * second send of one is refused in a plain sentence, and a link made while it was on stops opening.
 */
export function ownCaseSharingOpen(): boolean {
  return process.env.OWN_CASE_SHARING_OPEN === "on";
}

/**
 * Whether a client may show the firm what their own USCIS account says about the case the firm shares with them
 * (./accountBesideFirm.ts). Closed until the Privacy Policy describes it; anything but "on" is off.
 */
export function firmSeesAccountOpen(): boolean {
  return process.env.FIRM_SEES_ACCOUNT_OPEN === "on";
}

/**
 * Whether the client's page of a shared case names the law firm of the account that shares it, from that account's
 * verified claim on the firm's page (firmClaims). Closed until the Privacy Policy describes it; anything but "on" is off.
 */
export function clientFirmNameOpen(): boolean {
  return process.env.CLIENT_FIRM_NAME_OPEN === "on";
}

/**
 * Whether the page of a shared case says a visa number is available this month, worked out on the server from facts the
 * page never shows (the country of birth). Closed until the Privacy Policy describes it; anything but "on" is off.
 */
export function sharedVisaStepOpen(): boolean {
  return process.env.SHARED_VISA_STEP_OPEN === "on";
}

/**
 * Whether a case a firm shares also shows its dates in the client's own calendar, Monday email and search. Closed until
 * the Privacy Policy says so ("A Case a Law Firm Shares With You"): the Convex env var SHARED_DATES_OPEN, "on" only.
 */
export function sharedDatesOpen(): boolean {
  return process.env.SHARED_DATES_OPEN === "on";
}

/** What an invitation says of that, while it's open: the Privacy Policy's sentence, after a line that names the case. */
export const SHARED_DATES_SAID =
  "Its dates also show in your own calendar, your Monday email and your account's search. Only you see them there, and you can turn the Monday email off in Settings.";

/**
 * What an invitation says the account that sent it sees of the reader's. `mayShow` while the reader can choose to show
 * more, `maySuggest` while they can suggest a missing date (./suggestedDates.ts).
 */
export function whatInviterSees(who: string, mayShow: boolean, maySuggest = false): string {
  const only = `${who} sees only that you accepted${maySuggest ? " and any date you suggest for this case" : ""}`;
  return mayShow
    ? `${only}. You can choose to show them what your USCIS account says about this case, and nothing else in your account is ever shown.`
    : `${only}, never anything else in your account.`;
}

/** What an invitation to share one's own case is told while the switch is off. */
export const OWN_SHARING_CLOSED = "Sharing your own case isn't available yet.";

/** The marks that say a case is the account holder's own or their household's, never one kept for a client. */
export function isOwnCaseMarked(c: { ownRoad?: unknown; ownCase?: unknown; ownVisa?: unknown; householdRole?: unknown }): boolean {
  return c.ownRoad === true || c.ownCase === true || c.ownVisa === true || !!c.householdRole;
}

/**
 * Why a person's own case can't be shared, or null. Only their own green card case is: a spouse's or child's road holds
 * that family member's numbers and dates, and they haven't agreed to show them to anyone; a kind whose Privacy Policy
 * line keeps it for the person's own use (PERSONAL_ONLY_BASES) and an H-1B or H-2 case reach no one else, so the
 * person they invited would see an empty case.
 */
export function ownShareRefusal(c: { householdRole?: unknown; caseBasis?: unknown; caseType?: unknown }): string | null {
  if (c.householdRole) return "A family member's case can't be shared, because it holds their details. Only your own case can be.";
  if (c.caseType !== undefined && c.caseType !== null && c.caseType !== "green-card") return "Only a green card case can be shared.";
  if (isCaseBasis(c.caseBasis) && PERSONAL_ONLY_BASES.has(c.caseBasis)) {
    return "This kind of case stays in your account alone, so it can't be shared.";
  }
  return null;
}

/** What an invitation calls a person's own case when it can't name it by its job and employer. */
export const A_GREEN_CARD_CASE = "a green card case";

/** The case as an invitation names it: the job title at the employer (safeCaseLine), else what kind of case it is. */
export function sharedCaseLine(c: Pick<Doc<"cases">, "positionTitle" | "employerName">, own: boolean): string {
  const line = safeCaseLine(c.positionTitle, c.employerName);
  return own && line === A_PERM_CASE ? A_GREEN_CARD_CASE : line;
}

/** Days an invitation's link works. Past them it ends, its address and key are erased, and the row goes 30 days on. */
export const INVITE_DAYS = 14;
export const INVITE_MS = INVITE_DAYS * MS_PER_DAY;

/** Days an ended link stays on the owner's card before it's deleted. */
export const ENDED_KEEP_DAYS = 30;
export const ENDED_KEEP_MS = ENDED_KEEP_DAYS * MS_PER_DAY;

/** Links one case may hold at once, invited or accepted: a client and a spouse, say, never an office's list. */
export const LIVE_LINKS_PER_CASE = 3;

/** Emails one invitation may send: the first, and one more if the owner sends it again. */
export const SENDS_PER_INVITATION = 2;

/** Cases shared with one account at once; the list it reads is bounded by this. */
export const SHARED_CASES_MAX = 50;

/** The kind the invitation is sent as (convex/lib/email.ts, sendOrQueue). */
export const CLIENT_INVITE_KIND = "client-link-invite";

// ============================================================================
// THE INVITATION'S KEY
// ============================================================================

/**
 * What every key starts with. The prefix makes a key recognisable wherever it might leak into a page address:
 * src/lib/analyticsRedact.ts blanks it for PostHog, Sentry and the browser's error reports, and PostHog never starts
 * on a page load whose address carries one.
 */
export const CLIENT_LINK_KEY_PREFIX = "pcl_";
/** Random base62 characters after the prefix: about 238 bits. */
export const CLIENT_LINK_KEY_BODY = 40;
export const CLIENT_LINK_KEY_LENGTH = CLIENT_LINK_KEY_PREFIX.length + CLIENT_LINK_KEY_BODY;
const KEY_RE = /^pcl_[A-Za-z0-9]{40}$/;

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/**
 * A new key. `randomBytes` is crypto.getRandomValues in production, called in an action: queries and mutations have
 * no true randomness. A byte of 248 or more is skipped, so every character is equally likely.
 */
export function newClientLinkKey(randomBytes: (n: number) => Uint8Array): string {
  let body = "";
  while (body.length < CLIENT_LINK_KEY_BODY) {
    for (const b of randomBytes(CLIENT_LINK_KEY_BODY * 2)) {
      if (b < 248) body += ALPHABET[b % 62];
      if (body.length === CLIENT_LINK_KEY_BODY) break;
    }
  }
  return `${CLIENT_LINK_KEY_PREFIX}${body}`;
}

/** Whether text has the shape of a key. The length is checked first, so a long string costs nothing. */
export function isClientLinkKey(text: string): boolean {
  return text.length === CLIENT_LINK_KEY_LENGTH && KEY_RE.test(text);
}

/**
 * What's stored for a key: the SHA-256 of `client-link-accept:<key>`, lowercase hex. The purpose is part of the
 * hashed text, so a key or hash from any other table (an API key, a share link, a calendar address) never matches.
 */
export async function hashClientLinkKey(key: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`client-link-accept:${key}`));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The signed-in page an invitation opens. */
export const CLIENT_ACCEPT_PATH = "/cases/shared/accept";

/**
 * The invitation's link. The key rides after the `#`, so a browser never sends it to a server: not in the request,
 * not in a Referer, not in a log. Sign-in keeps it across its redirect (src/lib/auth/returnTo.ts, a section of up to
 * 64 letters, digits, hyphens and underscores).
 */
export function clientAcceptUrl(key: string): string {
  return `${SITE_URL}${CLIENT_ACCEPT_PATH}#${key}`;
}

/** The page a shared case opens on, in the client's account. */
export function sharedCasePath(linkId: string): string {
  return `/cases/shared/${linkId}`;
}

// ============================================================================
// WHAT THE EMAIL SAYS
// ============================================================================

/**
 * Who the invitation says asked: the account's display name when it passes the plain-text rule (`named`, from
 * inviterName in convex/lib/reminderRecipients.ts, the rule a second reminder recipient's invitation uses), else the
 * account's own address, which it confirmed before it could invite anyone, else "a PERM Tracker user".
 */
export function clientInviterLabel(named: string, email: string | undefined): string {
  if (named !== SOMEONE) return named;
  const address = email?.trim().toLowerCase();
  return address ? address : SOMEONE;
}

/** Who asked, opening a sentence: a name capitalised ("A PERM Tracker user"), an address as it is. */
export function inviterAtStart(inviter: string): string {
  return inviter.includes("@") ? inviter : sentenceStart(inviter);
}

/**
 * The invitation's subject: who asked, and nothing of the case a stranger's inbox would show. `own` is a person sharing
 * their own case, rather than an account sharing a case it keeps for a client.
 */
export function clientInviteSubject(inviter: string, own = false): string {
  return `${inviterAtStart(inviter)} invited you to see ${own ? "their" : "a"} case on PERM Tracker`;
}

/** Who keeps the case, in the invitation's first sentence: the client's case keeper, or the person whose case it is. */
export function inviteOpening(who: string, own: boolean): string {
  return own
    ? `${who} shared their own case on PERM Tracker with you, to see in your own account.`
    : `${who} keeps this case for you on PERM Tracker and invited you to see it in your own account.`;
}

/** The invitation as plain text, for mail apps that show no HTML. */
export function inviteText(inviter: string, caseLine: string, link: string, worksUntil: string, own = false): string {
  const who = inviterAtStart(inviter);
  return [
    `A case shared with you: ${caseLine}`,
    "",
    inviteOpening(who, own),
    "",
    `Once you accept, the case shows in your account, read-only: its steps, its dates and where it stands. You can turn on email alerts for it.${!own && sharedDatesOpen() ? ` ${SHARED_DATES_SAID}` : ""}`,
    "",
    `${whatInviterSees(who, !own && firmSeesAccountOpen(), !own && clientSuggestsOpen())} Either of you can end the link at any time.`,
    "",
    "See the invitation (the page has an Accept and a Decline button):",
    link,
    "",
    `To accept, sign in to PERM Tracker, or make an account first. The link works until ${worksUntil}.`,
    "",
    "If you don't want to see this case, ignore this email. Nothing more will be sent, and we'll delete your address when the invitation ends. You can also decline it with one click on the invitation's page.",
    "",
    "PERM Tracker",
    SITE_URL,
    TEXT_LEGAL_LINE,
  ].join("\n");
}

// ============================================================================
// WHAT THE CLIENT'S ACCOUNT READS
// ============================================================================

/**
 * The case's fields a client's account may read: what names the case, where it stands, and the dates, case numbers
 * and receipt numbers of its steps. Everything else stays with the account that keeps the case: the beneficiary
 * identifier, the firm's own reference, the FEIN, the wage, notes, documents, tags, the recruitment record and its
 * results, the job description, the household, the countries, the consulate, the court and its hearings, the calendar
 * links and the owner's own switches. A field added to the cases table later reaches the client only by being named
 * here.
 */
export const CLIENT_CASE_FIELDS = [
  "caseNumber",
  "employerName",
  "positionTitle",
  "caseStatus",
  "progressStatus",
  "progressStatusOverride",
  "liveStatus",
  "liveStatusSeenAt",
  "liveStatusChangedAt",
  "liveStatusIsFinal",
  "dolFiledOn",
  "pwdFilingDate",
  "pwdDeterminationDate",
  "pwdExpirationDate",
  "pwdCaseNumber",
  "jobOrderStartDate",
  "jobOrderEndDate",
  "sundayAdFirstDate",
  "sundayAdSecondDate",
  "sundayAdSecondInJournal",
  "additionalRecruitmentStartDate",
  "additionalRecruitmentEndDate",
  "recruitmentStartDate",
  "recruitmentEndDate",
  "filingWindowOpens",
  "filingWindowCloses",
  "recruitmentWindowCloses",
  "isProfessionalOccupation",
  "noticeOfFilingStartDate",
  "noticeOfFilingEndDate",
  "eta9089FilingDate",
  "eta9089AuditDate",
  "eta9089CertificationDate",
  "eta9089CertificationFrom",
  "eta9089DenialDate",
  "eta9089ReconsiderationDate",
  "eta9089ReconsiderationDeniedDate",
  "eta9089BalcaRequestDate",
  // Four of the days decided later (lib/laterDecisions.ts): never on a case whose kind is the person's own (clientCaseView).
  "eta9089BalcaDecisionDate",
  "petitionRevokedDate",
  "eadDenialDate",
  "apDenialDate",
  "eta9089ExpirationDate",
  "eta9089CaseNumber",
  "i140FilingDate",
  "i140ReceiptDate",
  "i140ReceiptNumber",
  "i140ApprovalDate",
  "i140DenialDate",
  "i140Category",
  "i140PremiumProcessing",
  "i140I907ReceivedDate",
  "retainedPriorityDate",
  "caseBasis",
  "familyCategory",
  "i130FilingDate",
  "i130ReceiptDate",
  "i130ReceiptNumber",
  "i130ApprovalDate",
  "i130DenialDate",
  "greenCardPath",
  "ebCategory",
  "i485FilingDate",
  "i485ReceiptDate",
  "i485ReceiptNumber",
  // The I-485's Supplement J: a case holds one only while I485J_RECEIPTS_OPEN is on (lib/i485jReceipts.ts).
  "i485jReceiptNumber",
  "i485BiometricsDate",
  "i485TransferDate",
  "i485InterviewDate",
  "i485ApprovalDate",
  "i485DenialDate",
  "eadFilingDate",
  "eadReceiptNumber",
  "eadApprovalDate",
  "eadExpirationDate",
  "apFilingDate",
  "apReceiptNumber",
  "apApprovalDate",
  "apExpirationDate",
  "nvcSentDate",
  "nvcReceivedDate",
  "nvcWelcomeLetterDate",
  "nvcFeesPaidDate",
  "ds260SubmittedDate",
  "nvcDocumentarilyCompleteDate",
  "consularInterviewLetterDate",
  "consularInterviewDate",
  "consularAdminProcessingDate",
  "visaIssuedDate",
  "usEntryDate",
  "cardProducedDate",
  "cardReceivedDate",
  "closureReason",
  "closedAt",
  "updatedAt",
] as const satisfies readonly (keyof Doc<"cases">)[];

export type ClientCaseField = (typeof CLIENT_CASE_FIELDS)[number];

/**
 * A request DOL or USCIS sent, as the client reads it: its dates and, for an RFE, the form it's on, never the firm's
 * title, description or notes.
 */
export interface ClientRequestEntry {
  id: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  createdAt: number;
  form?: RfeEntryForm;
  /** A notice of intent to deny or revoke instead of a request (perm/rfeForms.ts). */
  notice?: RequestNotice;
}

/** A recruitment step's dates, as the client reads them: never the firm's description of it. */
export interface ClientRecruitmentMethod {
  method: string;
  date: string;
  startDate?: string;
  endDate?: string;
  subEntries?: { date: string }[];
}

export type ClientCaseView = Partial<Pick<Doc<"cases">, ClientCaseField>> &
  Pick<Doc<"cases">, "employerName" | "positionTitle" | "caseStatus" | "progressStatus" | "isProfessionalOccupation" | "updatedAt"> & {
    rfiEntries: ClientRequestEntry[];
    rfeEntries: ClientRequestEntry[];
    additionalRecruitmentMethods: ClientRecruitmentMethod[];
  };

function requestEntries(entries: Doc<"cases">["rfiEntries"] | Doc<"cases">["rfeEntries"]): ClientRequestEntry[] {
  return (entries ?? []).map((e) => {
    const form = namedRfeForm(e as { form?: string });
    const notice = requestNoticeOf(e as { notice?: string });
    return {
      id: e.id,
      receivedDate: e.receivedDate,
      responseDueDate: e.responseDueDate,
      ...(e.responseSubmittedDate !== undefined ? { responseSubmittedDate: e.responseSubmittedDate } : {}),
      createdAt: e.createdAt,
      ...(form ? { form } : {}),
      ...(notice ? { notice } : {}),
    };
  });
}

function recruitmentMethods(methods: Doc<"cases">["additionalRecruitmentMethods"]): ClientRecruitmentMethod[] {
  return methods.map((m) => ({
    method: m.method,
    date: m.date,
    ...(m.startDate !== undefined ? { startDate: m.startDate } : {}),
    ...(m.endDate !== undefined ? { endDate: m.endDate } : {}),
    ...(m.subEntries !== undefined ? { subEntries: m.subEntries.map((s) => ({ date: s.date })) } : {}),
  }));
}

/**
 * The case as a client's account reads it: CLIENT_CASE_FIELDS and the dates of its requests and recruitment steps,
 * without what its Privacy Policy lines keep for the person's own use (withoutPersonalOnlyDetails: a kind such as
 * asylum is never named to anyone else).
 */
export function clientCaseView(c: Doc<"cases">): ClientCaseView {
  const out: Record<string, unknown> = {};
  for (const field of CLIENT_CASE_FIELDS) {
    const value = c[field];
    // An absent field stays absent: undefined isn't a value Convex sends.
    if (value !== undefined) out[field] = value;
  }
  out.rfiEntries = requestEntries(c.rfiEntries);
  out.rfeEntries = requestEntries(c.rfeEntries);
  out.additionalRecruitmentMethods = recruitmentMethods(c.additionalRecruitmentMethods);
  return withoutPersonalOnlyDetails(out) as ClientCaseView;
}

/** Whether that view holds the whole case: a work visa's own fields and an asylum, TPS or DACA case's never leave it. */
export function clientReadsWhole(c: Pick<Doc<"cases">, "caseType" | "caseBasis">): boolean {
  const greenCard = c.caseType === undefined || c.caseType === null || c.caseType === "green-card";
  return greenCard && !(isCaseBasis(c.caseBasis) && PERSONAL_ONLY_BASES.has(c.caseBasis));
}

/** What the client's account reads besides CLIENT_CASE_FIELDS: requests and recruitment steps, by their dates. */
export const CLIENT_READ_WITHOUT_WORDS = ["rfiEntries", "rfeEntries", "additionalRecruitmentMethods"] as const;

type SharedPart = ClientCaseField | (typeof CLIENT_READ_WITHOUT_WORDS)[number];

/** One line of what the person invited sees, and the fields it stands for. */
export interface SharedViewPart {
  says: string;
  fields: readonly SharedPart[];
  /**
   * The line for a case that never goes through DOL (a family, asylum or TPS case and the like), and what it leaves out:
   * it's used only while the case holds none of `without`, so a shorter line never under-says.
   */
  noDol?: { says: string; family?: string; without: readonly SharedPart[] };
}

/** The fields only a case with a PERM or an I-140 holds, among the dates the shared view carries. */
const EMPLOYMENT_DATES = [
  "dolFiledOn",
  "pwdFilingDate",
  "pwdDeterminationDate",
  "pwdExpirationDate",
  "jobOrderStartDate",
  "jobOrderEndDate",
  "sundayAdFirstDate",
  "sundayAdSecondDate",
  "sundayAdSecondInJournal",
  "additionalRecruitmentStartDate",
  "additionalRecruitmentEndDate",
  "recruitmentStartDate",
  "recruitmentEndDate",
  "filingWindowOpens",
  "filingWindowCloses",
  "recruitmentWindowCloses",
  "noticeOfFilingStartDate",
  "noticeOfFilingEndDate",
  "additionalRecruitmentMethods",
  "eta9089FilingDate",
  "eta9089AuditDate",
  "eta9089CertificationDate",
  "eta9089CertificationFrom",
  "eta9089DenialDate",
  "eta9089ReconsiderationDate",
  "eta9089ReconsiderationDeniedDate",
  "eta9089BalcaRequestDate",
  "eta9089BalcaDecisionDate",
  "eta9089ExpirationDate",
  "i140FilingDate",
  "i140ReceiptDate",
  "i140ApprovalDate",
  "i140DenialDate",
  "i140I907ReceivedDate",
  "retainedPriorityDate",
] as const satisfies readonly SharedPart[];

/**
 * What the person invited sees, in plain words, for the card that shares a person's own case: every field the client's
 * account reads is in exactly one part (clientCaseLinks.test.ts), so the card says all of it and nothing it doesn't.
 */
export const SHARED_VIEW_PARTS: readonly SharedViewPart[] = [
  { says: "The employer and the job title.", fields: ["employerName", "positionTitle"] },
  {
    says: "Where the case stands, DOL's own status for it, and whether it was closed.",
    fields: [
      "caseStatus",
      "progressStatus",
      "progressStatusOverride",
      "liveStatus",
      "liveStatusSeenAt",
      "liveStatusChangedAt",
      "liveStatusIsFinal",
      "closureReason",
      "closedAt",
      "updatedAt",
    ],
    noDol: {
      says: "Where the case stands, and whether it was closed.",
      without: ["liveStatus", "liveStatusSeenAt", "liveStatusChangedAt", "liveStatusIsFinal"],
    },
  },
  {
    says: "What kind of green card case it is: its category, whether the job counts as professional, premium processing, and whether you adjust status in the US or go through a consulate.",
    fields: ["caseBasis", "familyCategory", "ebCategory", "i140Category", "i140PremiumProcessing", "greenCardPath", "isProfessionalOccupation"],
    noDol: {
      // The view never names an asylum, TPS or like kind (clientCaseView), so the line doesn't say it does.
      says: "Whether you adjust status in the US or go through a consulate.",
      family: "That it's a family-based case, its category, and whether you adjust status in the US or go through a consulate.",
      without: ["ebCategory", "i140Category", "i140PremiumProcessing", "isProfessionalOccupation"],
    },
  },
  {
    says: "The DOL case numbers and the USCIS receipt numbers.",
    fields: [
      "caseNumber",
      "pwdCaseNumber",
      "eta9089CaseNumber",
      "i140ReceiptNumber",
      "i130ReceiptNumber",
      "i485ReceiptNumber",
      "i485jReceiptNumber",
      "eadReceiptNumber",
      "apReceiptNumber",
    ],
    noDol: { says: "The USCIS receipt numbers.", without: ["caseNumber", "pwdCaseNumber", "eta9089CaseNumber", "i140ReceiptNumber"] },
  },
  {
    says: "The date of each step, from the wage request and the recruitment to the card, with the kind of each recruitment step.",
    fields: [
      "dolFiledOn",
      "pwdFilingDate",
      "pwdDeterminationDate",
      "pwdExpirationDate",
      "jobOrderStartDate",
      "jobOrderEndDate",
      "sundayAdFirstDate",
      "sundayAdSecondDate",
      "sundayAdSecondInJournal",
      "additionalRecruitmentStartDate",
      "additionalRecruitmentEndDate",
      "recruitmentStartDate",
      "recruitmentEndDate",
      "filingWindowOpens",
      "filingWindowCloses",
      "recruitmentWindowCloses",
      "noticeOfFilingStartDate",
      "noticeOfFilingEndDate",
      "additionalRecruitmentMethods",
      "eta9089FilingDate",
      "eta9089AuditDate",
      "eta9089CertificationDate",
      "eta9089CertificationFrom",
      "eta9089DenialDate",
      "eta9089ReconsiderationDate",
      "eta9089ReconsiderationDeniedDate",
      "eta9089BalcaRequestDate",
      "eta9089BalcaDecisionDate",
      "petitionRevokedDate",
      "eta9089ExpirationDate",
      "i140FilingDate",
      "i140ReceiptDate",
      "i140ApprovalDate",
      "i140DenialDate",
      "i140I907ReceivedDate",
      "retainedPriorityDate",
      "i130FilingDate",
      "i130ReceiptDate",
      "i130ApprovalDate",
      "i130DenialDate",
      "i485FilingDate",
      "i485ReceiptDate",
      "i485BiometricsDate",
      "i485TransferDate",
      "i485InterviewDate",
      "i485ApprovalDate",
      "i485DenialDate",
      "eadFilingDate",
      "eadApprovalDate",
      "eadDenialDate",
      "eadExpirationDate",
      "apFilingDate",
      "apApprovalDate",
      "apDenialDate",
      "apExpirationDate",
      "nvcSentDate",
      "nvcReceivedDate",
      "nvcWelcomeLetterDate",
      "nvcFeesPaidDate",
      "ds260SubmittedDate",
      "nvcDocumentarilyCompleteDate",
      "consularInterviewLetterDate",
      "consularInterviewDate",
      "consularAdminProcessingDate",
      "visaIssuedDate",
      "usEntryDate",
      "cardProducedDate",
      "cardReceivedDate",
    ],
    noDol: {
      says: "The date of each step at USCIS or a consulate.",
      family: "The date of each step, from the I-130 to the card.",
      without: EMPLOYMENT_DATES,
    },
  },
  {
    says: "The dates of any request DOL or USCIS sent, and when it was answered, never what it said.",
    fields: ["rfiEntries", "rfeEntries"],
    noDol: { says: "The dates of any request USCIS sent, and when it was answered, never what it said.", without: ["rfiEntries"] },
  },
];

/** Whether a field says something: a blank, an empty list, a "no" and a missing value say nothing the lines name. */
const holds = (v: unknown): boolean =>
  v !== undefined && v !== null && v !== false && !(typeof v === "string" && v.trim() === "") && !(Array.isArray(v) && v.length === 0);

/**
 * The parts "Share your case" lists for one case. The employer's line shows only while the case holds an employer or a
 * job title. A case of a kind that never goes through DOL (family, asylum, TPS and the like) takes each part's shorter
 * line, which drops DOL's status, its case numbers, the wage request, the recruitment and an RFI. A part or a line is
 * never shortened while the case holds anything it would leave out, so the card can't under-say what the person invited
 * would see. The words alone change: what they see is CLIENT_CASE_FIELDS, whatever this lists.
 */
export function sharedViewPartsFor(c: Record<string, unknown> | null | undefined): readonly SharedViewPart[] {
  if (!c) return SHARED_VIEW_PARTS;
  const kind = c as Pick<GreenCardFields, "caseBasis">;
  const family = isFamilyBased(kind);
  const neverAtDol = family || isAsylum(kind) || hasNoGreenCard(kind);
  return SHARED_VIEW_PARTS.filter((part) => part !== SHARED_VIEW_PARTS[0] || part.fields.some((f) => holds(c[f]))).map((part) => {
    const short = part.noDol;
    if (!neverAtDol || !short || short.without.some((f) => holds(c[f]))) return part;
    return { ...part, says: (family && short.family) || short.says, fields: part.fields.filter((f) => !(short.without as readonly SharedPart[]).includes(f)) };
  });
}

/** What the person invited never sees, in plain words: everything else the case and the account hold. */
export const SHARED_VIEW_NEVER =
  "They never see your notes, documents or tags, the wage, the job description, the recruitment's details, your country of birth, your consulate, USCIS office or court, the days your passport, I-94 and visa stamp end, the name you gave the case, your family's cases, or anything else in your account.";
