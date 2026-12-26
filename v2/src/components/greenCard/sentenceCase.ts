/** DOL prints its statuses in capitals ("ANALYST REVIEW"): read as a sentence. USCIS's own words keep their case. */
export function sentenceCase(status: string): string {
  return status === status.toUpperCase() ? status.charAt(0) + status.slice(1).toLowerCase() : status;
}
