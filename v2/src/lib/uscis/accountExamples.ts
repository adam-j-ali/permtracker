/**
 * Made-up cases for the account reader, each as USCIS's account would show it, so a person can see what a reading looks
 * like before they paste their own. Every day is counted from today, so an example's appointment is always ahead. The
 * receipts are the reserved ones nobody holds (exampleReceipts.ts).
 */
import { addDaysToISO } from "@convex/lib/dateValidation";

export interface AccountExample {
  key: string;
  label: string;
  text: string;
}

type Events = readonly (readonly [daysAgo: number, code: string])[];

export function accountExamples(today: string): AccountExample[] {
  const day = (ago: number) => addDaysToISO(today, -ago);
  const answer = (last: number, formType: string, filedAgo: number, events: Events, more: Record<string, unknown> = {}) =>
    JSON.stringify({
      data: {
        receiptNumber: `IOE000000000${last}`,
        formType,
        submissionDate: day(filedAgo),
        events: events.map(([ago, eventCode]) => ({ eventCode, eventDateTime: day(ago) })),
        ...more,
      },
    });
  const notice = (actionType: string, ago: number, appointmentInDays?: number) => ({
    actionType,
    generationDate: day(ago),
    ...(appointmentInDays ? { appointmentDateTime: `${day(-appointmentInDays)}T15:00:00.000Z` } : {}),
  });
  const waiting = answer(0, "I-485", 301, [[299, "IAF"], [273, "FTA0"], [204, "FTA1"], [134, "FTA0"]], { updatedAtTimestamp: `${day(12)}T15:00:00.000Z` });
  return [
    { key: "waiting", label: "I-485, waiting, with a silent update", text: waiting },
    {
      key: "evidence",
      label: "I-140, more evidence asked for",
      text: answer(1, "I-140", 210, [[208, "IAF"], [9, "IK"]], {
        notices: [notice("Request for Additional Evidence", 9)],
        evidenceRequests: [{ expirationDate: `${day(-75)}T15:00:00.000Z`, isExpired: false, isRespondedTo: false }],
      }),
    },
    {
      key: "interview",
      label: "N-400, interview set",
      text: answer(2, "N-400", 190, [[188, "IAF"], [160, "FTA0"], [6, "FJ"]], { notices: [notice("Interview Scheduled", 6, 24)] }),
    },
    { key: "approved", label: "I-765, approved, card made", text: answer(3, "I-765", 150, [[148, "IAF"], [120, "FTA0"], [4, "SA"], [2, "LDA"]], { caseStatus: "Case Was Approved" }) },
    {
      key: "together",
      label: "An I-485 with the I-140 and I-765",
      text: [waiting, answer(4, "I-140", 320, [[318, "IAF"]]), answer(5, "I-765", 301, [[299, "IAF"], [273, "FTA0"]])].join("\n"),
    },
  ];
}
