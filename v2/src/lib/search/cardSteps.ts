/**
 * Where a green card or work permit card is, from the status USCIS prints for its receipt, as the search's ticks. Each
 * step is a few of USCIS's own titles (src/lib/uscis/statusGroups.ts), held in capitals as a picked status is. With
 * "Status last moved", a step answers which cards were made, mailed or delivered in a span of days.
 */
import type { SearchQuery } from "./query";

export const CARD_STEPS = [
  { key: "made", label: "Card made", titles: ["CARD IS BEING PRODUCED", "CARD WAS PRODUCED", "NEW CARD IS BEING PRODUCED"] },
  { key: "mailed", label: "Card mailed", titles: ["CARD WAS MAILED TO ME", "CARD WAS PICKED UP BY THE UNITED STATES POSTAL SERVICE"] },
  { key: "delivered", label: "Card delivered", titles: ["CARD WAS DELIVERED TO ME BY THE POST OFFICE"] },
  {
    key: "back",
    label: "Card came back to USCIS",
    titles: [
      "CARD IS BEING RETURNED TO USCIS BY POST OFFICE",
      "CARD WAS DETERMINED AS UNDELIVERABLE BY THE POST OFFICE",
      "CARD WAS RETURNED TO USCIS",
    ],
  },
] as const satisfies readonly { key: string; label: string; titles: readonly string[] }[];
export type CardStep = (typeof CARD_STEPS)[number];

export const cardStepPicked = (statuses: readonly string[], step: CardStep): boolean => step.titles.every((t) => statuses.includes(t));

/** The search with a step's titles picked or dropped. Picking one asks for USCIS's receipts: no DOL case holds them. */
export function withCardStep(q: Pick<SearchQuery, "statuses" | "programs">, step: CardStep): Pick<SearchQuery, "statuses" | "programs"> {
  const rest = q.statuses.filter((s) => !(step.titles as readonly string[]).includes(s));
  if (cardStepPicked(q.statuses, step)) return { statuses: rest, programs: q.programs };
  return { statuses: [...rest, ...step.titles], programs: q.programs.includes("uscis") ? q.programs : [...q.programs, "uscis"] };
}
