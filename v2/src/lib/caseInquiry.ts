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

import { longDate } from "../../convex/lib/months";
import { RECEIPT_DATE_FIELDS, type ReceiptChecks } from "../../convex/lib/receiptReconcile";
import { travelDocumentOnAsylum, workPermitOnAsylum } from "../../convex/lib/perm/greenCard";
import { caseRoadOf, i140PremiumCounts, type FamilyCategory } from "../../convex/lib/perm";
import type { LongWaits } from "../../convex/lib/sampleMonths";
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
  /** An I-130's saved field office, whose own pace comes along. */
  fieldOffice?: string;
}

/**
 * What changed for a form lately, sent beside its cutoff: figures about everyone's cases, none about this one. Each part
 * is null or left out when there's nothing to say or it couldn't be read. The words are src/lib/caseStepNews.ts.
 */
export interface StepNews {
  /** The posted times that moved since USCIS's posting before (`was`), at the offices asked about. */
  moved?: { was: string; rows: { office: string; label: string | null; before: number; now: number }[] } | null;
  /** The form's online cases waiting over a year (convex/lib/sampleMonths.ts longWaits). */
  over?: LongWaits | null;
  /** Approvals in the sample's newest seven days and the seven before, to the day `through`. */
  week?: { now: number; before: number; through: string } | null;
  /** The field office's I-130s in USCIS's newest quarter. */
  office?: { code: string; fy: number; quarter: number; decided: number; pending: number; share: number } | null;
}

/** What /api/uscis-inquiry answers for one ask: the posting's day and, for each office, its cutoff. */
export interface PostedCutoffs {
  ok: true;
  /** USCIS's posting day. */
  published: string;
  /** Whether USCIS posts any time for the form at all. */
  posted: boolean;
  rows: { office: string; officeLabel: string | null; requestDate: string | null }[];
  news?: StepNews;
}

/** An office a posting's row names: its code and USCIS's name for it. */
export interface PostedOffice {
  office: string;
  label: string | null;
}

export type StepInquiry =
  | { step: InquiryStep; form: string; kind: "answer"; answer: InquiryAnswer; offices: PostedOffice[]; /** The case's own field office, when USCIS posts no row for it alone. */ insteadOf?: string; published: string; news?: StepNews; overYear?: boolean }
  /** The office isn't known, and the offices USCIS posts the category under don't agree. */
  | { step: InquiryStep; form: string; kind: "byOffice"; parts: { office: PostedOffice; answer: InquiryAnswer }[]; published: string; news?: StepNews; overYear?: boolean }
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

/** The posted row a case's petition is timed by: the step it is, the form and USCIS's category code. */
export interface PetitionPostedRow {
  step: "i130" | "i140";
  form: string;
  category: string;
}

/**
 * The one rule for which posted row a case's petition reads, for the question to USCIS (inquiryAsks) and the
 * petition's estimate (src/lib/caseStepEstimates.ts): a family case's I-130 by its family category; an employment
 * case's I-140 by its preference category (the older coarse one only where it holds one row); an investor's I-526 or
 * I-526E by the form USCIS's record files its receipt under. Null where the case can't name its row: no category yet,
 * an I-360 (USCIS posts four kinds, and the one a case may hold is kept only to show its posted time, so it's never read
 * here: convex/lib/petitionKind.ts), an investor petition its record hasn't named, or a road
 * with no petition.
 */
export function petitionPostedRow(c: CaseLike): PetitionPostedRow | null {
  const road = caseRoadOf({ caseBasis: c.caseBasis as never, ebCategory: c.ebCategory as never });
  if (road === "family") {
    const category = I130_CATEGORY[c.familyCategory as FamilyCategory];
    return category ? { step: "i130", form: "I-130", category } : null;
  }
  if (road !== "perm" && road !== "petition") return null;
  const eb = typeof c.ebCategory === "string" ? c.ebCategory : "";
  if (eb === "EB-5") {
    const form = (c.receiptChecks as ReceiptChecks | undefined)?.i140ReceiptNumber?.form ?? "";
    return EB5_CATEGORY[form] ? { step: "i140", form, category: EB5_CATEGORY[form]! } : null;
  }
  const category = eb ? I140_CATEGORY[eb] : OLD_I140_CATEGORY[typeof c.i140Category === "string" ? c.i140Category : ""];
  return category ? { step: "i140", form: "I-140", category } : null;
}

/** The posted row a case's I-485 is timed by: USCIS's category code, and its office code where the case names one. */
export interface I485PostedRow {
  /** "131A" employment-based, "131A-FAM" family-based, "131B" based on a grant of asylum. */
  category: "131A" | "131A-FAM" | "131B";
  /** Null reads every office USCIS posts the category under. */
  office: string | null;
}

