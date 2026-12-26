/**
 * An I-751 or an N-400 shared on its own: the days it may hold, the order they go in, and what a public row says. The
 * save rules are `validateTimeline`'s (./communityTimeline.ts), which reads these.
 *
 * PRIVACY. Each day has a field of its own, so no green card list, count, office page or export can read one. A row
 * gives days from filing, never a date, a month or a country, and its USCIS office only as AFTER_CARD_OFFICE_OPEN says. A
 * step waits until it would be past even had the filing been its month's last day (`countable`), the rule every listed timeline
 * follows. No name, A-number, case or receipt number is asked for, and a save keeps none that's sent.
 */

import { USCIS_OFFICES } from "../../src/lib/uscisOffices";
import { countable } from "./months";
import { daysBetweenOrNull, easternDay } from "./time";

/**
 * Whether an I-751 or an N-400 can be shared on its own. On only while the Privacy Policy's "Timelines You Share" says
 * so: its line there prints with this switch (policy-covers-switches.test.ts). While off, the form offers neither, the
 * HTTP layer drops the fields, every save refuses both categories, no list or export holds one, and no page shows one.
 */
export const AFTER_CARD_TIMELINES_OPEN = true as boolean;

/**
 * Whether a listed row may name its USCIS office, once AFTER_CARD_OFFICE_NAMED_AT people's listed timelines of that form
 * name it. Opens with the Privacy Policy's sentence that says so (policy-covers-switches.test.ts). The form told anyone who
 * saved before that the list doesn't show the office, so the switch isn't enough: the timeline needs `officeOnRow` too,
 * which only a save from a form that says the new words writes, and any later save without it takes away.
 */
export const AFTER_CARD_OFFICE_OPEN = true as boolean;
export const AFTER_CARD_OFFICE_NAMED_AT = 5;

/** Whether a save from this form was told its office can join the row. `open` is AFTER_CARD_OFFICE_OPEN as the caller imported it. */
export const tellsAfterCardOffice = (t: { category?: string | null; afterOffice?: string | null }, open: boolean = AFTER_CARD_OFFICE_OPEN): boolean =>
  open && isAfterCard(t.category) && Boolean(t.afterOffice);

/** The two forms, each a group of its own: `id` is both the category a timeline stores and its basis. */
export const AFTER_CARD_FORMS = [
  { id: "i751", form: "I-751", label: "Form I-751", what: "remove the conditions on a green card" },
  { id: "n400", form: "N-400", label: "Form N-400", what: "become a US citizen" },
] as const;
export type AfterCardId = (typeof AFTER_CARD_FORMS)[number]["id"];

export const isAfterCard = (id: string | null | undefined): id is AfterCardId => AFTER_CARD_FORMS.some((f) => f.id === id);

/**
 * The days, in the order a case meets them. `after` names the days each can't come before: the case form's own rules
 * (V-N400-02 to V-N400-04, V-I751-02 and V-I751-03), and a decision never before the interview it follows. Fingerprints
 * can be taken again after an interview, so those two aren't held to an order.
 */
export const AFTER_CARD_DATES = [
  { id: "afterFiledOn", label: "Filed", short: "Filed", after: [] },
  { id: "afterBiometricsOn", label: "Biometrics taken", short: "Biometrics", after: ["afterFiledOn"] },
  { id: "afterInterviewOn", label: "Interview held", short: "Interview", after: ["afterFiledOn"] },
  { id: "afterApprovedOn", label: "Approved", short: "Approved", after: ["afterFiledOn", "afterInterviewOn"] },
  { id: "afterDeniedOn", label: "Denied", short: "Denied", after: ["afterFiledOn", "afterInterviewOn"] },
  { id: "afterOathOn", label: "Oath of citizenship", short: "Oath", after: ["afterFiledOn", "afterInterviewOn", "afterApprovedOn"], only: "n400" },
] as const satisfies readonly { id: string; label: string; short: string; after: readonly string[]; only?: AfterCardId }[];
export type AfterCardDateId = (typeof AFTER_CARD_DATES)[number]["id"];

/** The days one form has: the oath belongs to an N-400. */
export const afterCardDates = (form: AfterCardId) => AFTER_CARD_DATES.filter((d) => !("only" in d) || d.only === form);

/** Every field such a timeline has beside its category. */
export const AFTER_CARD_FIELDS = [...AFTER_CARD_DATES.map((d) => d.id), "afterOffice"] as const;
export type AfterCardField = AfterCardDateId | "afterOffice";

/** The USCIS offices it can name, by USCIS's own code. */
export const AFTER_CARD_OFFICES: readonly { id: string }[] = USCIS_OFFICES.map((o) => ({ id: o.code }));

export type AfterCardDays = Partial<Record<AfterCardDateId, string>>;

/** Why the days can't stand together: one before a day it follows, or a denial beside an approval or an oath. Null when they can. */
export function afterCardProblem(t: AfterCardDays): { field: AfterCardDateId; message: string } | null {
  for (const d of AFTER_CARD_DATES) {
    const on = t[d.id];
    if (on === undefined) continue;
    for (const id of d.after) {
      const earlier = t[id];
      if (earlier !== undefined && on < earlier) {
        const before = AFTER_CARD_DATES.find((x) => x.id === id)!.label;
        return { field: d.id, message: `These two dates are out of order: "${d.label}" is before "${before}".` };
      }
    }
  }
  if (t.afterDeniedOn !== undefined && (t.afterApprovedOn !== undefined || t.afterOathOn !== undefined)) {
    return { field: "afterDeniedOn", message: "Give the day it was approved or the day it was denied, not both." };
  }
  return null;
}

/** One listed row: the days from filing to each step that shows, in the order a case meets them, and its office's code once enough people's rows name it. */
export interface AfterCardRow {
  steps: { id: AfterCardDateId; day: number }[];
  office?: string;
}

/**
 * A listed timeline as its row may be drawn on `today` (an Eastern day), or null when nothing on it may show yet.
 * `showOffice`: the caller has checked that enough people's listed timelines name its office.
 */
export function toAfterCardRow(t: AfterCardDays & { category?: string; afterOffice?: string }, today: string = easternDay(), showOffice = false): AfterCardRow | null {
  const filed = t.afterFiledOn;
  if (!isAfterCard(t.category) || !filed || !countable(filed, filed, today)) return null;
  const steps = afterCardDates(t.category).flatMap(({ id }) => {
    const on = t[id];
    if (id === "afterFiledOn" || !on || !countable(filed, on, today)) return [];
    const day = daysBetweenOrNull(filed, on);
    return day !== null && day >= 0 ? [{ id, day }] : [];
  });
  return steps.length > 0 ? { steps, ...(showOffice && t.afterOffice ? { office: t.afterOffice } : {}) } : null;
}

/**
 * The rows as a list sends them: the furthest along first, and among those the quickest. Only by what a row says, so the
 * order tells nobody when one was filed or saved.
 */
export function inAfterCardOrder(rows: readonly AfterCardRow[]): AfterCardRow[] {
  const dayOf = (row: AfterCardRow, id: AfterCardDateId) => row.steps.find((s) => s.id === id)?.day ?? Number.MAX_SAFE_INTEGER;
  return [...rows].sort((a, b) => FURTHEST_FIRST.map((id) => dayOf(a, id) - dayOf(b, id)).find((x) => x !== 0) ?? (a.office ?? "").localeCompare(b.office ?? ""));
}
const FURTHEST_FIRST: readonly AfterCardDateId[] = ["afterOathOn", "afterApprovedOn", "afterDeniedOn", "afterInterviewOn", "afterBiometricsOn"];
