/**
 * Spreadsheet import: a sheet saved as CSV from Excel, Numbers or Google Sheets, or this app's own CSV export.
 *
 * The rows become the same objects the JSON import reads, so every rule after this one (required fields,
 * statuses, dates, duplicates, the I-140 deadline fill) applies unchanged. This file reads the CSV, matches each
 * column to a case field by its header, and turns each cell's text into that field's type. Anything it can't
 * place is reported, never dropped quietly.
 */

import { LATER_DECISION_FIELDS } from "@convex/lib/laterDecisions";
import { GREEN_CARD_DATE_FIELDS, GREEN_CARD_TEXT_FIELDS, PERSONAL_ONLY_DATE_FIELDS, PERSONAL_ONLY_FIELDS } from "@convex/lib/perm/greenCard";
import { NVC_NUMBER_ASK, isNvcCaseNumber, tidyNvcCaseNumber } from "@convex/lib/nvcNumber";
import { WORK_VISA_DATE_FIELDS, WORK_VISA_TEXT_FIELDS } from "@convex/lib/perm/workVisa";

/** One sheet of a workbook as rows of cell text. */
export interface SheetRows {
  name: string;
  rows: string[][];
}

/** A spreadsheet that won't be read, with words the screen can print. */
export class SpreadsheetError extends Error {
  override name = "SpreadsheetError";
}

/** How far down a sheet the column names may sit, below a title. */
const HEADER_SEARCH_ROWS = 10;
/** How many columns a row has to name to be taken for the column names. */
const HEADER_FIELDS = 2;

