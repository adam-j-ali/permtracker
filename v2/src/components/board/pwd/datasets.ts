/**
 * The datasets the wage request board draws from, held here so the board's source line, its Dataset node and any
 * frame of it read them without importing a section (scripts/test_data_routes.py follows imports: the request list
 * reads a route a frame on another site can't pass).
 */
/** The board's own: where DOL is, today, the filing months and the days, from our check of DOL's case status. */
export const BOARD_DATASETS = ["pwd-status", "pw-disclosure", "processing-times"] as const;
/** The list of requests: our check, with the wage DOL set from its published files. */
export const LIST_DATASETS = ["pwd-status", "pw-disclosure"] as const;
