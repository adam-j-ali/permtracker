/**
 * What State itself wrote under a month's bulletin, in plain words, with its page. One entry per bulletin month, each
 * line true to State's text: no opinion and no forecast of ours. A month with no entry shows nothing.
 */
export interface BulletinNotes {
  /** State's own page for the month's bulletin. */
  sourceUrl: string;
  lines: readonly string[];
}

export const BULLETIN_NOTES: Readonly<Record<string, BulletinNotes>> = {
  "2027-01": {
    sourceUrl:
      "https://travel.state.gov/content/travel/en/legal/visa-law0/visa-bulletin/2027/visa-bulletin-for-january-2027.html",
    lines: [
      "Fewer immigrant visas are being issued because of government actions that include Presidential Proclamations 10949 and 10998. State moved dates forward in recent months so that fiscal year 2027's visa numbers can be used.",
      "Dates may have to move back in the coming months. A category may become unavailable before the fiscal year ends if it reaches a limit.",
      "The religious workers (SR) category now runs through March 19, 2027.",
    ],
  },
};