/** A header reduced to letters and digits, so "PWD filed", "pwd_filed" and "PWD Filed:" read the same. */
function headerKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Every column this app's own CSV export writes, by its own name, plus the names people give them in a sheet. */
const ALIASES: Record<string, readonly string[]> = {
  employerName: ["employer", "employername", "company", "sponsor", "petitioner"],
  beneficiaryIdentifier: ["beneficiary", "beneficiaryname", "beneficiaryidentifier", "foreignworker", "worker", "employee", "candidate", "alien"],
  positionTitle: ["position", "positiontitle", "jobtitle", "title", "job", "role"],
  socCode: ["soc", "soccode", "occupationcode", "onet"],
  socTitle: ["soctitle", "occupation", "occupationtitle"],
  caseStatus: ["status", "casestatus", "stage"],
  progressStatus: ["progress", "progressstatus"],
  caseNumber: ["casenumber", "case"],
  internalCaseNumber: ["internalcasenumber", "internalnumber", "matter", "matternumber", "fileno", "filenumber", "reference"],
  pwdCaseNumber: ["pwdcasenumber", "pwdnumber", "pwcasenumber"],
  eta9089CaseNumber: ["eta9089casenumber", "permcasenumber", "9089casenumber"],
  i140ReceiptNumber: ["i140receiptnumber", "receiptnumber"],
  pwdFilingDate: ["pwdfilingdate", "pwdfiled", "pwdfiledon", "pwdsubmitted", "pwrequestfiled", "pwdrequestdate"],
  pwdDeterminationDate: ["pwddeterminationdate", "pwddetermination", "pwddetermined", "pwdissued", "pwdreceived"],
  pwdExpirationDate: ["pwdexpirationdate", "pwdexpiration", "pwdexpires", "pwdvalidthrough", "pwdexpiry"],
  pwdWageAmount: ["pwdwageamount", "pwdwage", "wage", "prevailingwage"],
  offeredWageAmount: ["offeredwage", "offeredwageamount", "offeredsalary", "wageoffered", "wageoffer"],
  pwdWageLevel: ["pwdwagelevel", "wagelevel", "level"],
  pwdRfiReceivedDate: ["pwdrfireceived"],
  pwdRfiDueDate: ["pwdrfidue"],
  pwdRfiSubmittedDate: ["pwdrfisubmitted", "pwdrfianswered"],
  jobOrderStartDate: ["joborderstartdate", "joborderstart", "swastart", "joborderplaced"],
  jobOrderEndDate: ["joborderenddate", "joborderend", "swaend"],
  jobOrderState: ["joborderstate", "swastate", "state"],
  sundayAdFirstDate: ["sundayadfirstdate", "firstsundayad", "sundayad1", "firstad"],
  sundayAdSecondDate: ["sundayadseconddate", "secondsundayad", "sundayad2", "secondad"],
  sundayAdNewspaper: ["sundayadnewspaper", "newspaper"],
  sundayAdSecondInJournal: ["sundayadsecondinjournal", "secondadinjournal", "journalad"],
  noSundayPaper: ["nosundaypaper", "nosundaynewspaper"],
  sundayAdJournalName: ["sundayadjournalname", "journalname", "professionaljournal", "journal"],
  noticeOfFilingStartDate: ["noticeoffilingstartdate", "noticeoffilingstart", "nofstart", "noticestart", "noticeposted"],
  noticeOfFilingEndDate: ["noticeoffilingenddate", "noticeoffilingend", "nofend", "noticeend", "noticeremoved"],
  additionalRecruitmentStartDate: ["additionalrecruitmentstartdate", "additionalrecruitmentstart"],
  additionalRecruitmentEndDate: ["additionalrecruitmentenddate", "additionalrecruitmentend"],
  additionalRecruitmentMethods: [],
  recruitmentApplicantsCount: ["recruitmentapplicantscount", "applicants", "applicantscount"],
  isProfessionalOccupation: ["isprofessionaloccupation", "professional", "professionaloccupation"],
  eta9089FilingDate: ["eta9089filingdate", "eta9089filed", "permfiled", "permfilingdate", "9089filed", "filed"],
  eta9089AuditDate: ["eta9089auditdate", "audit", "auditdate", "audited"],
  eta9089AuditDueDate: ["auditdue", "auditanswerdue"],
  eta9089AuditResponseDate: ["auditanswered", "auditresponse"],
  eta9089CertificationDate: ["eta9089certificationdate", "certified", "certificationdate", "permcertified"],
  eta9089ExpirationDate: ["eta9089expirationdate", "eta9089expiration", "9089expiration", "certificationexpires"],
  eta9089DenialDate: ["eta9089denialdate", "denied", "denialdate", "permdenied"],
  eta9089ReconsiderationDate: ["eta9089reconsiderationdate", "reconsiderationdate", "reconsiderationrequested"],
  eta9089ReconsiderationDeniedDate: ["eta9089reconsiderationdenieddate", "reconsiderationdenied"],
  eta9089BalcaRequestDate: ["eta9089balcarequestdate", "balcarequestdate", "balcarequested"],
  i140FilingDate: ["i140filingdate", "i140filed"],
  i140ReceiptDate: ["i140receiptdate", "i140receipt", "i140received"],
  i140ApprovalDate: ["i140approvaldate", "i140approved"],
  i140DenialDate: ["i140denialdate", "i140denied"],
  i140Category: ["i140category", "category", "preferencecategory"],
  i140PremiumProcessing: ["i140premiumprocessing", "premiumprocessing", "premium"],
  i140I907ReceivedDate: ["i140i907receiveddate", "i907receiveddate", "i907received", "i907date"],
  i140ServiceCenter: ["i140servicecenter", "servicecenter"],
  priorityLevel: ["prioritylevel", "priority"],
  isFavorite: ["isfavorite", "favorite"],
  isPinned: ["ispinned", "pinned"],
  calendarSyncEnabled: ["calendarsyncenabled", "calendarsync"],
  showOnTimeline: ["showontimeline", "timeline"],
  closureReason: ["closurereason", "closedreason"],
  closedAt: ["closedat", "closed", "closeddate"],
  notes: ["notes", "note", "comments"],
  // The basis, the categories and the path, by their own names (export v3 and v4)
  caseBasis: ["basis", "casebasis"],
  familyCategory: ["familycategory"],
  greenCardPath: ["greencardpath", "path"],
  ebCategory: ["ebcategory"],
  // The I-130 and every date, receipt number and country past the I-140, by their own names
  ...Object.fromEntries(GREEN_CARD_TEXT_FIELDS.map((f) => [f, [] as readonly string[]])),
  // The steps past the I-140, in the words a firm's own sheet uses for them
  i130FilingDate: ["i130filed"],
  i130ApprovalDate: ["i130approved", "i130approval"],
  i485FilingDate: ["i485filed", "adjustmentfiled", "aosfiled"],
  i485ApprovalDate: ["i485approved", "i485approval"],
  i485BiometricsDate: ["i485biometrics"],
  i485InterviewDate: ["i485interview"],
  eadFilingDate: ["eadfiled", "i765filed"],
  eadReceiptNumber: ["i765receiptnumber"],
  eadApprovalDate: ["eadapproved", "i765approved"],
  eadExpirationDate: ["eadexpires", "eadexpiration", "workpermitexpires"],
  apFilingDate: ["apfiled", "advanceparolefiled", "i131filed"],
  apReceiptNumber: ["i131receiptnumber"],
  apApprovalDate: ["apapproved", "advanceparoleapproved", "i131approved"],
  countryOfBirth: ["birthcountry"],
  nvcSentDate: ["nvcsent", "senttonvc", "senttothenationalvisacenter"],
  nvcReceivedDate: ["nvcreceived", "nvccasecreated", "nationalvisacentercasecreated"],
  nvcWelcomeLetterDate: ["nvcwelcomeletter", "welcomeletter"],
  nvcFeesPaidDate: ["nvcfeespaid", "nvcfees"],
  ds260SubmittedDate: ["ds260submitted", "ds260filed", "ds260"],
  nvcDocumentarilyCompleteDate: ["documentarilycomplete", "documentarilycompletedate", "documentarilyqualified", "documentarilycompletedq", "dq", "dqdate"],
  consularInterviewLetterDate: ["interviewletter", "consularinterviewletter"],
  consularInterviewDate: ["consularinterview", "visainterview", "visainterviewdate"],
  consularAdminProcessingDate: ["221g", "221gdate", "administrativeprocessing", "221gadministrativeprocessingbegan"],
  visaIssuedDate: ["visaissued"],
  usEntryDate: ["usentry", "enteredtheus"],
  // Every detail of another kind of case, by the name this app's own CSV gives it
  ...Object.fromEntries(PERSONAL_ONLY_FIELDS.filter((f) => f !== "offeredWageAmount").map((f) => [f, [] as readonly string[]])),
  ...Object.fromEntries(LATER_DECISION_FIELDS.map((f) => [f, [] as readonly string[]])),
  nvcCaseNumber: ["consularcasenumber", "nvcnumber", "statecasenumber", "doscasenumber", "statedepartmentcasenumber", "ivcasenumber", "ceaccasenumber"],
  // A naturalization case's days, receipt and rule, in the words a person's own sheet uses for them
  n400FilingDate: ["n400filed", "n400filedon", "citizenshipfiled", "citizenshipapplicationfiled", "naturalizationfiled"],
  n400ReceiptNumber: ["n400receipt", "citizenshipreceiptnumber", "naturalizationreceiptnumber"],
  n400BiometricsDate: ["n400biometrics", "citizenshipbiometrics", "naturalizationbiometrics"],
  n400InterviewDate: ["n400interview", "citizenshipinterview", "naturalizationinterview"],
  n400ApprovalDate: ["n400approved", "n400approval", "citizenshipapproved", "naturalizationapproved"],
  n400DenialDate: ["n400denied", "n400denial", "citizenshipdenied", "naturalizationdenied"],
  n400OathDate: ["n400oath", "oath", "oathdate", "oathceremony", "citizenshipoath"],
  residentSinceDate: ["residentsince", "permanentresidentsince", "greencardsince", "lprsince"],
  naturalizationPath: ["naturalizationrule", "n400rule"],
  n400SpouseCitizenDate: ["spousecitizensince", "spousebecamecitizen"],
  immigrationCourt: [],
  // And an H-1B, H-2 or CW-1 case's kind, dates and numbers
  ...Object.fromEntries(["caseType", "h1bRecapturedDays", ...WORK_VISA_TEXT_FIELDS].map((f) => [f, [] as readonly string[]])),
};

