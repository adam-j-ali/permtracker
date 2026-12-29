/**
 * A case waiting on DOL or USCIS as the dashboard's "Decisions coming" reads it: what its days and its name are worked
 * out from (src/lib/cases/decisionsAhead.ts), and nothing else of the case. A field added to the cases table later
 * reaches that list only by being named here.
 *
 * Two answers go in place of the fields behind them: whether the case waits on DOL (`atDol`), so no receipt number, no
 * NVC number and no DOL decision day is sent to work it out, and each step's name and state (`steps`), so none of the
 * road's other days (biometrics, an interview, a wedding) are. The bulletin, which only the browser reads, never moves a
 * step that has a day to show.
 */
import type { Doc } from "../_generated/dataModel";
import { needsStepFigures } from "../../src/lib/caseRoadView";
import { pastDol, waitsOnDol } from "../../src/lib/dolWait";
import { unnamedRowName } from "./caseWhose";
import { auditAsOne } from "./perm/deadlines/auditAnswer";
import { pickFields } from "./pickFields";
import { caseRoadView, type RoadCase, type RoadViewStep } from "./road/caseRoadView";

/** A case as readWithMainFacts gives it: a derivative carries its main case's priority date. */
type ReadCase = Doc<"cases"> & { mainPriorityDate?: string | null };

export const WAITING_CASE_FIELDS = [
  // Its name and the line under it (caseTitle, CaseWho). Its kind also picks an H-1B petition's posted time.
  "employerName", "positionTitle", "beneficiaryIdentifier", "caseNumber", "caseType", "roadName",
  // DOL's estimate (caseStepEstimate): the filing's day, or its number where no day was typed, and DOL's live status.
  "pwdFilingDate", "pwdCaseNumber", "eta9089FilingDate", "eta9089CaseNumber", "dolFiledOn", "liveStatus", "liveStatusChangedAt",
  // The kind of case and its category, which pick the road, the posted time and the people it's read beside.
  "caseBasis", "ebCategory", "i140Category", "familyCategory", "petitionKind", "tpsCountry", "dacaRequestType", "h4StatusOnly", "i485FieldOffice",
  // Its line in the visa bulletin: a pending I-485 has no day until its priority date is current.
  "countryOfBirth", "chargeabilityCountry", "retainedPriorityDate", "derivative", "mainPriorityDate",
  // Each step USCIS decides: when it was filed, what its clock runs on, and what says it's decided (caseStepEstimates).
  "i130FilingDate", "i130ReceiptDate", "i130ApprovalDate", "i130DenialDate",
  "i140FilingDate", "i140ReceiptDate", "i140ApprovalDate", "i140DenialDate", "i140PremiumProcessing", "i140I907ReceivedDate",
  "i485FilingDate", "i485ReceiptDate", "i485TransferDate", "i485InterviewDate", "i485ApprovalDate", "i485DenialDate", "cardProducedDate", "cardReceivedDate",
  "h1bFilingDate", "h1bApprovalDate", "h1bDenialDate", "h2PetitionFilingDate", "h2PetitionApprovalDate", "h2PetitionDenialDate", "petitionRevokedDate",
  "eadFilingDate", "eadApprovalDate", "eadDenialDate",
  "i821FilingDate", "i821ApprovalDate", "i821DenialDate",
  "i821dFilingDate", "i821dApprovalDate", "i821dDenialDate",
  "n400FilingDate", "n400ApprovalDate", "n400DenialDate", "n400OathDate",
  "o1FilingDate", "o1Premium", "premiumStartDate", "o1RfeIssuedDate", "o1RfeResponseDate", "o1ApprovalDate", "o1DenialDate", "o1VisaIssuedDate", "o1ValidUntilDate",
  "optFilingDate", "optApprovalDate", "optDenialDate", "optCardReceivedDate", "optStartDate",
  "i751FilingDate", "i751ApprovalDate", "i751DenialDate",
  "otherForm", "otherClass", "otherFilingDate", "otherApprovalDate", "otherDenialDate",
  "h4FilingDate", "h4ApprovalDate", "h4DenialDate", "h4CardReceivedDate", "h4CardEndDate",
  "i539FilingDate", "i539ApprovalDate", "i539DenialDate",
  "k1FilingDate", "k1ApprovalDate", "k1DenialDate", "k1NvcReceivedDate", "k1InterviewDate", "k1VisaIssuedDate", "k1EntryDate",
] as const satisfies readonly (keyof ReadCase)[];

export type WaitingCaseField = (typeof WAITING_CASE_FIELDS)[number];

/** What the estimate reads of a request for evidence: never its title, its words or a note. */
export const WAITING_REQUEST_FIELDS = ["form", "notice", "receivedDate", "responseSubmittedDate"] as const;
/** And of DOL's request for information. One that is the audit letter isn't sent, so no day of an audit is needed to tell. */
export const WAITING_RFI_FIELDS = ["receivedDate", "responseSubmittedDate"] as const;

const atDol = (c: Doc<"cases">): boolean => waitsOnDol({ ...c, pastDol: pastDol(c) });

/** Whether a case waits on a decision the app can date: at DOL, or a petition, an I-485 or a road's own request at USCIS. */
export const waitsOnDecision = (c: Doc<"cases">): boolean => atDol(c) || needsStepFigures(c);

/** The case as the list reads it; `held` is the account's open cases, which tell two unnamed ones apart. */
export function waitingCaseRow(c: ReadCase, held: readonly Doc<"cases">[]) {
  const ownTitle = unnamedRowName(c, held);
  // USCIS's record of the petition's receipt tells an investor's two forms apart (petitionPostedRow): the form alone.
  const form = c.receiptChecks?.i140ReceiptNumber?.form;
  return {
    _id: c._id,
    ...pickFields(c, WAITING_CASE_FIELDS),
    ...(c.rfeEntries ? { rfeEntries: c.rfeEntries.map((e) => pickFields(e, WAITING_REQUEST_FIELDS)) } : {}),
    ...(c.rfiEntries ? { rfiEntries: auditAsOne(c).rfiEntries!.map((e) => pickFields(e, WAITING_RFI_FIELDS)) } : {}),
    ...(form ? { receiptChecks: { i140ReceiptNumber: { form } } } : {}),
    atDol: atDol(c),
    steps: caseRoadView(c as unknown as RoadCase).map(({ id, name, state }): Pick<RoadViewStep, "id" | "name" | "state"> => ({ id, name, state })),
    ...(ownTitle ? { ownTitle } : {}),
  };
}

export type WaitingCaseRow = ReturnType<typeof waitingCaseRow>;
