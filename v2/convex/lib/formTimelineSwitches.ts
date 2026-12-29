/**
 * What the timelines of one USCIS form may do (./formTimeline.ts), each switch on only while the Privacy Policy's "Timelines
 * You Share" says so (policy-covers-switches.test.ts). In a file of their own, so a test can turn one for every reader.
 */

/**
 * Whether an I-751 or an N-400 can be shared on its own. While off, the form offers neither, the HTTP layer drops the
 * fields, every save refuses both categories, no list or export holds one, and no page shows one.
 */
export const AFTER_CARD_TIMELINES_OPEN = true as boolean;

/**
 * Whether a listed form timeline's row may name its USCIS office, once ROW_NAMES_AT people's listed timelines of that form
 * name it. The form told anyone who saved before that the list doesn't show the office, so the switch isn't enough: the
 * timeline needs `officeOnRow` too, which only a save from a form that says the new words writes, and any later save without
 * it takes away.
 */
export const AFTER_CARD_OFFICE_OPEN = true as boolean;

/**
 * Whether a TPS or a DACA case can be shared on its own, as the Privacy Policy says. While off, both are refused and shown
 * nowhere, as AFTER_CARD_TIMELINES_OPEN says above.
 */
export const STATUS_TIMELINES_OPEN = true as boolean;

/**
 * Whether every other USCIS form (scripts/data/other_forms.json: an I-90, an I-129, an N-600 and the rest) can be shared on
 * its own, as the Privacy Policy says. While off, each is refused and shown nowhere, as AFTER_CARD_TIMELINES_OPEN says above.
 */
export const OTHER_FORM_TIMELINES_OPEN = false as boolean;

/** How many people must give a country before its TPS wait shows (TPS_COUNTRY_FLOOR in scripts/lib_reported_summary.py). */
export const TPS_COUNTRY_FLOOR = 20;
