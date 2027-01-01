/**
 * A request for evidence on the person's own petition (I-140 or I-130), I-485, work permit (I-765), travel document
 * (I-131) or other filing (an N-400, an I-751, a TPS I-821, a DACA I-821D, an O-1's I-129, a K-1's I-129F, an asylee's
 * I-730), as their road records it: one entry in the case's rfeEntries that names the form (convex/lib/perm/rfeForms.ts), saved through the case's own update, so the status, the road, the
 * home's "To do now", the calendar and the estimates all read it. The due day is the one printed on the notice, typed
 * by the person and never worked out. Every other entry on the case is kept exactly as it was.
 */
import { newEntryId } from "@convex/lib/ids";
import { LATER_DECISIONS_OPEN, petitionRevokedOn } from "@convex/lib/laterDecisions";
import { longDate } from "@convex/lib/months";
import { OWN_FILING_RFE_OPEN } from "@convex/lib/ownFilingRfe";
import { h1bDeniedOn } from "@convex/lib/perm/workVisa";
import { RFE_FILED_FIELD } from "@convex/lib/perm/validators/rfe";
import { caseTypeOf, isISODateString, latestResponseDay, requestNoticeOf, requestsLeft, REVOCABLE_FORMS, RFE_ENTRY_FORMS, rfeEntriesOn, rfeFormFiledOn, rfeFormOf, validateRFE, type RequestNotice, type RfeEntryForm } from "@/lib/perm";

/** An RFE entry as the case stores it and its update takes it. */
export interface StoredRfeEntry {
  id: string;
  title?: string;
  description?: string;
  notes?: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  createdAt: number;
  form?: RfeEntryForm;
  notice?: RequestNotice;
}

/** What the person types: the day it came, the due day on the notice, and the day they answered (optional). */
export interface StepRfeDraft {
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate: string | null;
}

const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** The case's entries, each with its own fields only, so the update takes them back; anything unreadable is left out. */
export function storedRfeEntries(entries: unknown): StoredRfeEntry[] {
  if (!Array.isArray(entries)) return [];
  const out: StoredRfeEntry[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const e = raw as Record<string, unknown>;
    const id = text(e.id);
    const receivedDate = text(e.receivedDate);
    const responseDueDate = text(e.responseDueDate);
    if (!id || receivedDate === undefined || responseDueDate === undefined || typeof e.createdAt !== "number") continue;
    const form = (RFE_ENTRY_FORMS as readonly unknown[]).includes(e.form) ? (e.form as RfeEntryForm) : undefined;
    const entry: StoredRfeEntry = { id, receivedDate, responseDueDate, createdAt: e.createdAt };
    for (const key of ["title", "description", "notes", "responseSubmittedDate"] as const) {
      const value = text(e[key]);
      if (value !== undefined) entry[key] = value;
    }
    if (form) entry.form = form;
    const notice = requestNoticeOf({ notice: text(e.notice) });
    if (notice) entry.notice = notice;
    out.push(entry);
  }
  return out;
}

/**
 * The forms whose requests the road's steps record. The I-129's is an O-1's on a green card
 * road, and the petition's own on an H-1B or H-2 case (WORK_VISA_STANDING). An I-129F's is on a K-1 case's own step. An entry that names no form is the I-140's (rfeFormOf), so the petition's step reads and edits it too.
 */
export type StepRfeForm = RfeEntryForm;

