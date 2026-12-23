/**
 * An immigrant visa refused at the consulate: the day and the ground of the law. A 221(g) isn't one of these, because
 * the case already keeps the day it began (`consularAdminProcessingDate`).
 *
 * Closed until the Privacy Policy names them: the switch is the Convex env var VISA_REFUSAL_OPEN, set with
 * `npx convex env set VISA_REFUSAL_OPEN on`; anything but "on" is off. While off, every save refuses a new one
 * (convex/cases.ts) and the pages, which ask myRoad.visaRefusalOpen, offer neither.
 *
 * Personal-only (PERSONAL_ONLY_FIELDS, perm/greenCard.ts): never read by the assistant, a firm's client view, a calendar or
 * a public figure.
 *
 * THE RULE is 22 CFR 42.81(e) (read December 23 2026): "If a visa is refused, and the applicant within one year from the
 * date of refusal adduces further evidence tending to overcome the ground of ineligibility on which the refusal was based,
 * the case shall be reconsidered. In such circumstance, an additional application fee shall not be required."
 */
import { isValidISODate } from "./dateValidation";

/**
 * The grounds of INA 212(a) an immigrant visa is most often refused on, each by its section, as State's yearly table prints
 * it. `waiver`: the law lets the government waive it for some people (INA 212(a)(9)(B)(v), 212(i), 212(h)).
 */
export const VISA_REFUSAL_GROUNDS = [
  { value: "public-charge", label: "Public charge, 212(a)(4)", waiver: false },
  { value: "unlawful-presence", label: "Unlawful presence, 212(a)(9)(B)", waiver: true },
  { value: "misrepresentation", label: "Fraud or misrepresentation, 212(a)(6)(C)", waiver: true },
  { value: "criminal", label: "A crime, 212(a)(2)", waiver: true },
  { value: "labor", label: "Labor certification, 212(a)(5)(A)", waiver: false },
  { value: "other", label: "Another ground", waiver: false },
] as const;

export const VISA_REFUSAL_FIELDS = ["visaRefusalDate", "visaRefusalGround"] as const;
export type VisaRefusalField = (typeof VISA_REFUSAL_FIELDS)[number];

export const VISA_REFUSAL_LABELS: Record<VisaRefusalField, string> = {
  visaRefusalDate: "Visa refused",
  visaRefusalGround: "Ground of the refusal",
};

export const VISA_REFUSAL_CLOSED = "A visa refusal and its ground can't be kept yet.";
const NO_VISA = "Only a green card case holds an immigrant visa's refusal.";

/** Whether this deployment keeps them: only "on" opens it. Read from its env var, server side. */
export function visaRefusalOpen(): boolean {
  return process.env.VISA_REFUSAL_OPEN === "on";
}

export type VisaRefusalFacts = Partial<Record<VisaRefusalField, string | null | undefined>> & { visaIssuedDate?: string | null };

const groundOf = (value: unknown) => VISA_REFUSAL_GROUNDS.find((g) => g.value === value) ?? null;
export const refusalGroundLabel = (value: unknown): string | null => groundOf(value)?.label ?? null;
export const refusalGroundWaivable = (value: unknown): boolean => groundOf(value)?.waiver ?? false;

/** Why a save can't keep what it sends, or null. A clear, an absent field and what the case already holds are taken. */
export function visaRefusalRefused(sent: VisaRefusalFacts, open: boolean, greenCard: boolean, kept: VisaRefusalFacts = {}): string | null {
  if (!VISA_REFUSAL_FIELDS.some((f) => !!sent[f] && sent[f] !== kept[f])) return null;
  return !open ? VISA_REFUSAL_CLOSED : greenCard ? null : NO_VISA;
}

/** What's wrong with them as a save leaves them: the field to say it at, and the sentence. */
export function visaRefusalProblems(c: VisaRefusalFacts, today: string): { field: string; message: string }[] {
  const out: { field: string; message: string }[] = [];
  if (c.visaRefusalGround && !groundOf(c.visaRefusalGround)) out.push({ field: "visa_refusal_ground", message: "Pick the ground of the refusal from the list" });
  if (c.visaRefusalGround && !c.visaRefusalDate) out.push({ field: "visa_refusal_date", message: "Add the day the visa was refused too" });
  if (c.visaRefusalDate) {
    if (!isValidISODate(c.visaRefusalDate)) out.push({ field: "visa_refusal_date", message: "This needs a real day (YYYY-MM-DD)" });
    else if (c.visaRefusalDate > today) out.push({ field: "visa_refusal_date", message: "This day hasn't come yet" });
  }
  return out;
}

/** The two when a new case holds them, and nothing else. */
export function visaRefusalOf(c: VisaRefusalFacts): Partial<Record<VisaRefusalField, string>> {
  const out: Partial<Record<VisaRefusalField, string>> = {};
  for (const f of VISA_REFUSAL_FIELDS) if (c[f]) out[f] = c[f];
  return out;
}

/** The day of a refusal no visa has followed, or null. */
export function standingVisaRefusal(c: VisaRefusalFacts): string | null {
  const on = c.visaRefusalDate;
  return on && isValidISODate(on) && !(c.visaIssuedDate && c.visaIssuedDate >= on) ? on : null;
}

/**
 * The last day new evidence makes the consulate reconsider a refusal with no new fee: the same day a year on, and
 * February 28 for a refusal on a February 29, the earlier of the two readings.
 */
export function reconsiderBy(refusedOn: string): string {
  const day = refusedOn.slice(5) === "02-29" ? "02-28" : refusedOn.slice(5);
  return `${Number(refusedOn.slice(0, 4)) + 1}-${day}`;
}
