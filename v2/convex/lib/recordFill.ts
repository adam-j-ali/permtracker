/**
 * Asks for the fill from DOL's record after a case is made or given a DOL number (convex/caseFillFromRecord.ts). It
 * waits a few seconds, so the app's own fill, which reads more of the record and says what it filled, goes first.
 * Nothing is asked where the mirror can't be read.
 */
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { mirrorConfigured } from "./publicMirror";
import { normaliseFlagCaseNumber } from "../../src/lib/flagCaseNumber";

export const FILL_AFTER_MS = 10_000;

/** The boxes on a case that can hold a DOL number, the later step's first, since its employer and job are the newer. */
const NUMBER_FIELDS = ["eta9089CaseNumber", "lcaCaseNumber", "h2CaseNumber", "pwdCaseNumber", "caseNumber"] as const;

/** A case's DOL numbers, in DOL's spelling, each once. */
export function dolNumbersOf(c: Partial<Record<(typeof NUMBER_FIELDS)[number], string>>): string[] {
  return [...new Set(NUMBER_FIELDS.flatMap((f) => normaliseFlagCaseNumber(c[f] ?? "")?.caseNumber ?? []))];
}

/** After an edit: asked only when it gave the case a DOL number it didn't have. */
export async function scheduleFillForNewNumbers(ctx: MutationCtx, before: Parameters<typeof dolNumbersOf>[0], after: Parameters<typeof dolNumbersOf>[0] & { _id: Id<"cases"> }): Promise<void> {
  const had = new Set(dolNumbersOf(before));
  if (dolNumbersOf(after).some((n) => !had.has(n))) await scheduleRecordFill(ctx, [after._id]);
}

export async function scheduleRecordFill(ctx: MutationCtx, caseIds: Id<"cases">[]): Promise<void> {
  if (caseIds.length === 0 || !mirrorConfigured()) return;
  await ctx.scheduler.runAfter(FILL_AFTER_MS, internal.caseFillFromRecord.fill, { caseIds });
}
