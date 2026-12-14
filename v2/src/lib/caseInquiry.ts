/**
 * Whether a saved case's pending USCIS steps can be asked about yet, on the case's own road.
 *
 * USCIS takes a question about a late case once it has waited longer than the time USCIS took to finish 93% of similar
 * cases, and its processing-times page posts that point as a receipt-date cutoff for each form, category and office
 * (`requestDate`, scripts/ingest_uscis_posted_times.py). The rule that turns a receipt date and a cutoff into an
 * answer is `inquiryAnswer` (src/lib/uscisInquiry.ts), the same one the public tool at /tools/uscis-case-inquiry uses.
 * This file says which posted row each step of a case reads (`inquiryAsks`), picks that row's cutoff out of the
 * posting (`cutoffsFrom`, for /api/uscis-inquiry), and words the answer (`inquirySegments`).
 *
 * The case's receipt dates never leave the browser: the route is asked for a form, a category and an office, and the
 * answer is worked out here. A step that's decided, a case past its I-485, or a step whose posted row the case can't
 * name says nothing.
 */

import { longDate, monthYear } from "../../convex/lib/months";
import { RECEIPT_DATE_FIELDS, type ReceiptChecks } from "../../convex/lib/receiptReconcile";
import { caseRoadOf, type FamilyCategory } from "../../convex/lib/perm";
import { inquiryAnswer, type InquiryAnswer } from "./uscisInquiry";
import { officeByCode, officePlace } from "./uscisOffices";
import type { UscisPosted } from "./uscisPosted";

/** A USCIS step of a green card case that USCIS can be asked about. */
export type InquiryStep = "asylum" | "i130" | "i140" | "i485" | "ead" | "ap";

/** The step on the person's own road (src/lib/myCase/road.ts) each USCIS step sits on. */
export const MY_ROAD_STEP: Record<InquiryStep, "asylum" | "petition" | "adjustment"> = {
  asylum: "asylum",
  i130: "petition",
  i140: "petition",
  i485: "adjustment",
  ead: "adjustment",
  ap: "adjustment",
};

/** The step on the case's road view (src/lib/caseRoadView.ts) each USCIS step sits on. */
export const ROAD_VIEW_STEP: Record<InquiryStep, "asylum" | "i130" | "i140" | "i485"> = {
  asylum: "asylum",
  i130: "i130",
  i140: "i140",
  i485: "i485",
  ead: "i485",
  ap: "i485",
};

/** One step's question for the posting: its form, USCIS's category and office, and the step's receipt date. */
export interface InquiryAsk {
  step: InquiryStep;
  /** The form as USCIS's posting names it. */
  form: string;
  /** USCIS's category code (the posting's `subtype`); null for a form USCIS posts no time for. */
  category: string | null;
  /** USCIS's office code; null reads every office USCIS posts the category under. */
  office: string | null;
  /** The day USCIS received it, "YYYY-MM-DD". Kept here: the route is never told it. */
  receipt: string;
}

/** What /api/uscis-inquiry answers for one ask: the posting's day and, for each office, its cutoff. */
export interface PostedCutoffs {
  ok: true;
  /** USCIS's posting day. */
  published: string;
  /** Whether USCIS posts any time for the form at all. */
  posted: boolean;
  rows: { office: string; officeLabel: string | null; requestDate: string | null }[];
}

/** An office a posting's row names: its code and USCIS's name for it. */
export interface PostedOffice {
  office: string;
  label: string | null;
}

export type StepInquiry =
  | { step: InquiryStep; form: string; kind: "answer"; answer: InquiryAnswer; offices: PostedOffice[]; published: string }
  /** The office isn't known, and the offices USCIS posts the category under don't agree. */
  | { step: InquiryStep; form: string; kind: "byOffice"; parts: { office: PostedOffice; answer: InquiryAnswer }[]; published: string }
  /** The posting couldn't be read: said as that, never as "no posting". */
  | { step: InquiryStep; form: string; kind: "unreadable" };

/**
 * Each employment category's I-140 row, as USCIS posts it at Service Center Operations (Dec 9 2026 posting): E31
 * covers skilled workers and professionals together ("Skilled worker or professional (E31; E32)").
 */
const I140_CATEGORY: Record<string, string> = {
  "EB-1A": "136A-E11",
  "EB-1B": "136A-E12",
  "EB-1C": "136A-E13",
  "EB-2": "136A-E21",
  "EB-2-NIW": "136A-NIW",
  "EB-3-professional": "136A-E31",
  "EB-3-skilled": "136A-E31",
  "EB-3-other": "136A-EW3",
};

