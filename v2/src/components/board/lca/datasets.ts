/**
 * The datasets the H-1B LCA board draws from, held here so the board's source line, its Dataset node and any frame of
 * it read them without importing a section (scripts/test_data_routes.py follows imports: the LCA list reads a route a
 * frame on another site can't pass).
 */
/** The board's own: where DOL is, today, the filing months, the days and the wait, from our check of DOL's case status. */
export const BOARD_DATASETS = ["lca-status", "lca-disclosure"] as const;
/** The list of LCAs: our check, with the wage offered from DOL's published files. */
export const LIST_DATASETS = ["lca-status", "lca-disclosure"] as const;
