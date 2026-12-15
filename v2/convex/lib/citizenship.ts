/**
 * The person's country of citizenship, kept on their own case as a two-letter country code (ISO 3166-1), used only for
 * the travel caution on a case through a consulate (src/lib/travelBan.ts): a presidential proclamation restricts visas
 * by nationality, so a citizenship the case holds is read before the country of birth. It never names the visa
 * bulletin line: chargeability stays the country of birth or the country the case is charged to (perm/greenCard.ts
 * chargeabilityOf).
 *
 * Closed until the Privacy Policy names it: the switch is the Convex env var CITIZENSHIP_OPEN, set with
 * `npx convex env set CITIZENSHIP_OPEN on`; anything but "on" is off. While off, every save refuses it
 * (convex/cases.ts) and the pages ask citizenship.isOpen before offering it. It's personal-only (perm/greenCard.ts
 * PERSONAL_ONLY_FIELDS): never read by the assistant, a firm's client view or a public figure.
 *
 * @module
 */

/** The one field, as the case keeps it. */
export const CITIZENSHIP_FIELDS = ["citizenshipCountry"] as const;
export type CitizenshipField = (typeof CITIZENSHIP_FIELDS)[number];

/** What the field is called wherever a person reads it. */
export const CITIZENSHIP_LABEL = "Country of citizenship";

/** What a save that sends it is told while the switch is off. */
export const CITIZENSHIP_CLOSED = "Your country of citizenship can't be kept yet.";

/** Whether this deployment keeps it: only "on" opens it. Read from its env var, server side. */
export function citizenshipOpen(): boolean {
  return process.env.CITIZENSHIP_OPEN === "on";
}

/**
 * Why a save can't keep what it sends, or null: a new value while the switch is off. A clear (null or an empty string),
 * an absent field, or the value the case already holds (`kept`) is always taken, so a save that leaves it alone never
 * fails on it: the case form sends every field it loaded back with each save.
 */
export function citizenshipRefused(
  sent: Partial<Record<CitizenshipField, unknown>>,
  open: boolean,
  kept: Partial<Record<CitizenshipField, string | undefined>> = {},
): string | null {
  if (open) return null;
  const added = CITIZENSHIP_FIELDS.some((f) => typeof sent[f] === "string" && sent[f] !== "" && sent[f] !== kept[f]);
  return added ? CITIZENSHIP_CLOSED : null;
}

/** The field when a case or a save holds a value in it, and nothing else. */
export function citizenshipOf(c: Partial<Record<CitizenshipField, string | null | undefined>>): Partial<Record<CitizenshipField, string>> {
  const out: Partial<Record<CitizenshipField, string>> = {};
  for (const f of CITIZENSHIP_FIELDS) {
    const value = c[f];
    if (value) out[f] = value;
  }
  return out;
}