/**
 * The one rule for which posted row a case's I-485 reads, for the question to USCIS (inquiryAsks) and the I-485's
 * estimate (src/lib/caseStepEstimates.ts). A case at a field office names it, and is read at that office's own row,
 * else at the one for all field offices together (postedAtOffice). USCIS posts one asylum-based time for every field
 * office; a family-based one at each field office, so a case with none saved names no office; and an employment-based
 * one twice, for all field offices together and for the service centers (11 and 47.5 months in its December 15 2026
 * posting), so a case with no office saved could sit in either. A K-1's is a family-based one: Form I-485's instructions
 * (09/18/26) put a person admitted as a fiancé(e) under "Family-Based Applicants". Null for the roads with no I-485 of
 * their own (TPS, DACA, an O-1...), never another category's time.
 */
export function i485PostedRow(c: CaseLike): I485PostedRow | null {
  const road = caseRoadOf({ caseBasis: c.caseBasis as never, ebCategory: c.ebCategory as never });
  const code = typeof c.i485FieldOffice === "string" ? c.i485FieldOffice.trim() : "";
  const isFieldOffice = code !== "" && !!officeByCode(code)?.state;
  if (road === "asylum") return { category: "131B", office: isFieldOffice ? code : null };
  if (road === "family" || road === "k1") return { category: "131A-FAM", office: isFieldOffice ? code : null };
  if (road !== "perm" && road !== "petition") return null;
  return { category: "131A", office: isFieldOffice ? code : CENTER_CODES.has(code) ? SERVICE_CENTERS : null };
}

/**
 * What a category is posted as at the office a case names: that office's own, else for a field office the one USCIS
 * posts for all field offices together. The question to USCIS and the I-485's estimate both read it.
 */
export function postedAtOffice<T>(office: string, at: (office: string) => T | undefined): T | undefined {
  return at(office) ?? (officeByCode(office)?.state ? at(ALL_FIELD_OFFICES) : undefined);
}

/** The key a posted I-485 time is kept under in the step figures (src/lib/caseStepFigures.ts i485PostedTimes). */
export const i485PostedKey = (r: { category: string; office: string | null }): string => (r.office ? `${r.category}|${r.office}` : r.category);

/** The key a posted petition time is kept under in the step figures (src/lib/caseStepFigures.ts petitionPostedTimes). */
export const petitionPostedKey = (r: { form: string; category: string }): string => `${r.form}|${r.category}`;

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
  const asks: InquiryAsk[] = [];
  const add = (step: InquiryStep, form: string, category: string | null, office: string | null, dates: (string | undefined)[], closers: string[], fieldOffice?: string | null) => {
    if (closers.some((f) => val(f))) return;
    const receipt = dayOf(dates);
    if (receipt) asks.push({ step, form, category, office, receipt, ...(fieldOffice ? { fieldOffice } : {}) });
  };

  // No line for an I-589: USCIS posts no time for one, and its own answer (read Dec 23 2026) is to write to or visit the
  // asylum office that has the case. The I-589 page says so (components/uscis/AsylumOffices.tsx).
  const petition = petitionPostedRow(c);
  if (petition?.step === "i130") {
    const dates = RECEIPT_DATE_FIELDS.i130ReceiptNumber;
    add("i130", petition.form, petition.category, null, [dates.receipt, dates.filed], ["i130ApprovalDate", "i130DenialDate"], i485PostedRow(c)?.office);
  } else if (petition?.step === "i140" && !i140PremiumCounts(c)) {
    const dates = RECEIPT_DATE_FIELDS.i140ReceiptNumber;
    add("i140", petition.form, petition.category, null, [dates.receipt, dates.filed], ["i140ApprovalDate", "i140DenialDate"]);
  }

  const i485Dates = RECEIPT_DATE_FIELDS.i485ReceiptNumber;
  const i485 = i485PostedRow(c);
  // A family I-485 is asked about at its own field office, so one with none saved isn't asked.
  if (i485 && (i485.category !== "131A-FAM" || i485.office)) {
    add("i485", "I-485", i485.category, i485.office, [i485Dates.receipt, i485Dates.filed], ["i485DenialDate"]);
  }
  // The work permit and travel document filed with an I-485: the (c)(9) work permit and advance parole.
  // One an asylum case filed before its I-485 is another category, whose posted time isn't this one, so it isn't asked.
  if (!workPermitOnAsylum(c)) add("ead", "I-765", "147-C9", null, [RECEIPT_DATE_FIELDS.eadReceiptNumber.filed], ["eadApprovalDate", "eadDenialDate"]);
  if (!travelDocumentOnAsylum(c)) add("ap", "I-131", "141B-OTH", null, [RECEIPT_DATE_FIELDS.apReceiptNumber.filed], ["apApprovalDate", "apDenialDate"]);
  return asks;
}


/**
 * The posting's date fields for one ask: USCIS's posting day, whether it posts the form at all, and each office's
 * cutoff for the category (the one office asked for, by postedAtOffice, or every office). Null when the category is asked across more
 * offices than a case can sit at: the route sends none of them.
 */