/** Export columns that are the system's own bookkeeping: read, then set aside without a word. */
const IGNORED = new Set(["id", "createdat", "updatedat", "userid"]);

const FIELD_BY_KEY: ReadonlyMap<string, string> = new Map(
  Object.entries(ALIASES).flatMap(([field, keys]) => [[headerKey(field), field] as const, ...keys.map((k) => [k, field] as const)]),
);

const NUMBER_FIELDS = new Set(["pwdWageAmount", "offeredWageAmount", "recruitmentApplicantsCount", "h1bRecapturedDays"]);
const BOOLEAN_FIELDS = new Set(["isProfessionalOccupation", "sundayAdSecondInJournal", "noSundayPaper", "isFavorite", "isPinned", "calendarSyncEnabled", "showOnTimeline", "i140PremiumProcessing"]);
export const CSV_DATE_FIELDS = new Set([
  "pwdFilingDate", "pwdDeterminationDate", "pwdExpirationDate", "pwdRfiReceivedDate", "pwdRfiDueDate", "pwdRfiSubmittedDate", "jobOrderStartDate", "jobOrderEndDate",
  "sundayAdFirstDate", "sundayAdSecondDate", "noticeOfFilingStartDate", "noticeOfFilingEndDate",
  "additionalRecruitmentStartDate", "additionalRecruitmentEndDate", "eta9089FilingDate", "eta9089AuditDate", "eta9089AuditDueDate", "eta9089AuditResponseDate",
  "eta9089CertificationDate", "eta9089ExpirationDate", "eta9089DenialDate", "eta9089ReconsiderationDate",
  "eta9089ReconsiderationDeniedDate", "eta9089BalcaRequestDate", "i140FilingDate", "i140ReceiptDate",
  "i140ApprovalDate", "i140DenialDate", "i140I907ReceivedDate", "closedAt",
  // The I-130's and the green card's dates (convex/lib/perm/greenCard.ts)
  ...GREEN_CARD_DATE_FIELDS,
  ...PERSONAL_ONLY_DATE_FIELDS,
  ...LATER_DECISION_FIELDS,
  ...WORK_VISA_DATE_FIELDS,
]);