/** The older coarse I-140 category, only where it holds one posted row: EB-1 is three rows and EB-3 two. */
const OLD_I140_CATEGORY: Record<string, string> = { "EB-2": "136A-E21", "EB-2-NIW": "136A-NIW" };

/** USCIS's two investor petitions, told apart by the form its record files the receipt under. */
const EB5_CATEGORY: Record<string, string> = { "I-526": "133IP", "I-526E": "526IP" };

/** Each family category's I-130 row (USCIS's labels: "U.S. citizen filing for a spouse, parent, or child under 21" and so on). */
const I130_CATEGORY: Record<FamilyCategory, string> = {
  IR: "134A-IR",
  F1: "134B-F11",
  F2A: "134A-F21",
  F2B: "134B-F24",
  F3: "134B-F31",
  F4: "134B-F41",
};

/** USCIS's code for all field offices together: its only employment-based I-485 time at field offices. */
const ALL_FIELD_OFFICES = "FOD";
/** Service Center Operations, which USCIS posts the service centers' times under since Sep 2025. */
const SERVICE_CENTERS = "SCD";
const CENTER_CODES = new Set(["WSC", "NSC", "YSC", "SSC", "ESC"]);

/** More offices than this for one ask is a list no case sits in all of: the route refuses it. */
export const MAX_OFFICES = 4;

type CaseLike = Record<string, unknown>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The posting each pending USCIS step of a case reads, in road order. Nothing for a closed case, the sample, a work
 * visa case, or a case past its I-485 (approved, a card, a visa); nothing for a step that's decided, has no receipt
 * date, or whose posted row the case can't name (an I-360's four categories, an investor petition USCIS's record
 * hasn't named, a family I-485 with no field office).
 */
export function inquiryAsks(c: CaseLike, today: string): InquiryAsk[] {
  const val = (f: string): string | null => {
    const v = c[f];
    return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
  };
  if (c.isSample === true || val("caseStatus") === "closed" || (val("caseType") ?? "green-card") !== "green-card") return [];
  if (val("i485ApprovalDate") || val("cardProducedDate") || val("cardReceivedDate") || val("visaIssuedDate")) return [];
  const dayOf = (fields: (string | undefined)[]): string | null => {
    for (const f of fields) {
      const v = f ? val(f) : null;
      if (v && DAY.test(v)) return v <= today ? v : null;
    }
    return null;
  };
  const road = caseRoadOf({ caseBasis: c.caseBasis as never, ebCategory: c.ebCategory as never });
  const asks: InquiryAsk[] = [];
  const add = (step: InquiryStep, form: string, category: string | null, office: string | null, dates: (string | undefined)[], closers: string[]) => {
    if (closers.some((f) => val(f))) return;
    const receipt = dayOf(dates);
    if (receipt) asks.push({ step, form, category, office, receipt });
  };

  // No line for an I-589: whether USCIS's case inquiry takes one, and from when, couldn't be read in USCIS's own words
  // (Dec 13 2026: its pages refused the reader), and its asylum pages send some questions to the asylum office instead.
  if (road === "family") {
    const category = I130_CATEGORY[c.familyCategory as FamilyCategory];
    const dates = RECEIPT_DATE_FIELDS.i130ReceiptNumber;
    if (category) add("i130", "I-130", category, null, [dates.receipt, dates.filed], ["i130ApprovalDate", "i130DenialDate"]);
  } else if (road !== "asylum" && c.i140PremiumProcessing !== true) {
    const eb = val("ebCategory");
    const dates = RECEIPT_DATE_FIELDS.i140ReceiptNumber;
    const closers = ["i140ApprovalDate", "i140DenialDate"];
    if (eb === "EB-5") {
      const form = (c.receiptChecks as ReceiptChecks | undefined)?.i140ReceiptNumber?.form ?? "";
      if (EB5_CATEGORY[form]) add("i140", form, EB5_CATEGORY[form]!, null, [dates.receipt, dates.filed], closers);
    } else {
      const category = eb ? I140_CATEGORY[eb] : OLD_I140_CATEGORY[val("i140Category") ?? ""];
      if (category) add("i140", "I-140", category, null, [dates.receipt, dates.filed], closers);
    }
  }

  const fieldOffice = val("i485FieldOffice");
  const isFieldOffice = !!fieldOffice && !!officeByCode(fieldOffice)?.state;
  const i485Dates = RECEIPT_DATE_FIELDS.i485ReceiptNumber;
  if (road === "asylum") {
    add("i485", "I-485", "131B", null, [i485Dates.receipt, i485Dates.filed], ["i485DenialDate"]);
  } else if (road === "family") {
    if (fieldOffice && isFieldOffice) add("i485", "I-485", "131A-FAM", fieldOffice, [i485Dates.receipt, i485Dates.filed], ["i485DenialDate"]);
  } else {
    const office = isFieldOffice ? ALL_FIELD_OFFICES : fieldOffice && CENTER_CODES.has(fieldOffice) ? SERVICE_CENTERS : null;
    add("i485", "I-485", "131A", office, [i485Dates.receipt, i485Dates.filed], ["i485DenialDate"]);
  }
  // The work permit and travel document filed with an I-485: the (c)(9) work permit and advance parole.
  add("ead", "I-765", "147-C9", null, [RECEIPT_DATE_FIELDS.eadReceiptNumber.filed], ["eadApprovalDate"]);
  add("ap", "I-131", "141B-OTH", null, [RECEIPT_DATE_FIELDS.apReceiptNumber.filed], ["apApprovalDate"]);
  return asks;
}


