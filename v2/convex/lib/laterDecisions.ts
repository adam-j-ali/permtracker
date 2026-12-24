/**
 * Whether a case can keep what USCIS or DOL's appeals board says after a filing is in: a notice of intent to deny or to
 * revoke, the day a petition was revoked, the day a work permit or a travel document was denied, the day the board
 * decided a PERM's appeal, and the day USCIS denied an H-2 petition. One switch for the five, off until the Privacy
 * Policy's paragraph for them is live.
 *
 * On a case whose kind is the person's own business (perm/greenCard.ts PERSONAL_ONLY_BASES) they're for the person
 * alone: no second person, connected calendar, assistant, firm's client view or public figure. On an employer's or a
 * family petition they go where a request for evidence on that form goes.
 */
export const LATER_DECISIONS_OPEN: boolean = false;

export const LATER_DECISIONS_CLOSED = "A notice of intent to deny or revoke can't be kept on a case yet.";
