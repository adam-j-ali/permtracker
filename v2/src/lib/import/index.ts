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

export { BENEFICIARY_PLACEHOLDER, IMPORT_DATE_LABELS } from "./caseImport";
export type { ImportError, ImportWarning, ImportResult, DetectedFormat, DuplicateCase } from "./caseImport";