/**
 * The posting's date fields for one ask: USCIS's posting day, whether it posts the form at all, and each office's
 * cutoff for the category (the one office asked for, or every office). Null when the category is asked across more
 * offices than a case can sit at: the route sends none of them.
 */
export function cutoffsFrom(doc: UscisPosted, q: Pick<InquiryAsk, "form" | "category" | "office">): PostedCutoffs | null {
  const ofForm = doc.newest.filter((r) => r.form === q.form);
  const rows = q.category ? ofForm.filter((r) => r.subtype === q.category && (q.office === null || r.office === q.office)) : [];
  if (rows.length > MAX_OFFICES) return null;
  return {
    ok: true,
    published: doc.published,
    posted: ofForm.length > 0,
    rows: rows.map((r) => ({ office: r.office, officeLabel: r.officeLabel, requestDate: r.requestDate })),
  };
}

/**
 * One step's answer: null while the posting is on its way, or when the form is posted but not the case's category
 * or office. A form USCIS posts no time for takes its six-month default; a failed read says so.
 */
export function stepInquiry(ask: InquiryAsk, got: PostedCutoffs | "unreadable" | undefined, today: string): StepInquiry | null {
  const base = { step: ask.step, form: ask.form };
  if (got === undefined) return null;
  if (got === "unreadable") return { ...base, kind: "unreadable" };
  if (!got.posted) return { ...base, kind: "answer", answer: inquiryAnswer(ask.receipt, null, got.published, today), offices: [], published: got.published };
  if (got.rows.length === 0) return null;
  const parts = got.rows.map((r) => ({ office: { office: r.office, label: r.officeLabel }, answer: inquiryAnswer(ask.receipt, r.requestDate, got.published, today) }));
  if (parts.length === 1 || parts.every((p) => p.answer.kind === "now")) {
    return { ...base, kind: "answer", answer: parts[0]!.answer, offices: parts.map((p) => p.office), published: got.published };
  }
  return { ...base, kind: "byOffice", parts, published: got.published };
}

/** Whether the answer says the case can be asked about today, at least at one office. */
export function canAskNow(s: StepInquiry): boolean {
  const now = (a: InquiryAnswer) => a.kind === "now" || (a.kind === "default" && a.now);
  return s.kind === "answer" ? now(s.answer) : s.kind === "byOffice" ? s.parts.some((p) => now(p.answer)) : false;
}

/** A piece of a sentence; `private` marks a client's detail (an office, a date from the receipt) for the privacy mask. */
export interface Segment {
  text: string;
  private?: boolean;
}

const day = (iso: string) => longDate(iso) ?? iso;

/** The step as the sentence names it: the work permit and the travel document by what they are. */
function formWords(s: Pick<StepInquiry, "step" | "form">): string {
  if (s.step === "ead") return `work permit (${s.form})`;
  if (s.step === "ap") return `travel document (${s.form})`;
  return s.form;
}

/** A posting's office inside parentheses: all field offices together, a field office by its place, else USCIS's name. */
function officeName(o: PostedOffice): string {
  if (o.office === ALL_FIELD_OFFICES) return "all field offices";
  const office = officeByCode(o.office);
  if (office?.state) return officePlace(office);
  return o.label ?? o.office;
}