/** The case field a column header names, or undefined. */
export function fieldForHeader(header: string): string | undefined {
  return FIELD_BY_KEY.get(headerKey(header));
}

/**
 * RFC 4180 CSV: quoted fields may hold commas, line breaks and doubled quotes. A byte order mark and
 * Windows line ends are read too. Lines with nothing in them are skipped.
 */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === "") quoted = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  row.push(cell);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function iso(y: number, m: number, d: number): string | undefined {
  if (m < 1 || m > 12 || d < 1 || d > 31) return undefined;
  const t = new Date(Date.UTC(y, m - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return undefined;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * A workbook's day number as YYYY-MM-DD, counted in whole days with no time zone. The 1900 system counts a February 29,
 * 1900 that never was (day 60), so the days before it sit one later; the 1904 system starts 1,462 days on. Past the year
 * 9999 it's no date.
 */
export function excelSerialDate(serial: number, date1904 = false): string | undefined {
  const day = date1904 ? serial + 1462 : serial;
  if (day === 60) return "1900-02-29";
  if (day < 0 || day > 2_958_465) return undefined;
  const epoch = day < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30);
  return new Date(epoch + day * 86_400_000).toISOString().slice(0, 10);
}

function fullYear(y: number): number {
  return y < 100 ? (y < 70 ? 2000 + y : 1900 + y) : y;
}

/**
 * A spreadsheet's date as YYYY-MM-DD, read from the text alone so the reader's time zone can't move it a day:
 * 2026-03-05, 2026/3/5, 3/5/2026 and 3/5/26 (month first, as US sheets write it, unless the first number can't be
 * a month), March 5, 2026, 5 Mar 2026, 5-Mar-26, and Excel's day numbers (46086 is March 5, 2026).
 */
export function csvDate(value: string): string | undefined {
  const s = value.trim();
  // No date is longer than this, and the cap comes before any pattern reads the cell.
  if (!s || s.length > 40) return undefined;
  // eslint-disable-next-line security/detect-unsafe-regex -- the cell is at most 40 characters (checked above), and the optional time is the pattern's last part
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ].*)?$/.exec(s);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const y = fullYear(Number(m[3]));
    return a > 12 ? iso(y, b, a) : iso(y, a, b);
  }
  m = /^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS.indexOf(m[1]!.slice(0, 3).toLowerCase());
    return mo < 0 ? undefined : iso(Number(m[3]), mo + 1, Number(m[2]));
  }
  m = /^(\d{1,2})[\s-]([A-Za-z]{3,9})\.?[\s-](\d{2}|\d{4})$/.exec(s);
  if (m) {
    const mo = MONTHS.indexOf(m[2]!.slice(0, 3).toLowerCase());
    return mo < 0 ? undefined : iso(fullYear(Number(m[3])), mo + 1, Number(m[1]));
  }
  // eslint-disable-next-line security/detect-unsafe-regex -- the cell is at most 40 characters (checked above), and a required '.' fences the fraction
  if (/^\d{5}(?:\.\d+)?$/.test(s)) {
    const n = Math.floor(Number(s));
    if (n >= 20000 && n <= 80000) return excelSerialDate(n);
  }
  return undefined;
}

function csvBoolean(value: string): boolean | undefined {
  const s = value.trim().toLowerCase();
  if (["yes", "y", "true", "1", "x", "✓", "✔"].includes(s)) return true;
  if (["no", "n", "false", "0"].includes(s)) return false;
  return undefined;
}

function csvNumber(value: string): number | undefined {
  const s = value.trim().replace(/[$,\s]/g, "");
  // eslint-disable-next-line security/detect-unsafe-regex -- a required '.' fences the fraction from the whole number, so the match is linear
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) return undefined;
  return Number(s);
}

