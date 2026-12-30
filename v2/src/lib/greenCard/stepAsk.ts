/** Which step figures the waiting home asks for, one rule for the home and for the server's first read of them. */
import { needsStepFigures } from "@/lib/caseRoadView";
import { stepFiguresQuery } from "@/lib/stepFiguresRequest";
import { mainCaseOf } from "@/lib/greenCard/build";

type Case = Parameters<typeof mainCaseOf>[0][number];

/** The request's address query as it's sent. */
export const stepAskQuery = (office: unknown, basis: unknown, other?: Parameters<typeof stepFiguresQuery>[2]): string =>
  new URLSearchParams(stepFiguresQuery(office, basis, other) as Record<string, string>).toString();

/** Where the server's first read of one request's figures sits among the first reads (lib/firstReadKey.ts). */
export const stepFiguresKey = (query: string): string => `step-figures:${query}`;

/**
 * `cases` are the account's green card roads (no road without one); `forms` the receipts' forms. The road's field office
 * dates a pending I-485 by its own office's reports, so it goes with the request.
 */
export function homeStepAsk(cases: readonly Case[] | undefined, forms: readonly (string | undefined)[]) {
  const main = mainCaseOf((cases ?? []).filter((c) => !c.isSample));
  const office = typeof main?.i485FieldOffice === "string" ? main.i485FieldOffice : null;
  const basis = main?.caseBasis ?? null;
  const timed = !!cases?.some((c) => !c.isSample && needsStepFigures(c as unknown as Record<string, unknown>)) || forms.some((f) => f === "I-485" || f === "I-765");
  return { main, timed, office, basis, query: stepAskQuery(office, basis) };
}
