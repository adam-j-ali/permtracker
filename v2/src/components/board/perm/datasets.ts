/**
 * The datasets each PERM board section draws from, together, for the board's one source line. Each section keeps its
 * own list beside its Dataset node; this module only gathers them, so the page can import each section alone, the way
 * its embed does.
 */
export { DECISIONS_DATASETS } from "./DecisionsSection";
export { FILINGS_DATASETS } from "./FilingsSection";
export { WAIT_DATASETS } from "./WaitSection";