export interface CsvNote {
  /** The case's place among the cases read (0 is the first), or -1 for a note about the whole file. */
  row: number;
  column: string;
  message: string;
  employerName?: string;
}

export interface CsvCases {
  /** One object per row, with the case field names the JSON import reads. */
  cases: Record<string, unknown>[];
  /** Header, then the field it fills, for the columns that matched. */
  matched: Array<{ column: string; field: string }>;
  notes: CsvNote[];
}

/**
 * Where a sheet names its columns, and how many case fields that row names: the first of its top rows that names at
 * least two, otherwise its first row.
 */
export function headerRow(rows: readonly string[][]): { index: number; fields: number } {
  const counts = rows.slice(0, HEADER_SEARCH_ROWS).map((row) => new Set(row.map((cell) => fieldForHeader(cell.trim())).filter(Boolean)).size);
  const index = Math.max(0, counts.findIndex((n) => n >= HEADER_FIELDS));
  return { index, fields: counts[index] ?? 0 };
}

/** A sheet's rows as case objects, with a note for every column or cell that couldn't be used as it stood. */
export function rowsToCases(sheet: readonly string[][]): CsvCases {
  const out: CsvCases = { cases: [], matched: [], notes: [] };
  const { index } = headerRow(sheet);
  const [header, ...rows] = sheet.slice(index);
  if (!header) return out;

  const fields: Array<string | undefined> = [];
  const taken = new Set<string>();
  header.forEach((raw) => {
    const column = raw.trim();
    const field = fieldForHeader(column);
    if (IGNORED.has(headerKey(column))) {
      fields.push(undefined);
    } else if (!field) {
      fields.push(undefined);
      if (column) out.notes.push({ row: -1, column, message: `The column "${column}" doesn't match a case field, so it was left out` });
    } else if (taken.has(field)) {
      fields.push(undefined);
      out.notes.push({ row: -1, column, message: `The column "${column}" fills the same field as an earlier column, so only the first was read` });
    } else {
      taken.add(field);
      fields.push(field);
      out.matched.push({ column, field });
    }
  });

  rows.forEach((cells, r) => {
    const sheetRow = index + r + 2;
    const c: Record<string, unknown> = {};
    const rowNotes: Array<Omit<CsvNote, "row" | "employerName">> = [];
    cells.forEach((rawCell, i) => {
      const field = fields[i];
      const cell = rawCell.trim();
      if (!field || cell === "") return;
      const column = header[i]!.trim();
      if (CSV_DATE_FIELDS.has(field)) {
        const d = csvDate(cell);
        // An unreadable date stays as typed: the import's own date check names it and leaves the field empty.
        c[field] = d || cell;
      } else if (NUMBER_FIELDS.has(field)) {
        const n = csvNumber(cell);
        if (n === undefined) rowNotes.push({ column, message: `"${cell}" isn't a number, so ${column} was left empty` });
        else c[field] = n;
      } else if (BOOLEAN_FIELDS.has(field)) {
        const b = csvBoolean(cell);
        if (b === undefined) rowNotes.push({ column, message: `"${cell}" isn't yes or no, so ${column} was left empty` });
        else c[field] = b;
      } else if (field === "nvcCaseNumber") {
        const n = tidyNvcCaseNumber(cell);
        if (isNvcCaseNumber(n)) c[field] = n;
        else rowNotes.push({ column, message: `${column} was left empty. ${NVC_NUMBER_ASK}` });
      } else if (field === "notes") {
        c.notes = [{ id: `imported-note-${sheetRow}`, content: cell, createdAt: Date.now(), status: "pending" }];
      } else {
        c[field] = cell;
      }
    });
    if (Object.keys(c).length === 0) return;
    const row = out.cases.push(c) - 1;
    const employerName = typeof c.employerName === "string" ? c.employerName : undefined;
    for (const n of rowNotes) out.notes.push({ ...n, row, employerName });
  });
  return out;
}

/** A CSV's rows as case objects. */
export function csvToCases(text: string): CsvCases {
  return rowsToCases(parseCsv(text));
}

/** A file to read as CSV: its name says so, or its text doesn't start the way JSON does. */
export function looksLikeCsv(name: string, text: string): boolean {
  if (/\.csv$/i.test(name)) return true;
  if (/\.json$/i.test(name)) return false;
  const start = text.replace(/^﻿/, "").trimStart()[0];
  return start !== "{" && start !== "[" && /,/.test(text.split(/\r?\n/, 1)[0] ?? "");
}
