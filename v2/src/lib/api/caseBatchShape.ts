/** What a batch of case numbers sends and answers (./caseBatch.ts), for the endpoint and its docs. Pure. */
import { z } from "zod";

import type { FlagCaseRef } from "@/lib/flagCaseNumber";

import type { ReadResult } from "./reads";
import { CaseSchema } from "./schemas";

/** Case numbers one request may ask for. */
export const CASE_BATCH_MAX = 25;

export const CaseBatchBody = z.strictObject({
  caseNumbers: z.array(z.string()).min(1).max(CASE_BATCH_MAX).describe("DOL case numbers as DOL prints them, any mix of programs."),
});

export const CaseBatchSchema = z
  .object({
    cases: z
      .array(
        z.object({
          asked: z.string().describe("The number as you sent it, up to 40 characters."),
          caseNumber: z.string().nullable().describe("The case number it was read as. Null when it isn't one."),
          case: CaseSchema.nullable().describe("The case, exactly as GET /cases/{caseNumber} answers it. Null with an error or a repeat."),
          asOf: z.string().nullable().describe("The day this case's data is true for, YYYY-MM-DD."),
          url: z.string().nullable().describe("The case's page on permtracker.app."),
          error: z
            .object({ code: z.string().describe("The code GET /cases/{caseNumber} gives: bad_request, not_found or unavailable."), message: z.string().describe("What happened, in a sentence.") })
            .nullable()
            .describe("Why this number has no case. Null when it was answered."),
          repeatOf: z.number().int().nullable().describe("For a number asked twice: the place in this list, from 0, of the entry that answers it. Null otherwise."),
        }),
      )
      .describe("One entry for each number sent, in the order sent."),
    counted: z.number().int().describe("Calls this request used: one for each different case number, none for what isn't one or couldn't be read."),
  })
  .describe("Many DOL cases, one entry a number.");

export type CaseBatch = z.infer<typeof CaseBatchSchema>;
export type CaseBatchEntry = CaseBatch["cases"][number];

type Refusal = Extract<ReadResult<never>, { ok: false }>;
/** One number as it was sent, and the case number it was read as or the refusal that says it isn't one. */
export type BatchAsked = { asked: string } & ({ ref: FlagCaseRef; refusal: null } | { ref: null; refusal: Refusal });

const refusedEntry = (asked: string, caseNumber: string | null, r: Refusal): CaseBatchEntry => ({
  asked,
  caseNumber,
  case: null,
  asOf: null,
  url: r.url ?? null,
  error: { code: r.code, message: r.message },
  repeatOf: null,
});

/** One entry for each number asked, in the order asked. A number asked again points back at its first entry. */
export function batchEntries(asked: readonly BatchAsked[], answers: ReadonlyMap<string, ReadResult<unknown>>): CaseBatchEntry[] {
  const first = new Map<string, number>();
  return asked.map((a, i) => {
    if (a.refusal) return refusedEntry(a.asked, null, a.refusal);
    const caseNumber = a.ref.caseNumber;
    const before = first.get(caseNumber);
    if (before !== undefined) return { asked: a.asked, caseNumber, case: null, asOf: null, url: null, error: null, repeatOf: before };
    first.set(caseNumber, i);
    const r = answers.get(caseNumber)!;
    if (!r.ok) return refusedEntry(a.asked, caseNumber, r);
    return { asked: a.asked, caseNumber, case: r.data as CaseBatchEntry["case"], asOf: r.meta.asOf, url: r.meta.url, error: null, repeatOf: null };
  });
}
