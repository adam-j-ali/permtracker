/**
 * The law behind changing jobs or losing one mid-case: every rule the job change check and the priority date
 * retention calculator apply, each with its citation, where to read it, and the day it was read. One place, so a rule
 * changes once.
 *
 * Read live on Sunday, November 29, 2026: the eCFR's current text (title 8 and title 20, "up to date as of
 * 11/25/2026"), the U.S. Code's 2024 edition on govinfo.gov for INA 204(j), USCIS's own pages, and the Federal
 * Register's API for any final rule on the 60-day grace period (none since the September 11, 2026 proposal).
 *
 * The 180-day arithmetic lives in ./priorityDateRetention (RETENTION_DAYS); the 60 days are here because they're a
 * rule's number with no other home.
 */

export type JobChangeRuleId =
  | "priority-date-kept"
  | "denied-no-date"
  | "withdrawal-180"
  | "closure-180"
  | "portability"
  | "supplement-j"
  | "perm-job"
  | "pwd-employer"
  | "grace"
  | "h1b-portability"
  | "grace-proposal"
  | "uscis-after-job-ends"
  | "uscis-portability-manual";

export interface JobChangeRule {
  /** The citation as a reader would look it up. */
  cite: string;
  /** What it says, in a short clause. */
  short: string;
  /** The page it was read from. */
  url: string;
  /** Whose page it is, and how current it said it was. */
  source: string;
  /** The day it was read, YYYY-MM-DD. */
  read: string;
}

const READ = "2026-11-29";
const ECFR_8 = "eCFR, title 8, current to November 25, 2026";
const ECFR_20 = "eCFR, title 20, current to November 25, 2026";

export const JOB_CHANGE_RULES: Record<JobChangeRuleId, JobChangeRule> = {
  "priority-date-kept": {
    cite: "8 CFR 204.5(e)(1) and (2)",
    short:
      "an approved I-140's priority date carries to any later EB-1, EB-2 or EB-3 petition, unless USCIS revokes the approval for fraud, a willful misrepresentation, a revoked or invalidated labor certification, or a material error",
    url: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-204/subpart-A/section-204.5#p-204.5(e)",
    source: ECFR_8,
    read: READ,
  },
  "denied-no-date": {
    cite: "8 CFR 204.5(e)(3)",
    short: "a denied petition sets no priority date",
    url: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-204/subpart-A/section-204.5#p-204.5(e)(3)",
    source: ECFR_8,
    read: READ,
  },
  "withdrawal-180": {
    cite: "8 CFR 205.1(a)(3)(iii)(C)",
    short:
      "a withdrawal leaves the I-140 approved once it's been approved 180 days or the I-485 pending 180 days. Earlier than both, it revokes it",
    url: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-205/section-205.1#p-205.1(a)(3)(iii)(C)",
    source: ECFR_8,
    read: READ,
  },
  "closure-180": {
    cite: "8 CFR 205.1(a)(3)(iii)(D)",
    short: "the same 180 days apply when the employer's business ends",
    url: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-205/section-205.1#p-205.1(a)(3)(iii)(D)",
    source: ECFR_8,
    read: READ,
  },
  portability: {
    cite: "INA 204(j), 8 U.S.C. 1154(j)",
    short: "an I-485 pending 180 days or more keeps its I-140 valid for a new job in the same or a similar occupation",
    url: "https://www.govinfo.gov/content/pkg/USCODE-2024-title8/html/USCODE-2024-title8-chap12-subchapII-partI-sec1154.htm",
    source: "U.S. Code, 2024 edition, govinfo.gov",
    read: READ,
  },
  "supplement-j": {
    cite: "8 CFR 245.25",
    short:
      "the new job offer goes to USCIS on Form I-485 Supplement J. The I-140 must be approved, or approved later, and never revoked",
    url: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-245/section-245.25",
    source: ECFR_8,
    read: READ,
  },
  "perm-job": {
    cite: "20 CFR 656.30(c)(2)",
    short: "a labor certification is valid only for its job, the worker it names and its area",
    url: "https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-C/section-656.30#p-656.30(c)(2)",
    source: ECFR_20,
    read: READ,
  },
  "pwd-employer": {
    cite: "20 CFR 656.40(a)",
    short: "the employer requests the prevailing wage determination for its job",
    url: "https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-D/section-656.40#p-656.40(a)",
    source: ECFR_20,
    read: READ,
  },
  grace: {
    cite: "8 CFR 214.1(l)(2)",
    short:
      "E-1, E-2, E-3, H-1B, H-1B1, L-1, O-1 and TN workers keep status up to 60 days in a row after the job ends, or to the end of the validity period if sooner, once per validity period, without working",
    url: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-214/subpart-A/section-214.1#p-214.1(l)(2)",
    source: ECFR_8,
    read: READ,
  },
  "h1b-portability": {
    cite: "8 CFR 214.2(h)(2)(i)(H)",
    short: "an H-1B worker can start with a new employer once it files a nonfrivolous H-1B petition, or on its start date if that's later",
    url: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-214/subpart-A/section-214.2#p-214.2(h)(2)(i)(H)",
    source: ECFR_8,
    read: READ,
  },
  "grace-proposal": {
    cite: "91 FR 57807, September 11, 2026 (proposed rule 2026-18631)",
    short: "DHS proposed ending the 60-day grace period. No final rule had been published by November 29, 2026",
    url: "https://www.federalregister.gov/d/2026-18631",
    source: "Federal Register, checked through its API",
    read: READ,
  },
  "uscis-after-job-ends": {
    cite: "USCIS, Options for Nonimmigrant Workers Following Termination of Employment",
    short:
      "the 60 days start the day after the last paid day and cover leaving by choice too. Leaving the country ends them. A pending I-485 keeps you in a period of authorized stay",
    url: "https://www.uscis.gov/working-in-the-united-states/information-for-employers-and-employees/options-for-nonimmigrant-workers-following-termination-of-employment",
    source: "USCIS, last reviewed January 24, 2025",
    read: READ,
  },
  "uscis-portability-manual": {
    cite: "USCIS Policy Manual, Volume 7, Part E, Chapter 5",
    short:
      "how USCIS counts the I-485's 180 days, treats a withdrawn I-140, and judges a similar job by its codes, duties, skills, education and pay",
    url: "https://www.uscis.gov/policy-manual/volume-7-part-e-chapter-5",
    source: "USCIS Policy Manual, last updated February 26, 2025",
    read: READ,
  },
};

/** The most days the grace period can run, counted from the day after the last paid day (8 CFR 214.1(l)(2)). */
export const GRACE_PERIOD_DAYS = 60;

/** A rule as one line: its citation, then what it says. */
export function ruleLine(id: JobChangeRuleId): string {
  const r = JOB_CHANGE_RULES[id];
  return `${r.cite}: ${r.short}`;
}

/** What the check is and isn't, said wherever it answers. */
export const JOB_CHANGE_LIMIT =
  "This matches your answers against the regulations' own text. It isn't legal advice. USCIS decides on the evidence whether a job is similar or a withdrawal came in time, and an immigration attorney reads that evidence.";
