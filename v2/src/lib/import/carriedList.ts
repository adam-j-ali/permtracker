/**
 * A firm's own case list on its way from the attorney page's check to the new account's import window
 * (src/lib/tabCarry.ts). It's put there only when the reader presses the button that opens an account, and the import
 * window drops it once the cases are added or the window is closed.
 */
import { tabCarry } from "@/lib/tabCarry";
import type { ImportResult } from "./caseImport";

/** Signs up, then opens the import on the cases page. Someone already signed in is passed straight on. */
export const CARRIED_LIST_PATH = "/signup?side=managing&next=%2Fcases%3Fopen%3Dimport";

const isResult = (r: unknown): r is ImportResult =>
  !!r && typeof r === "object" && ["valid", "duplicates", "errors", "warnings", "filledExpirations"].every((k) => Array.isArray((r as Record<string, unknown>)[k])) && (r as ImportResult).valid.length > 0;

export const carriedList = tabCarry<ImportResult>("pt.checkedList", (stored) => (isResult(stored) ? stored : null));