export function cutoffsFrom(doc: UscisPosted, q: Pick<InquiryAsk, "form" | "category" | "office">): PostedCutoffs | null {
  const ofForm = doc.newest.filter((r) => r.form === q.form);
  const ofCategory = q.category ? ofForm.filter((r) => r.subtype === q.category) : [];
  const at = (office: string) => {
    const there = ofCategory.filter((r) => r.office === office);
    return there.length > 0 ? there : undefined;
  };
  const rows = q.office === null ? ofCategory : postedAtOffice(q.office, at) ?? [];
  if (rows.length > MAX_OFFICES) return null;
  return {
    ok: true,
    published: doc.published,
    posted: ofForm.length > 0,
    rows: rows.map((r) => ({ office: r.office, officeLabel: r.officeLabel, requestDate: r.requestDate })),
  };
}

/** Whether a case received that day has waited more than a year. */
const overAYear = (receipt: string, today: string): boolean => receipt < `${Number(today.slice(0, 4)) - 1}${today.slice(4)}`;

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
  const news = got.news ? { news: got.news, overYear: overAYear(ask.receipt, today) } : {};
  const parts = got.rows.map((r) => ({ office: { office: r.office, label: r.officeLabel }, answer: inquiryAnswer(ask.receipt, r.requestDate, got.published, today) }));
  const insteadOf = ask.office && ask.office !== ALL_FIELD_OFFICES && got.rows.every((r) => r.office === ALL_FIELD_OFFICES) ? { insteadOf: ask.office } : {};
  if (parts.length === 1 || parts.every((p) => p.answer.kind === "now")) {
    return { ...base, kind: "answer", answer: parts[0]!.answer, offices: parts.map((p) => p.office), ...insteadOf, published: got.published, ...news };
  }
  return { ...base, kind: "byOffice", parts, published: got.published, ...news };
}

/** Whether the answer says the case can be asked about today, at least at one office. */
export function canAskNow(s: StepInquiry): boolean {
  const now = (a: InquiryAnswer) => a.kind === "now" || (a.kind === "default" && a.now);
  return s.kind === "answer" ? now(s.answer) : s.kind === "byOffice" ? s.parts.some((p) => now(p.answer)) : false;
}

/** Whether a step's day to ask is still ahead, so an email on that day would tell the person something. */
export function waitsToAsk(s: StepInquiry): boolean {
  return s.kind !== "unreadable" && !canAskNow(s);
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

/** "your I-485", "this work permit (I-765)". */
export const stepWords = (s: Pick<StepInquiry, "step" | "form">, whose: "your" | "this"): string => `${whose} ${formWords(s)}`;

/** A posting's office inside parentheses: all field offices together, a field office by its place, else USCIS's name. */
function officeName(o: PostedOffice): string {
  if (o.office === ALL_FIELD_OFFICES) return "all field offices";
  const office = officeByCode(o.office);
  if (office?.state) return officePlace(office);
  return o.label ?? o.office;
}

/** An office after "at". */
export function inquiryOfficeAt(o: PostedOffice): string {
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
  const what = stepWords(s, whose);
  if (s.kind === "unreadable") return [{ text: `USCIS's cutoff for asking about ${what} couldn't be read just now.` }];
  const posted = `${s.kind === "answer" && s.insteadOf ? ";" : ","} posted ${day(s.published)})`;
  if (s.kind === "byOffice") {
    const parts: Segment[] = [{ text: `When you can ask USCIS about ${what} depends on which office has the case (posted ${day(s.published)}): ` }];
    s.parts.forEach((p, i) => {
      parts.push({ text: `at ${inquiryOfficeAt(p.office)}, ${partWords(p.answer)}`, private: true });
      parts.push({ text: i === s.parts.length - 1 ? "." : "; " });
    });
    return parts;
  }
  const a = s.answer;
  // Which office's time was read: the case's own, or all of them together when USCIS posts none for it alone.
  const own = s.insteadOf ? officeByCode(s.insteadOf) : undefined;
  const where = { text: own ? `all field offices together, as USCIS posts no separate time for ${officePlace(own)}` : s.offices.map(officeName).join(" and "), private: true };
  if (a.kind === "now") {
    return [{ text: `You can ask USCIS about ${what} now: it's past the time USCIS takes to finish 93% of similar cases (` }, where, { text: `${posted}.` }];
  }
  if (a.kind === "later") {
    // The reviewed wording (Dec 20 2026), with the form named and the posted time's source kept.
    const subject = what.charAt(0).toUpperCase() + what.slice(1);
    return [
      { text: `${subject} is under normal processing times. If you do not receive any correspondence by ` },
      { text: day(a.from), private: true },
      { text: ", you may inquire with USCIS. This date is subject to change, dependent on USCIS published processing times (" },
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
