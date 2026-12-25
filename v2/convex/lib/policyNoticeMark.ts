/**
 * The mark on a notice kept in `policy_notices` but shown nowhere: a court case a search brought in that's about
 * something else (scripts/ingest_court_opinions.py `mark_off_subject` writes it, scripts/lib_policy_feed.py `HIDDEN`
 * is the same word). The row stays, so the mark can be taken off. Every read that lists notices for a person adds
 * SHOWN_NOTICE; src/lib/__tests__/hidden-notices.test.ts reads them all.
 */
export const HIDDEN_NOTICE = "off-subject";

/** SQL for the notices that may be shown. `IS NOT` keeps the rows with no status, which `<>` would drop. */
export const SHOWN_NOTICE = `status IS NOT '${HIDDEN_NOTICE}'`;
