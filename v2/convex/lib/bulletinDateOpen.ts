/**
 * Whether a visa bulletin alert may keep the reader's own priority date (lib/bulletinDate.ts). False until the Privacy
 * Policy names it; the policy's line, the form's box and the server's save all read this one constant, so they open in
 * one release. Its own small file: the form is on many public pages and needs nothing else of the rule.
 */
export const BULLETIN_DATE_OPEN: boolean = false;
