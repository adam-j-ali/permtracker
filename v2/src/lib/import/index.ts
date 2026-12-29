/**
 * Case Import Module
 * Barrel export for import utilities.
 */

import { parseCaseImportFile as parseFile, type ImportResult } from "./caseImport";
import { xlsxToRows } from "./xlsx";

/** A file of cases, as Excel, CSV or JSON. */
export function parseCaseImportFile(file: File): Promise<ImportResult> {
  return parseFile(file, xlsxToRows);
}

/** What the file picker offers; `isImportFile` is what a dropped file is held to, an older .xls included so it's told why it can't be read. */
export const IMPORT_ACCEPT = ".json,.csv,.xlsx,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const isImportFile = (name: string): boolean => /\.(json|csv|xlsx?)$/i.test(name);

export { BENEFICIARY_PLACEHOLDER, IMPORT_DATE_LABELS } from "./caseImport";
export type { ImportError, ImportWarning, ImportResult, DetectedFormat, DuplicateCase } from "./caseImport";