/** The fields that say each form is filed and not decided yet: a request can be added only then. */
const STANDING: Record<StepRfeForm, { filed: readonly string[]; decided: readonly string[] }> = {
  "I-140": { filed: ["i140FilingDate", "i140ReceiptNumber"], decided: ["i140ApprovalDate", "i140DenialDate"] },
  "I-130": { filed: ["i130FilingDate", "i130ReceiptNumber"], decided: ["i130ApprovalDate", "i130DenialDate"] },
  "I-485": { filed: ["i485FilingDate", "i485ReceiptNumber"], decided: ["i485ApprovalDate", "i485DenialDate"] },
  "I-129F": { filed: ["k1FilingDate", "k1ReceiptNumber"], decided: ["k1ApprovalDate", "k1DenialDate", "k1NvcReceivedDate", "k1InterviewDate", "k1VisaIssuedDate", "k1EntryDate"] },
  // An OPT or an H-4 case's own I-765 is the same form under its own fields (convex/lib/perm/rfeForms.ts).
  "I-765": {
    filed: ["eadFilingDate", "eadReceiptNumber", "optFilingDate", "optReceiptNumber", "h4FilingDate", "h4ReceiptNumber"],
    decided: ["eadApprovalDate", "eadDenialDate", "eadReceivedDate", "optApprovalDate", "optDenialDate", "optCardReceivedDate", "h4ApprovalDate", "h4DenialDate", "h4CardReceivedDate", "h4CardEndDate"],
  },
  "I-131": { filed: ["apFilingDate", "apReceiptNumber"], decided: ["apApprovalDate", "apDenialDate", "apReceivedDate"] },
  // What can't come without an approval says it was decided, as the road's own rule has it (caseRoadView.ts).
  "I-129": { filed: ["o1FilingDate", "o1ReceiptNumber"], decided: ["o1ApprovalDate", "o1DenialDate", "o1VisaIssuedDate", "o1ValidUntilDate"] },
  "N-400": { filed: ["n400FilingDate", "n400ReceiptNumber"], decided: ["n400ApprovalDate", "n400DenialDate", "n400OathDate"] },
  "I-751": { filed: ["i751FilingDate", "i751ReceiptNumber"], decided: ["i751ApprovalDate", "i751DenialDate"] },
  "I-821": { filed: ["i821FilingDate", "i821ReceiptNumber"], decided: ["i821ApprovalDate", "i821DenialDate"] },
  "I-821D": { filed: ["i821dFilingDate", "i821dReceiptNumber"], decided: ["i821dApprovalDate", "i821dDenialDate"] },
  "I-730": { filed: ["i730FilingDate", "i730ReceiptNumber"], decided: ["i730ApprovalDate", "i730DenialDate"] },
};

/**
 * The same on an H-1B or H-2 case, whose I-129 is under its own fields. An extension is a new I-129 on the same case with
 * no decision day of its own, so one filed after the approval can bring a request too.
 */
const WORK_VISA_STANDING = {
  h1b: { filed: ["h1bFilingDate", "h1bReceiptNumber"], decided: ["h1bApprovalDate", "h1bDenialDate"] },
  h2: { filed: ["h2PetitionFilingDate", "h2ReceiptNumber"], decided: ["h2PetitionApprovalDate", "h2PetitionDenialDate"] },
} as const;

/** The kind of an H-1B or H-2 case whose petition the form is, or null for a green card case or any other form. */
function petitionKind(form: StepRfeForm, c: Record<string, unknown>): keyof typeof WORK_VISA_STANDING | null {
  const type = caseTypeOf(c as Parameters<typeof caseTypeOf>[0]);
  return form !== "I-129" || type === "green-card" ? null : type === "h1b" ? "h1b" : "h2";
}

/** The forms a step offers only while a request on a filing of the person's own can be kept (convex/lib/ownFilingRfe.ts). */
const OWN_FILING_FORMS: ReadonlySet<StepRfeForm> = new Set(["I-129", "N-400", "I-751", "I-821", "I-821D", "I-730"]);

/** Whether the case shows and takes a request on this form: an H-1B's or H-2's petition always could hold one. */
export function stepRfeOffered(form: StepRfeForm, c: Record<string, unknown> = {}): boolean {
  return OWN_FILING_RFE_OPEN || !OWN_FILING_FORMS.has(form) || petitionKind(form, c) !== null;
}

/** The steps between a filing and its decision, on a road that has some: the request is offered at the one it's at. */
const WAITING_STEPS: readonly { form: StepRfeForm; steps: readonly string[] }[] = [
  { form: "N-400", steps: ["n400Biometrics", "n400Interview", "n400Decision"] },
  { form: "I-751", steps: ["i751Biometrics", "i751Interview", "i751Decision"] },
  { form: "I-821", steps: ["tpsBiometrics", "tpsDecision"] },
  { form: "I-821D", steps: ["dacaBiometrics", "dacaDecision"] },
];

/**
 * Where a request on the person's own filing sits: the first of its waiting steps the road is at, else its decision, so
 * it's on the open step while they wait and in one place always. Null for a step that isn't it.
 */
export function waitingStepRfe(step: string, steps: readonly { key: string; state: string }[]): StepRfeForm | null {
  const own = WAITING_STEPS.find((w) => w.steps.includes(step));
  if (!own) return null;
  const at = steps.find((s) => s.state === "now" && own.steps.includes(s.key))?.key ?? own.steps[own.steps.length - 1];
  return at === step ? own.form : null;
}

