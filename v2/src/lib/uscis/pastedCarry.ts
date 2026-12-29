/**
 * A pasted account history on its way from the public account reader to the person's own cases (src/lib/tabCarry.ts),
 * between the reader's Save to my case and the app's save (convex/uscisAccountReads.ts savePaste).
 */
import { tabCarry } from "@/lib/tabCarry";
import type { PastedRead } from "./accountReader";

export const PASTED_KEY = "pt.pastedReads";
/**
 * Where the reader sends the person: sign-up, which passes someone already signed in on to their dashboard. The
 * dashboard and the cases page both ask to save what this tab holds.
 */
export const PASTED_SAVE_PATH = "/signup?side=waiting";
export const PASTED_SIGN_IN_PATH = "/login?next=%2Fdashboard";

const isRead = (r: unknown): r is PastedRead =>
  !!r && typeof r === "object" && typeof (r as PastedRead).receipt === "string" && Array.isArray((r as PastedRead).updates);

const carry = tabCarry<PastedRead[]>(PASTED_KEY, (stored) => (Array.isArray(stored) ? stored.filter(isRead) : null));

export const carryPasted = (reads: readonly PastedRead[]): boolean => carry.put([...reads]);
/** What was carried, or none. */
export const carriedPasted = (): PastedRead[] => carry.read() ?? [];
export const dropPasted = carry.drop;
