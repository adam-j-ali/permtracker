/**
 * The sample list the spreadsheet check offers a visitor with no file at hand: made-up companies, dated from the
 * reader's own today so its deadlines never pass. One case breaks a rule on purpose (its second Sunday ad is a Tuesday).
 */

import { addDaysToISO } from "@convex/lib/dateValidation";
import { calculateI140FilingDeadline } from "@convex/lib/perm";
import { buildSampleCaseDates } from "@convex/lib/sampleCase";

import type { ImportResult } from "./import";

export function sampleCaseList(today: string): ImportResult["valid"] {
  const ago = (days: number) => addDaysToISO(today, -days);
  const { pwdFilingDate, pwdDeterminationDate, jobOrderStartDate, jobOrderEndDate, sundayAdFirstDate, sundayAdSecondDate, noticeOfFilingStartDate, noticeOfFilingEndDate } =
    buildSampleCaseDates(new Date(`${today}T12:00:00Z`));
  const recruiting = {
    pwdFilingDate,
    pwdDeterminationDate,
    jobOrderStartDate,
    jobOrderEndDate,
    sundayAdFirstDate,
    sundayAdSecondDate,
    noticeOfFilingStartDate,
    noticeOfFilingEndDate,
  };
  const worker = (letter: string) => ({ beneficiaryIdentifier: `Worker ${letter}` });
  const certified = (day: string) => ({ eta9089CertificationDate: day, eta9089ExpirationDate: calculateI140FilingDeadline(day) });
  const rows = [
    { ...worker("A"), employerName: "Juniper Biologics", positionTitle: "Senior statistician", eta9089FilingDate: ago(430), ...certified(ago(167)) },
    { ...worker("B"), employerName: "Harbor Light Hospital", positionTitle: "Physical therapist", ...recruiting },
    { ...worker("C"), employerName: "Prairie Seed Cooperative", positionTitle: "Agronomist", ...recruiting, sundayAdSecondDate: addDaysToISO(sundayAdSecondDate, 2) },
    { ...worker("D"), employerName: "Northwind Robotics", positionTitle: "Mechanical engineer", eta9089FilingDate: ago(390), ...certified(ago(95)) },
    { ...worker("E"), employerName: "Lakeside School District", positionTitle: "Special education teacher", pwdFilingDate: ago(150), pwdDeterminationDate: ago(20) },
    { ...worker("F"), employerName: "Cedar and Finch Architects", positionTitle: "Project architect", pwdFilingDate: ago(60) },
  ];
  return rows;
}