/** Whether the form is with USCIS: filed, and not decided. */
export function stepRfePending(form: StepRfeForm, c: Record<string, unknown>): boolean {
  const kind = petitionKind(form, c);
  const { filed, decided }: { filed: readonly string[]; decided: readonly string[] } = kind ? WORK_VISA_STANDING[kind] : STANDING[form];
  if (kind === "h1b" && typeof c.h1bExtensionFilingDate === "string" && typeof c.h1bApprovalDate === "string" && c.h1bExtensionFilingDate > c.h1bApprovalDate && !h1bDeniedOn(c)) return true;
  return filed.some((f) => !!c[f]) && !decided.some((f) => !!c[f]);
}

/** What USCIS can have sent: a request for evidence, or a notice that it means to deny or to revoke. */
export type StepSent = "rfe" | RequestNotice;

/** The fields that say a petition was approved, and those that say the approval no longer stands. */
const APPROVED: Partial<Record<StepRfeForm, { on: string; ended: string }>> = {
  "I-140": { on: "i140ApprovalDate", ended: "i140DenialDate" },
  "I-130": { on: "i130ApprovalDate", ended: "i130DenialDate" },
  "I-129": { on: "o1ApprovalDate", ended: "o1DenialDate" },
};

/**
 * What the step can take now, in the order it's asked: a request or a notice of intent to deny on a filing with USCIS,
 * a notice of intent to revoke on a petition it approved, and the two notices only while they can be kept
 * (convex/lib/laterDecisions.ts). None while the form's last one waits for an answer (openRequests.ts): a form has one
 * open at a time.
 */
export function stepSentChoices(form: StepRfeForm, c: Record<string, unknown>): StepSent[] {
  const open = requestsLeft(c, rfeEntriesOn(storedRfeEntries(c.rfeEntries), form)).some((e) => !e.responseSubmittedDate);
  if (open) return [];
  if (stepRfePending(form, c)) return LATER_DECISIONS_OPEN ? ["rfe", "deny"] : ["rfe"];
  const kind = petitionKind(form, c);
  const approved = kind ? { on: WORK_VISA_STANDING[kind].decided[0], ended: WORK_VISA_STANDING[kind].decided[1] } : APPROVED[form];
  return LATER_DECISIONS_OPEN && approved && REVOCABLE_FORMS.includes(form) && c[approved.on] && !c[approved.ended] && !petitionRevokedOn(c) ? ["revoke"] : [];
}

/** The form's own filing day, which a request on it comes after; null when the case doesn't hold it. */
export function stepRfeFiledOn(form: StepRfeForm, c: Record<string, unknown>): string | null {
  return rfeFormFiledOn(form, c);
}

/** What the person calls each filing, for the line that says when it was filed. */
const FILING_WORDS: Record<StepRfeForm, string> = {
  // An EB-4's or an EB-5's petition is another form in the same fields, so it's named by what it is.
  "I-140": "petition",
  "I-130": "I-130",
  "I-129F": "I-129F",
  "I-485": "I-485",
  "I-765": "work permit application (I-765)",
  "I-131": "travel document application (I-131)",
  "I-129": "I-129 petition",
  "N-400": "N-400",
  "I-751": "I-751",
  "I-821": "I-821",
  "I-821D": "I-821D",
  "I-730": "I-730",
};

/** The form's newest request, the one the road shows and edits; null when there's none. */
export function stepRfeOf(entries: unknown, form: StepRfeForm): StoredRfeEntry | null {
  const own = rfeEntriesOn(storedRfeEntries(entries), form);
  return own.reduce<StoredRfeEntry | null>((newest, e) => (newest === null || e.receivedDate > newest.receivedDate ? e : newest), null);
}

/** The three questions, in the order they're asked: the day it came, the due date on the notice, the day answered. */
export type StepRfeQuestion = keyof StepRfeDraft;
export const STEP_RFE_QUESTIONS: readonly StepRfeQuestion[] = ["receivedDate", "responseDueDate", "responseSubmittedDate"];

export interface StepRfeProblem {
  question: StepRfeQuestion;
  message: string;
}

/**
 * What's wrong with a draft, in plain words, each on the question it belongs to, in the order they're asked; none when
 * it can be saved. The central RFE rules (V-RFE-01 against the form's own filing, V-RFE-02, V-RFE-03), both required
 * days, and no day after today for the request or the answer.
 */