/** An office after "at". */
function officeAt(o: PostedOffice): string {
  if (o.office === ALL_FIELD_OFFICES) return "a field office";
  if (o.office === "NBC" || o.office === "IPO") return `the ${officeName(o)}`;
  return officeName(o);
}

/** One office's answer inside a list of them. */
function partWords(a: InquiryAnswer): string {
  if (a.kind === "now") return "now";
  if (a.kind === "edge") return "on the cutoff day itself, too close to call";
  if (a.kind === "later") return `from about ${day(a.from)}`;
  return a.now ? "now" : `from ${day(a.from)}`;
}

/**
 * The answer as words, in pieces so a page can mark a client's details. `whose` is "your" on the person's own road and
 * "this" on the case manager's page.
 */
export function inquirySegments(s: StepInquiry, whose: "your" | "this"): Segment[] {
  const what = `${whose} ${formWords(s)}`;
  if (s.kind === "unreadable") return [{ text: `USCIS's cutoff for asking about ${what} couldn't be read just now.` }];
  const posted = `, posted ${day(s.published)})`;
  if (s.kind === "byOffice") {
    const parts: Segment[] = [{ text: `When you can ask USCIS about ${what} depends on the office that has it (posted ${day(s.published)}): ` }];
    s.parts.forEach((p, i) => {
      parts.push({ text: `at ${officeAt(p.office)}, ${partWords(p.answer)}`, private: true });
      parts.push({ text: i === s.parts.length - 1 ? "." : "; " });
    });
    return parts;
  }
  const a = s.answer;
  const where = { text: s.offices.map(officeName).join(" and "), private: true };
  if (a.kind === "now") {
    return [{ text: `You can ask USCIS about ${what} now: it's past the time USCIS takes to finish 93% of similar cases (` }, where, { text: `${posted}.` }];
  }
  if (a.kind === "later") {
    return [
      { text: `You can ask USCIS about ${what} from about ` },
      { text: day(a.from), private: true },
      { text: ", once it's past the time USCIS takes to finish 93% of similar cases (" },
      where,
      { text: `${posted}.` },
    ];
  }
  if (a.kind === "edge") {
    return [
      { text: `The receipt date on ${what} is USCIS's cutoff day itself (` },
      where,
      { text: `${posted}, too close to call: check USCIS's own processing times tool before you ask.` },
    ];
  }
  const rule = " USCIS posts no processing time for it, and its default is six months after the receipt date.";
  return a.now
    ? [{ text: `You can ask USCIS about ${what} now.${rule}` }]
    : [{ text: `You can ask USCIS about ${what} from ` }, { text: day(a.from), private: true }, { text: `.${rule}` }];
}

/** The answer as one plain sentence. */
export function inquirySentence(s: StepInquiry, whose: "your" | "this"): string {
  return inquirySegments(s, whose)
    .map((t) => t.text)
    .join("");
}

/** USCIS's posted months as days, for a date: a month is 30.44 days on average. */
const POSTED_DAYS_A_MONTH = 30.44;

function plusPostedMonths(iso: string, months: number): string {
  const t = Date.parse(`${iso}T12:00:00Z`) + Math.round(months * POSTED_DAYS_A_MONTH) * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

/**
 * When USCIS's posted time puts a pending step's decision, in one sentence for the Monday email: the step's receipt day
 * plus the time USCIS took to finish 80% of such cases, at the case's own office or across the offices it posts the
 * category under (then as a span of months). Null for a step with no posted time for its category, and once the
 * posted time has passed: from then the inquiry line says what to do.
 */
export function postedDecisionLine(c: CaseLike, posted: UscisPosted | null, today: string): string | null {
  if (!posted) return null;
  for (const ask of inquiryAsks(c, today)) {
    if (!ask.category) continue;
    const months = posted.newest
      .filter((r) => r.form === ask.form && r.subtype === ask.category && (ask.office === null || r.office === ask.office))
      .flatMap((r) => (r.posted !== null && r.posted > 0 ? [r.posted] : []));
    if (months.length === 0) continue;
    const from = plusPostedMonths(ask.receipt, Math.min(...months)).slice(0, 7);
    const to = plusPostedMonths(ask.receipt, Math.max(...months)).slice(0, 7);
    if (to < today.slice(0, 7)) continue;
    const when = from === to ? `around ${monthYear(from)}` : `between ${monthYear(from)} and ${monthYear(to)}`;
    return `USCIS's posted time puts a decision on your ${formWords(ask)} ${when}, counted from its receipt date.`;
  }
  return null;
}
