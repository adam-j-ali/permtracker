/**
 * The datasets the seasonal and CNMI work board draws from, held here so the board's source line, its Dataset node and
 * any frame of it read them without importing a section (scripts/test_data_routes.py follows imports: the list of
 * filings reads a route a frame on another site can't pass).
 */
/**
 * The board's own: the newest day, each day, the filing months and the wait, from our check of DOL's case status; the
 * decided months and the timing from DOL's published H-2A, H-2B and CW-1 files; DOL's own wage queue months.
 */
export const BOARD_DATASETS = ["seasonal-status", "h2a-disclosure", "h2b-disclosure", "cw1-disclosure", "processing-times"] as const;
/** The list of filings: our check, with the job as DOL accepted it from its SeasonalJobs feed. */
export const LIST_DATASETS = ["seasonal-status", "seasonal-postings"] as const;
