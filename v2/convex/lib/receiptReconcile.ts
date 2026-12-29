/**
 * What USCIS's own record says about a receipt, held against the case it's saved on: the form USCIS files it under and
 * the day USCIS received it (the checker's reading of USCIS's case status page, or USCIS's API).
 *
 * - A receipt on the wrong form's step: on the person's own road (`correct`), it moves to its form's step when that step
 *   is free, and the person can put it back (`keepForm`); otherwise, or on a case kept for someone else, it's flagged.
 * - The received day fills the step's filing and receipt dates when they're empty. A date that differs is corrected on
 *   the person's own road (the old one kept to put back with `keepDate`) and flagged elsewhere.
 *
 * Pure: the caller reads the case and applies the patch (convex/lib/receiptReconcileStore.ts).
 */
import { CASE_RECEIPT_FIELDS, WORK_VISA_RECEIPT_FIELDS, type CaseReceiptField } from "./caseReceipts";
import { I485J_RECEIPT_FIELD, i485jReceiptsOpen } from "./i485jReceipts";
import { I539_FORM, I539_RECEIPT_FIELD } from "./i539";
import { ownRoadOfReceiptField, ownRoadOfUscisForm } from "./roadNumbers";

/** The petitions a job road can rest on, each kept in the I-140's slot. */
export const PETITION_FORMS: ReadonlySet<string> = new Set(["I-140", "I-360", "I-526", "I-526E"]);
import { watchableReceipt } from "./uscisWatch";

/**
 * Each receipt field's own dates: the receipt date (when the form has one) and the filing date (when the case keeps
 * one). An I-485J keeps neither: it can be filed after its I-485, so its day never dates the I-485.
 */
export const RECEIPT_DATE_FIELDS: Record<CaseReceiptField, { receipt?: string; filed?: string }> = {
  i130ReceiptNumber: { receipt: "i130ReceiptDate", filed: "i130FilingDate" },
  i140ReceiptNumber: { receipt: "i140ReceiptDate", filed: "i140FilingDate" },
  i485ReceiptNumber: { receipt: "i485ReceiptDate", filed: "i485FilingDate" },
  i485jReceiptNumber: {},
  eadReceiptNumber: { filed: "eadFilingDate" },
  apReceiptNumber: { filed: "apFilingDate" },
  i821ReceiptNumber: { filed: "i821FilingDate" },
  i821dReceiptNumber: { filed: "i821dFilingDate" },
  n400ReceiptNumber: { filed: "n400FilingDate" },
  o1ReceiptNumber: { filed: "o1FilingDate" },
  optReceiptNumber: { filed: "optFilingDate" },
  i751ReceiptNumber: { filed: "i751FilingDate" },
  otherReceiptNumber: { filed: "otherFilingDate" },
  h4ReceiptNumber: { filed: "h4FilingDate" },
  k1ReceiptNumber: { filed: "k1FilingDate" },
  i730ReceiptNumber: { filed: "i730FilingDate" },
  i539ReceiptNumber: { filed: "i539FilingDate" },
  h1bReceiptNumber: { filed: "h1bFilingDate" },
  h2ReceiptNumber: { filed: "h2PetitionFilingDate" },
};

/** What USCIS's record says about one receipt. */
export interface ReceiptFact {
  receipt: string;
  /** The form USCIS files it under ("I-485"), when known. */
  form: string | null;
  /** USCIS's newest status title. */
  status: string | null;
  /** The day USCIS's own words give for receiving it ("YYYY-MM-DD"), when known. */
  receivedOn: string | null;
  checkedAt: number;
}

/** What the app last checked about the receipt in one field, and what the person chose to keep. */
export interface ReceiptCheck {
  receipt: string;
  checkedAt: number;
  form?: string;
  status?: string;
  receivedOn?: string;
  /** USCIS files it under another form, and it stayed where it was (flagged). */
  wrongForm?: string;
  /** It was moved here from another form's step; `keepForm` on its old field puts it back. */
  movedFrom?: string;
  /** A date that was corrected to USCIS's, with what it said before, to put back. */
  changed?: { field: string; from: string; to: string }[];
  /** A date that differs from USCIS's, left as typed on a case kept for someone else. */
  differs?: { field: string; typed: string }[];
  /** The person kept the receipt on this step though USCIS files it under another form. */
  keepForm?: boolean;
  /** The person kept this date though USCIS's record gives another. */
  keepDate?: string;
}

export type ReceiptChecks = Partial<Record<CaseReceiptField, ReceiptCheck>>;

export interface Notice {
  title: string;
  message: string;
}

