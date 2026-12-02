/**
 * The datasets each PERM board section draws from, held here so the board's source line and its embed can read them
 * without importing a section (scripts/test_data_routes.py follows imports: a section's lists read routes a frame on
 * another site can't pass). Each section re-exports its own list.
 */
export const DECISIONS_DATASETS = ["daily-decisions", "perm-case-status"] as const;
export const FILINGS_DATASETS = ["perm-case-status", "pwd-status", "lca-status", "seasonal-status", "perm-cases", "pw-disclosure", "lca-disclosure"] as const;
export const WAIT_DATASETS = ["processing-times"] as const;