export function stepRfeProblems(form: StepRfeForm, draft: StepRfeDraft, filedOn: string | null, today: string, sent: StepSent = "rfe"): StepRfeProblem[] {
  const out: StepRfeProblem[] = [];
  const came = sent === "rfe" ? "request" : "notice";
  if (!draft.receivedDate) out.push({ question: "receivedDate", message: `Add the day the ${came} came.` });
  else if (draft.receivedDate > today) out.push({ question: "receivedDate", message: `The day the ${came} came can't be after today.` });
  if (!draft.responseDueDate) out.push({ question: "responseDueDate", message: "Add the due date printed on the notice." });
  if (draft.responseSubmittedDate && draft.responseSubmittedDate > today) {
    out.push({ question: "responseSubmittedDate", message: "The day you answered can't be after today." });
  }
  const result = validateRFE({
    form,
    notice: sent === "rfe" ? null : sent,
    i140_filing_date: null,
    // A K-1's is judged here only once a request on a filing of the person's own can be kept; the server judges it always.
    [RFE_FILED_FIELD[form]]: form === "I-129F" && !OWN_FILING_RFE_OPEN ? null : filedOn,
    rfe_received_date: draft.receivedDate || null,
    rfe_due_date: draft.responseDueDate || null,
    rfe_submitted_date: draft.responseSubmittedDate,
  });
  for (const { ruleId } of result.errors) {
    if (ruleId === "V-RFE-01") {
      const filed = longDate(filedOn) ?? filedOn;
      out.push({ question: "receivedDate", message: `Your ${FILING_WORDS[form]} was filed on ${filed}. A ${sent === "rfe" ? "request for evidence" : "notice about the request"} comes after that day, so check the date on the notice.` });
    }
    if (ruleId === "V-RFE-02") out.push({ question: "responseDueDate", message: `The due date has to come after the day the ${came} came.` });
    if (ruleId === "V-RFE-03") out.push({ question: "responseSubmittedDate", message: `The day you answered can't be before the day the ${came} came.` });
  }
  return out.sort((a, b) => STEP_RFE_QUESTIONS.indexOf(a.question) - STEP_RFE_QUESTIONS.indexOf(b.question));
}

/**
 * What to look at again before a due day is saved, or null: one later than USCIS can give (V-RFE-06). A doubt and never
 * a refusal, since the day printed on the notice is the one USCIS holds the answer to.
 */
export function stepRfeDoubt(draft: StepRfeDraft, sent: StepSent = "rfe"): string | null {
  const latest = stepRfeLatest(draft, sent);
  if (!latest || !draft.responseDueDate || draft.responseDueDate <= latest) return null;
  return `USCIS can't give longer than ${longDate(latest)} on a notice dated ${longDate(draft.receivedDate)}. Check both days on the notice, then save again if they're right.`;
}

/** The latest day USCIS can give for an answer to what came on the draft's day, by the shared calculator; null without a day. */
export function stepRfeLatest(draft: Pick<StepRfeDraft, "receivedDate">, sent: StepSent = "rfe"): string | null {
  return isISODateString(draft.receivedDate) ? latestResponseDay(draft.receivedDate, sent === "rfe" ? null : sent) : null;
}

/**
 * The case's whole list with one of the form's requests saved: its entry `id` changed in place, or, with no such entry,
 * a new one added naming the form and what USCIS `sent`, with a new id and the time now unless given. Every other entry is kept as it was.
 */
export function savingStepRfe(
  entries: unknown,
  form: StepRfeForm,
  id: string | null,
  draft: StepRfeDraft,
  made: { newId: string; now: number } = { newId: newEntryId("rfe"), now: Date.now() },
  sent: StepSent = "rfe",
): StoredRfeEntry[] {
  const list = storedRfeEntries(entries);
  const dates = (e: StoredRfeEntry): StoredRfeEntry => {
    const { responseSubmittedDate: _answered, ...rest } = e;
    return {
      ...rest,
      receivedDate: draft.receivedDate,
      responseDueDate: draft.responseDueDate,
      ...(draft.responseSubmittedDate ? { responseSubmittedDate: draft.responseSubmittedDate } : {}),
      form,
    };
  };
  const mine = (e: StoredRfeEntry) => e.id === id && rfeFormOf(e) === form;
  if (list.some(mine)) return list.map((e) => (mine(e) ? dates(e) : e));
  return [...list, dates({ id: made.newId, receivedDate: "", responseDueDate: "", createdAt: made.now, ...(sent === "rfe" ? {} : { notice: sent }) })];
}

/** The case's whole list without the form's request `id`; a request on any other form is never removed here. */
export function removingStepRfe(entries: unknown, form: StepRfeForm, id: string): StoredRfeEntry[] {
  return storedRfeEntries(entries).filter((e) => !(e.id === id && rfeFormOf(e) === form));
}
