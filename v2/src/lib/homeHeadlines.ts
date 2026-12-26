import { monthYear } from "@convex/lib/months";
import { bulletinMoves } from "@/lib/board";
import type { MoveKind } from "@/lib/bulletinNext";
import type { OfficialHeadline } from "@/lib/db/officialHeadlines";
import type { SampleDayMovesDoc } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import type { BulletinMonth, CountryKey } from "@/lib/perm";

/**
 * The homepage's figures for the two programs `getOfficialHeadlines` has no figure for: the newest visa bulletin's
 * employment dates against the month before, and the USCIS cases our sample saw change status on its newest whole day.
 * Same shape as the agency's headlines, so the band draws every program one way.
 */

/** The employment lines the band counts: EB-1 to EB-3, the bulletin's own codes, for every chargeability it prints. */
const CATEGORIES = ["EB1", "EB2", "EB3"];
const COUNTRIES: CountryKey[] = ["worldwide", "china", "india", "mexico", "philippines"];
const FORWARD: ReadonlySet<MoveKind> = new Set<MoveKind>(["advanced", "opened", "went-current"]);
const BACK: ReadonlySet<MoveKind> = new Set<MoveKind>(["retrogressed", "shut", "retrogressed-from-current"]);

/** The newest bulletin (the list oldest first, as the archive reads): how many employment dates moved, or its month alone. */
export function bulletinHeadline(months: readonly BulletinMonth[]): OfficialHeadline | null {
  const latest = months.at(-1);
  if (!latest) return null;
  const label = monthYear(latest.bulletinMonth);
  if (!label) return null;
  const previous = months.length > 1 ? months.at(-2)! : null;
  const cells = bulletinMoves(latest, previous, CATEGORIES, COUNTRIES).flatMap((r) => r.cells);
  const told = cells.filter((c) => c.kind !== "unknown");
  const base = { when: `${label} bulletin`, href: "/visa-bulletin", kind: "official" as const };
  if (told.length === 0) {
    return { ...base, value: label, label: "The newest visa bulletin", note: `The State Department's visa bulletin for ${label}.` };
  }
  const forward = told.filter((c) => FORWARD.has(c.kind)).length;
  const back = told.filter((c) => BACK.has(c.kind)).length;
  return {
    ...base,
    value:
      forward > 0
        ? `${forward} of ${cells.length} moved forward`
        : back > 0
          ? `${back} of ${cells.length} moved back`
          : `All ${cells.length} held`,
    label: `Employment dates in the ${label} visa bulletin`,
    note:
      `The final action dates for EB-1, EB-2 and EB-3, for China, India, Mexico, the Philippines and everywhere else, ` +
      `against the bulletin before: ${forward} moved forward, ${back} moved back, the rest held.`,
  };
}

/** Every case our sample found with a new status on its newest whole day (USCIS's own day is often a few before): our own count, never the agency's. */
export function dayMovesHeadline(doc: SampleDayMovesDoc | null): OfficialHeadline | null {
  if (!doc || !(doc.total > 0)) return null;
  const day = formatAsOf(doc.day);
  if (!day) return null;
  return {
    value: doc.total.toLocaleString("en-US"),
    label: "USCIS cases with a new status in our sample",
    note: `The cases our check of USCIS's Case Status page found with a new status on ${day}, every block counted. USCIS may have made the change a few days before.`,
    when: day,
    href: "/uscis-decisions",
    kind: "measured",
  };
}
