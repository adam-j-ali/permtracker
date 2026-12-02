/**
 * The seasonal board's programs (/seasonal-cases): all three together, or H-2A, H-2B or CW-1, and the address value
 * that picks one. Its own small module, so the picker in the browser carries only this and never the board's rules
 * (src/lib/seasonalBoard.ts re-exports it).
 */
import type { SeasonalVisa } from "@/lib/seasonalForms";

/** The picker's choices: all three together, or one program. The address carries them as `?program=h-2b`. */
export const SEASONAL_PROGRAMS = ["all", "h-2a", "h-2b", "cw-1"] as const;
export type SeasonalProgram = (typeof SEASONAL_PROGRAMS)[number];

/** Each program's visa, as DOL names it; "all" is the three together. */
export const PROGRAM_VISA: Readonly<Record<Exclude<SeasonalProgram, "all">, SeasonalVisa>> = {
  "h-2a": "H-2A",
  "h-2b": "H-2B",
  "cw-1": "CW-1",
};

/** The program an address value names; anything else, or none, is all three. */
export function programFromParam(v: string | null | undefined): SeasonalProgram {
  const p = (v ?? "").trim().toLowerCase();
  return (SEASONAL_PROGRAMS as readonly string[]).includes(p) ? (p as SeasonalProgram) : "all";
}

/** A program in words: "H-2A", or "H-2A, H-2B and CW-1" for all three. */
export function programWords(p: SeasonalProgram): string {
  return p === "all" ? "H-2A, H-2B and CW-1" : PROGRAM_VISA[p];
}
