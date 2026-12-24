/**
 * State's visa status result page (CEAC), as the person looking at it sees it. Only four labels are read, by the end of
 * their ids: the status, the day the case was created, the day it was last updated, and the case number. Never a form
 * field, a name, or the message under the status. A page with no status on it (the form, its picture code) reads as null.
 *
 * Nothing here asks State's site for anything.
 */
import { isNvcCaseNumber } from "../../../convex/lib/nvcNumber";
import type { VisaPageNote } from "../../../convex/lib/visaLooks";
import { readVisaStatus, readVisaStatusDay } from "../../../convex/lib/visaStatus";

export interface VisaRead {
  /** Which of State's two status forms it came from, when the page says. */
  kind?: "iv" | "niv";
  /** One of ours (convex/lib/visaStatus.ts), never the page's own text. */
  status: string;
  statedOn?: string;
  createdOn?: string;
  /** Only a number in the National Visa Center's shape, to find the saved case that holds it. */
  caseNumber?: string;
}

/** The label's text, wherever the page's framework put it; one holding a form field isn't a label. */
function label(doc: ParentNode, end: string): string {
  const found = Array.from(doc.querySelectorAll(`span[id$="${end}"]`)).find((n) => !n.querySelector("input, select, textarea"));
  return (found?.textContent ?? "").replace(/\s+/g, " ").trim();
}

/** An immigrant or K visa's number is NVC's; a DS-160's starts AA. With neither, the address says which form it is. */
function kindOf(number: string, search: string): VisaRead["kind"] {
  if (isNvcCaseNumber(number)) return "iv";
  if (/^AA[A-Z0-9]{8}$/.test(number)) return "niv";
  const app = /[?&]app=(iv|niv)(?:&|$)/i.exec(search)?.[1]?.toLowerCase();
  return app === "iv" || app === "niv" ? app : undefined;
}

/** A result is on the page with no status where it used to be: one of its other labels, or a day as State writes it. */
function resultWithoutStatus(doc: ParentNode): boolean {
  if (["lblCaseNo", "lblSubmitDate", "lblStatusDate"].some((end) => label(doc, end) !== "")) return true;
  return Array.from(doc.querySelectorAll('span[id*="ApplicationStatusView"]')).some((n) => readVisaStatusDay(n.textContent) !== null);
}

export const isVisaPageNote = (v: unknown): v is VisaPageNote => v === "unknown-status" || v === "layout";

/** The read, or which way it's a result we can't read (visaLooks.ts VISA_PAGE_NOTES), whose words go nowhere, or null. */
export function readVisaPage(doc: ParentNode, search = ""): VisaRead | VisaPageNote | null {
  const said = label(doc, "lblStatus");
  if (!said) return resultWithoutStatus(doc) ? "layout" : null;
  const status = readVisaStatus(said);
  if (!status) return label(doc, "lblCaseNo") ? "unknown-status" : null;
  const statedOn = readVisaStatusDay(label(doc, "lblStatusDate"));
  const createdOn = readVisaStatusDay(label(doc, "lblSubmitDate"));
  const caseNumber = label(doc, "lblCaseNo").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const kind = kindOf(caseNumber, search);
  return {
    status,
    ...(kind ? { kind } : {}),
    ...(statedOn ? { statedOn } : {}),
    ...(createdOn ? { createdOn } : {}),
    ...(isNvcCaseNumber(caseNumber) ? { caseNumber } : {}),
  };
}

/** A read from a message or this browser's memory, field by field; anything else is dropped. */
export function asVisaRead(v: unknown): VisaRead | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const short = (x: unknown) => x === undefined || (typeof x === "string" && x.length <= 40);
  if (typeof o.status !== "string" || o.status.length > 40 || !short(o.statedOn) || !short(o.createdOn) || !short(o.caseNumber)) return null;
  return {
    status: o.status,
    ...(o.kind === "iv" || o.kind === "niv" ? { kind: o.kind } : {}),
    ...(typeof o.statedOn === "string" ? { statedOn: o.statedOn } : {}),
    ...(typeof o.createdOn === "string" ? { createdOn: o.createdOn } : {}),
    ...(typeof o.caseNumber === "string" ? { caseNumber: o.caseNumber } : {}),
  };
}
