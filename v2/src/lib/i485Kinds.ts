/**
 * The I-485 filing months that hold many more refugee, asylum and Cuban cases than the months before, and what a page
 * says beside them. USCIS has mostly stopped approving those three (/refugee-asylee-green-cards), so more of each such
 * month is still open, which says nothing about a family or job case. One break and one sentence, for every surface that
 * sets I-485 months side by side or places one reader in one. Pure.
 */
import type { FiledWith } from "@/lib/i485FiledWith";

/** The first filing month of the break. */
export const I485_KINDS_FROM = "2025-03";

export const HUMANITARIAN_PATH = "/refugee-asylee-green-cards";
export const HUMANITARIAN_NAME = "Refugee and asylee green cards";

/** For a page's own note. */
export const I485_KINDS_NOTE =
  "From spring 2025, I-485 filing months hold many more refugee, asylum and Cuban cases, which USCIS has mostly stopped approving. That's a big part of why more of those months is still open, so don't read it as the odds for a family or job case.";

/** For one line about one month, where the note above won't fit. */
export const I485_KINDS_LINE = "Many of the open ones are refugee, asylum and Cuban cases, so it isn't a guide for a family or job case.";

/**
 * Whether I-485 figures over `month` (or over every month, with none named) need the note. Cases filed with an I-130 or
 * an I-140 (`filedWith`) hold none of the three, so their figures don't.
 */
export function mixesKinds(form: string, month?: string, filedWith?: FiledWith | null): boolean {
  return form === "I-485" && filedWith !== "i130" && filedWith !== "i140" && (month === undefined || month >= I485_KINDS_FROM);
}
