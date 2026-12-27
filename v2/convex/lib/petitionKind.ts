/**
 * Which kind of petition an EB-4's I-360 or an H-1B's I-129 is, kept only to show USCIS's own posted time for that kind:
 * USCIS posts each on a row of its own, and a case that doesn't say which can be shown a range at best.
 *
 * Closed until the Privacy Policy names it: the switch is the Convex env var PETITION_KIND_OPEN, set with
 * `npx convex env set PETITION_KIND_OPEN on`; anything but "on" is off. While off, every save refuses a new one
 * (convex/cases.ts) and the pages, which ask myRoad.petitionKindOpen, don't offer it.
 *
 * Personal-only (PERSONAL_ONLY_FIELDS, perm/greenCard.ts): never read by the assistant, a firm's client view or a public
 * figure. A kind can say a person was abused or abandoned as a child, or worked for the US government in a war, so it
 * stays on the case's own pages: no email reads it (digestRoads.ts), and neither does the day a person can ask USCIS
 * about the case (src/lib/caseInquiry.ts), which is another use than showing the posted time.
 *
 * A self-petition under the Violence Against Women Act is on the I-360 too and has its own posted row, but it's a family
 * petition, never an EB-4, so no EB-4 case is offered it.
 *
 * @module
 */
import type { EbCategory } from "./perm/greenCard";

/** `subtype` is USCIS's code for the row; `posted` is who the row covers, in a sentence. */
export const PETITION_KINDS = [
  { value: "h1b-change", of: "h1b", label: "Change of status", form: "I-129", subtype: "137-H1B2", posted: "H-1B petitions for a change of status in the US" },
  { value: "h1b-extension", of: "h1b", label: "Extension of stay", form: "I-129", subtype: "137-H1B3", posted: "H-1B petitions for an extension of stay in the US" },
  { value: "h1b-abroad", of: "h1b", label: "Visa issued abroad", form: "I-129", subtype: "137-H1B1", posted: "H-1B petitions with the visa issued abroad" },
  { value: "eb4-religious", of: "eb4", label: "Religious worker", form: "I-360", subtype: "135D-RW", posted: "religious workers' I-360s" },
  // USCIS posts no row for juveniles alone, so theirs is the one for every special immigrant without a row.
  { value: "eb4-juvenile", of: "eb4", label: "Special immigrant juvenile", form: "I-360", subtype: "135B", posted: "I-360s from “all other special immigrants”", note: "USCIS posts no time for juveniles alone." },
  { value: "eb4-afghan-iraqi", of: "eb4", label: "Afghan or Iraqi who worked for the US government", form: "I-360", subtype: "135E", posted: "I-360s from Afghans and Iraqis who worked for the US government" },
  { value: "eb4-other", of: "eb4", label: "Another special immigrant", form: "I-360", subtype: "135B", posted: "I-360s from “all other special immigrants”" },
] as const;

export type PetitionKind = (typeof PETITION_KINDS)[number];
export const kindNote = (k: PetitionKind): string | null => ("note" in k ? k.note : null);
type KindOf = PetitionKind["of"];

export const PETITION_KIND_FIELDS = ["petitionKind"] as const;
export const PETITION_KIND_LABEL = "Kind of petition";
/** The hint under the question, by which case asks it. */
export const PETITION_KIND_HINTS: Record<KindOf, string> = {
  h1b: "USCIS posts a time for each. A new employer's petition that asks to extend the stay in the US is an extension.",
  eb4: "USCIS posts its I-360 times by the kind of special immigrant.",
};

export const PETITION_KIND_CLOSED = "The kind of petition can't be kept yet.";
const NOT_LISTED = "Pick the kind of petition from the list.";
const WRONG_CASE = "Only an EB-4 or H-1B case holds the kind of petition.";

/** Whether this deployment keeps it: only "on" opens it. Read from its env var, server side. */
export function petitionKindOpen(): boolean {
  return process.env.PETITION_KIND_OPEN === "on";
}

/** The case facts that say which list a case picks from. */
export interface PetitionKindCase {
  caseType?: string | null;
  caseBasis?: string | null;
  ebCategory?: EbCategory | string | null;
}
interface Held {
  petitionKind?: string | null;
}

/** Which list a case picks its kind from; null for a case that has none. */
export function petitionKindsFor(c: PetitionKindCase): KindOf | null {
  if (c.caseType === "h1b") return "h1b";
  if (c.caseType && c.caseType !== "green-card") return null;
  return c.ebCategory === "EB-4" && (!c.caseBasis || c.caseBasis === "employment") ? "eb4" : null;
}

/** The choices a case is offered, as every picker takes them. */
export const petitionKindChoices = (of: KindOf): { value: string; label: string }[] =>
  PETITION_KINDS.filter((k) => k.of === of).map(({ value, label }) => ({ value, label }));

/** The kind a case holds, while it's still one of its own: a case moved to another category reads as having none. */
export function petitionKindOf(c: PetitionKindCase & Held): PetitionKind | null {
  const of = petitionKindsFor(c);
  return of ? PETITION_KINDS.find((k) => k.value === c.petitionKind && k.of === of) ?? null : null;
}

/**
 * Whether the window a case showed for its petition was read from its kind: USCIS posts an I-360's time by kind alone.
 * Showing it is the kind's one use, so no such window is kept to be scored (convex/estimateRecords.ts) or counted in the
 * public totals (estimateTotals.ts).
 */
export const datedByKind = (shown: { step: string; basis: string }, c: PetitionKindCase): boolean =>
  shown.step === "i140" && shown.basis === "posted" && petitionKindsFor(c) === "eb4";

/** Why a save can't keep the kind it sends, or null. A clear, an absent field and what the case already holds are taken. */
export function petitionKindRefused(sent: Held, open: boolean, c: PetitionKindCase, kept: Held = {}): string | null {
  const value = sent.petitionKind;
  if (!value || value === kept.petitionKind) return null;
  if (!open) return PETITION_KIND_CLOSED;
  if (!petitionKindsFor(c)) return WRONG_CASE;
  return petitionKindOf({ ...c, petitionKind: value }) ? null : NOT_LISTED;
}

/** The kind when a new case holds one, and nothing else. */
export function petitionKindKept(c: Held): { petitionKind?: string } {
  return c.petitionKind ? { petitionKind: c.petitionKind } : {};
}
