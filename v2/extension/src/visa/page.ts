/**
 * State's visa status result page (CEAC), as the person looking at it sees it. Only four labels are read, by the end of
 * their ids: the status, the day the case was created, the day it was last updated, and the case number. Never a form
 * field, a name, or the message under the status. A page with no status on it (the form, its picture code) reads as null.
 *
 * Nothing here asks State's site for anything.
 */
import { isNvcCaseNumber } from "../../../convex/lib/nvcNumber";
import { readVisaStatus, readVisaStatusDay } from "../../../convex/lib/visaStatus";

export interface VisaRead {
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

export function readVisaPage(doc: ParentNode): VisaRead | null {
  const status = readVisaStatus(label(doc, "lblStatus"));
  if (!status) return null;
  const statedOn = readVisaStatusDay(label(doc, "lblStatusDate"));
  const createdOn = readVisaStatusDay(label(doc, "lblSubmitDate"));
  const caseNumber = label(doc, "lblCaseNo").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return {
    status,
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
    ...(typeof o.statedOn === "string" ? { statedOn: o.statedOn } : {}),
    ...(typeof o.createdOn === "string" ? { createdOn: o.createdOn } : {}),
    ...(typeof o.caseNumber === "string" ? { caseNumber: o.caseNumber } : {}),
  };
}