export interface Reconciled {
  /** Fields to write on the case (a value of undefined clears the field); empty when nothing changes. */
  patch: Record<string, unknown>;
  notices: Notice[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "November 20, 2026". */
export function longDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

type CaseLike = Record<string, unknown> & { receiptChecks?: ReceiptChecks };

/**
 * Hold one receipt's USCIS record against a case. `correct`: the person's own road, where a mismatch is fixed.
 * `i485jOpen`: whether a case may keep an I-485J receipt (./i485jReceipts.ts); while it can't, a receipt USCIS files as
 * an I-485J is flagged where it is, never moved into that field.
 */
export function reconcileCase(c: CaseLike, fact: ReceiptFact, opts: { correct: boolean; i485jOpen?: boolean }): Reconciled {
  const i485jOpen = opts.i485jOpen ?? i485jReceiptsOpen();
  const receipt = watchableReceipt(fact.receipt);
  const empty: Reconciled = { patch: {}, notices: [] };
  if (!receipt) return empty;
  const receivedOn = fact.receivedOn && DAY.test(fact.receivedOn) ? fact.receivedOn : null;
  const checks: ReceiptChecks = { ...(c.receiptChecks ?? {}) };
  const patch: Record<string, unknown> = {};
  const notices: Notice[] = [];
  const valueOf = (key: string): unknown => (key in patch ? patch[key] : c[key]);

  for (const { field, form } of CASE_RECEIPT_FIELDS) {
    const raw = c[field];
    if (typeof raw !== "string" || watchableReceipt(raw) !== receipt) continue;
    const prior = checks[field]?.receipt === receipt ? checks[field] : undefined;
    let at: CaseReceiptField = field;
    let atForm = form;
    const check: ReceiptCheck = {
      receipt,
      checkedAt: fact.checkedAt,
      ...(fact.form ? { form: fact.form } : {}),
      ...(fact.status ? { status: fact.status } : {}),
      ...(receivedOn ? { receivedOn } : {}),
      ...(prior?.keepForm ? { keepForm: true } : {}),
      ...(prior?.keepDate ? { keepDate: prior.keepDate } : {}),
      ...(prior?.movedFrom ? { movedFrom: prior.movedFrom } : {}),
    };

    // The petition's slot holds whichever petition the road rests on: an I-140, an I-360 or an I-526 (I-526E).
    const petitionSlot = field === "i140ReceiptNumber" && !!fact.form && PETITION_FORMS.has(fact.form);
    if (fact.form && fact.form !== form && !prior?.keepForm && !petitionSlot) {
      // A receipt never crosses between a TPS road's I-821, a DACA road's I-821D, a naturalization road's N-400, an O-1
      // road's I-129, an OPT road's I-765 and a green card road's forms (OWN_ROAD_FORM): it's flagged where it is. The field it sits in names
      // its road, and USCIS's form name the road that alone files it.
      // An H-1B or H-2 case's petition stays put the same way: that case has no green card step to move it to.
      // Nor does an I-539's, which is no step of any road and is kept only while its switch is on (./i539.ts).
      const crossRoad =
        field === I539_RECEIPT_FIELD ||
        fact.form === I539_FORM ||
        WORK_VISA_RECEIPT_FIELDS.has(field) || ownRoadOfReceiptField(field) !== ownRoadOfUscisForm(fact.form);
      const target = crossRoad
        ? undefined
        : CASE_RECEIPT_FIELDS.find((f) => f.form === fact.form && (i485jOpen || f.field !== I485J_RECEIPT_FIELD));
      const there = target ? valueOf(target.field) : undefined;
      const free = !!target && (typeof there !== "string" || there.trim() === "" || watchableReceipt(there) === receipt);
      if (opts.correct && target && free) {
        patch[target.field] = receipt;
        patch[field] = undefined;
        delete checks[field];
        at = target.field;
        atForm = target.form;
        check.movedFrom = form;
        notices.push({
          title: `Receipt moved to your ${fact.form}`,
          message: `USCIS's records show receipt ${receipt} is for Form ${fact.form}, so it's now on your ${fact.form} step instead of the ${form}. If your receipt notice says ${form}, open your case and put it back.`,
        });
      } else {
        check.wrongForm = fact.form;
        notices.push({
          title: "Check this receipt number",
          message: `USCIS's records show receipt ${receipt} is for Form ${fact.form}, not the ${form}. Check the number against your receipt notice.`,
        });
      }
    }

    // The received day belongs to the step USCIS files the receipt under: dated only once it sits there.
    if (receivedOn && fact.form === atForm) {
      const keys = RECEIPT_DATE_FIELDS[at];
      const filled: string[] = [];
      for (const key of [keys.receipt, keys.filed]) {
        if (!key) continue;
        const typed = valueOf(key);
        if (typeof typed !== "string" || typed === "") {
          patch[key] = receivedOn;
          filled.push(key);
        } else if (typed !== receivedOn && prior?.keepDate !== typed) {
          if (opts.correct) {
            patch[key] = receivedOn;
            const corrected = (check.changed ?? []).length > 0;
            check.changed = [...(check.changed ?? []), { field: key, from: typed, to: receivedOn }];
            if (!corrected) notices.push({
              title: `${atForm} date corrected`,
              message: `Your ${atForm} said ${longDay(typed)}, and USCIS's records say it received the case on ${longDay(receivedOn)}, so it now says ${longDay(receivedOn)}. If your notice says otherwise, open your case and keep yours.`,
            });
          } else {
            check.differs = [...(check.differs ?? []), { field: key, typed }];
          }
        }
      }
      if (filled.length > 0) {
        notices.push({
          title: `${atForm} dates filled in`,
          message: `USCIS's records say it received your ${atForm} on ${longDay(receivedOn)}, so that's now its ${filled.length > 1 ? "filing and receipt date" : key(filled[0]!)}.`,
        });
      }
    }
    checks[at] = check;
  }

  const before = JSON.stringify(c.receiptChecks ?? {});
  if (JSON.stringify(checks) !== before) patch.receiptChecks = checks;
  return Object.keys(patch).length > 0 ? { patch, notices } : empty;
}

function key(field: string): string {
  return field.endsWith("ReceiptDate") ? "receipt date" : "filing date";
}
