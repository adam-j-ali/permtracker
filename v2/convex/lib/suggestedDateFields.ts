/** The steps a client may suggest a date for, by themselves: the table's definition reads them (./suggestedDates.ts has the rules). */
import { v } from "convex/values";

import { CONSULAR_DATE_FIELDS } from "./perm/greenCard";

/**
 * Steps a person hears about first or goes to themselves, each one the client's page shows once the case has it. The
 * employer's and the firm's own filings aren't here, and neither is a denial or a request for evidence: each starts a
 * legal deadline, so the page says to contact the firm instead.
 */
export const I130 = ["i130ReceiptDate", "i130ApprovalDate"] as const;
export const ADJUSTMENT = [
  "i485ReceiptDate",
  "i485BiometricsDate",
  "i485TransferDate",
  "i485InterviewDate",
  "i485ApprovalDate",
  "eadApprovalDate",
  "eadExpirationDate",
  "apApprovalDate",
  "apExpirationDate",
] as const;
export const CARD = ["cardProducedDate", "cardReceivedDate"] as const;
export const SUGGESTED_DATE_FIELDS = [...I130, ...ADJUSTMENT, ...CONSULAR_DATE_FIELDS, ...CARD] as const;
export type SuggestedDateField = (typeof SUGGESTED_DATE_FIELDS)[number];
export const suggestedDateFieldValidator = v.union(...SUGGESTED_DATE_FIELDS.map((f) => v.literal(f)));
