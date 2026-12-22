/**
 * The documents the step figures are built from (src/lib/caseStepFigures.ts), as the database stores them: USCIS's
 * posting (perm_docs 'uscis_posted_times') and people's reported summaries (reported_summary, by key). The Monday
 * email's decision line tests build the app's figures and the email's from these same documents.
 */

const reported = (id: string, group: string, n: number, median: number, p25: number, p75: number) => ({
  id,
  label: "",
  group,
  verified: false,
  n,
  windowDays: 365,
  median,
  p25,
  p75,
  before: null,
  allTime: n,
  months: [],
});

/**
 * USCIS's December 1 posting: the employment-based I-485 at two field offices, 9.5 and 24 months; an immediate
 * relative's I-130 at field offices and the National Benefits Center, 29.5 and 51.5; an EB-1A's I-140, 36.
 */
export const POSTED_JSON = JSON.stringify({
  published: "2026-12-01",
  postings: ["2026-11-03", "2026-12-01"],
  longestGapDays: 40,
  newest: [
    { form: "I-485", subtype: "131A", office: "PHI", posted: 9.5, label: "Employment-based adjustment applications", officeLabel: "Philadelphia PA" },
    { form: "I-485", subtype: "131A", office: "NYC", posted: 24, label: "Employment-based adjustment applications", officeLabel: "New York City NY" },
    { form: "I-130", subtype: "134A-IR", office: "FOD", posted: 29.5, label: "U.S. citizen filing for a spouse, parent, or child under 21", officeLabel: "All Field Offices" },
    { form: "I-130", subtype: "134A-IR", office: "NBC", posted: 51.5, label: "U.S. citizen filing for a spouse, parent, or child under 21", officeLabel: "National Benefits Center" },
    { form: "I-140", subtype: "136A-E11", office: "SCD", posted: 36, label: "Extraordinary ability (E11)", officeLabel: "Service Center Operations (SCOPS)" },
  ],
  series: [],
});

/** reported_summary's bodies by key: employment cases ("all"), family cases, and Philadelphia's own of each. */
export const SUMMARY_BODIES: Readonly<Record<string, string>> = {
  all: JSON.stringify({
    today: "2026-12-13",
    steps: [reported("i485-gc", "i485", 37, 410, 360, 470), reported("i140-regular", "i140", 25, 200, 150, 260), reported("i140-premium", "i140", 30, 12, 8, 15)],
    side: [reported("rfe-decision", "i140", 12, 60, 40, 90), reported("i485-rfe-decision", "i485", 12, 60, 40, 90)],
  }),
  family: JSON.stringify({ today: "2026-12-13", steps: [reported("i485-gc", "i485", 21, 300, 250, 340)] }),
  "office:PHI": JSON.stringify({ today: "2026-12-13", cases: 40, steps: [reported("i485-gc", "i485", 13, 113, 90, 150)] }),
  "office-family:PHI": JSON.stringify({ today: "2026-12-13", cases: 9, steps: [reported("i485-gc", "i485", 9, 200, 150, 260)] }),
};
