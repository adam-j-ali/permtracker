/**
 * Which employment-based green card categories could fit, from a few answers,
 * read against the regulation's own definitions (8 CFR 204.5, read from eCFR
 * 2026-09-26) and USCIS's national interest waiver test (Policy Manual
 * Volume 6, Part F, Chapter 5, current as of 2026-09-23). Pure and tested.
 *
 * It names categories whose DEFINITIONS match what the reader said. Whether a
 * case meets them is USCIS's decision on the evidence, and reading that
 * evidence is an attorney's job; the page says so above the answer.
 */
import type { CountryKey } from "@/lib/perm";


export type Sponsor = "employer" | "self" | "family" | "investment";
/** The job's minimum requirement, as the employer sets it on the PERM. */
export type JobRequirement = "advanced" | "bachelors" | "two-years" | "under-two";
/** The person's own highest qualification. */
export type Qualification = "advanced" | "bachelors5" | "bachelors" | "two-years" | "under-two";

export interface Answers {
  sponsor: Sponsor;
  job: JobRequirement;
  qualification: Qualification;
  /** Sustained national or international acclaim, recognized in the field. */
  acclaim: boolean;
  /** Internationally recognized as outstanding in an academic field, three years' teaching or research. */
  researcher: boolean;
  /** A year of the last three abroad as a manager or executive for the US employer's affiliate. */
  multinational: boolean;
  /** Expertise significantly above that ordinarily encountered. */
  exceptional: boolean;
  /** Work of substantial merit and national importance that the person is well positioned to advance. */
  nationalInterest: boolean;
}

export type CategoryCode = "EB1A" | "EB1B" | "EB1C" | "EB2" | "EB2NIW" | "EB3" | "EW3";

export interface Fit {
  code: CategoryCode;
  name: string;
  /** Why this matched, in the reader's own terms. */
  why: string;
  needsPerm: boolean;
  needsJobOffer: boolean;
  whoFiles: string;
  /** The rule it rests on. */
  rule: string;
  /** The visa bulletin category that sets its queue. */
  bulletin: "EB1" | "EB2" | "EB3" | "EW3";
}

/** Where the answers lead when it isn't an employment category: what it is, and our own page to open next. */
export interface OtherRoad {
  title: string;
  note: string;
  next: { href: string; label: string };
}

const OTHER_ROADS: Record<Exclude<Sponsor, "employer">, OtherRoad> = {
  family: {
    title: "A family green card has its own line",
    note: "Your relative files Form I-130 for you. A US citizen's husband, wife or unmarried child under 21 has no line to wait in, nor does a parent once the citizen is 21. Every other relative waits for a date in the visa bulletin's family lines.",
    next: { href: "/visa-bulletin/family", label: "See the family lines" },
  },
  investment: {
    title: "An investor's green card is EB-5",
    note: "You file for yourself, on Form I-526E for most investors. EB-5 has its own rules on how much you invest and the jobs it makes.",
    next: { href: "/uscis-processing-times/i-526e", label: "See EB-5 amounts and times" },
  },
  self: {
    title: "No employment category matches these answers",
    note: "Without an employer, only EB-1A and the national interest waiver are open to you, and nothing you ticked points to either. With an employer, a PERM is the usual way.",
    next: { href: "/sponsor-finder", label: "Find an employer that sponsors" },
  },
};

/** A work visa whose own definition the same answer meets. It isn't a green card, so it's never one of the fits. */
export interface WorkVisa {
  title: string;
  note: string;
  next: { href: string; label: string };
}

/** O-1A asks for the same standing as EB-1A: the small percentage at the very top of the field (8 CFR 214.2(o)(3)(ii)). */
const O1: WorkVisa = {
  title: "A work visa could fit too: O-1",
  note: "You said you're one of the top people in your field, which is what the O-1 asks for as well. It's a temporary work visa, for up to three years at a time, and a US employer or an agent files it for you. It isn't a green card, and a green card petition doesn't count against it.",
  next: { href: "/o1-visa-processing-time", label: "How long an O-1 takes" },
};

const ORDER: CategoryCode[] = ["EB1A", "EB1B", "EB1C", "EB2", "EB2NIW", "EB3", "EW3"];

/** Every code the quiz can name, in its order: the anonymous count of results accepts only these (convex/lib/quizResults.ts). */
export const CATEGORY_CODES: readonly CategoryCode[] = ORDER;

const QUAL_RANK: Record<Qualification, number> = { "under-two": 0, "two-years": 1, bachelors: 2, bachelors5: 3, advanced: 4 };
/** The lowest qualification that meets each job requirement. */
const JOB_NEEDS: Record<JobRequirement, number> = { "under-two": 0, "two-years": 1, bachelors: 2, advanced: 3 };

const FIT: Record<CategoryCode, Omit<Fit, "why">> = {
  EB1A: {
    code: "EB1A", name: "EB-1A, extraordinary ability", needsPerm: false, needsJobOffer: false,
    whoFiles: "You, or anyone on your behalf", rule: "8 CFR 204.5(h)", bulletin: "EB1",
  },
  EB1B: {
    code: "EB1B", name: "EB-1B, outstanding professor or researcher", needsPerm: false, needsJobOffer: true,
    whoFiles: "The US employer", rule: "8 CFR 204.5(i)", bulletin: "EB1",
  },
  EB1C: {
    code: "EB1C", name: "EB-1C, multinational manager or executive", needsPerm: false, needsJobOffer: true,
    whoFiles: "The US employer", rule: "8 CFR 204.5(j)", bulletin: "EB1",
  },
  EB2: {
    code: "EB2", name: "EB-2 through a PERM", needsPerm: true, needsJobOffer: true,
    whoFiles: "The US employer", rule: "8 CFR 204.5(k)", bulletin: "EB2",
  },
  EB2NIW: {
    code: "EB2NIW", name: "EB-2 national interest waiver", needsPerm: false, needsJobOffer: false,
    whoFiles: "You, or anyone on your behalf", rule: "8 CFR 204.5(k), and USCIS's three-part test from Matter of Dhanasar", bulletin: "EB2",
  },
  EB3: {
    code: "EB3", name: "EB-3, professional or skilled worker", needsPerm: true, needsJobOffer: true,
    whoFiles: "The US employer", rule: "8 CFR 204.5(l)", bulletin: "EB3",
  },
  EW3: {
    code: "EW3", name: "EB-3 Other Workers", needsPerm: true, needsJobOffer: true,
    whoFiles: "The US employer", rule: "8 CFR 204.5(l)", bulletin: "EW3",
  },
};

export function chooseCategories(a: Answers): { fits: Fit[]; notes: string[]; road: OtherRoad | null; workVisa: WorkVisa | null } {
  const fits: Fit[] = [];
  const notes: string[] = [];
  const add = (code: CategoryCode, why: string) => fits.push({ ...FIT[code], why });
  const employer = a.sponsor === "employer";
  const advancedPerson = QUAL_RANK[a.qualification] >= QUAL_RANK.bachelors5;

  if (a.acclaim) add("EB1A", "You said you're one of the top people in your field. No employer or PERM is needed.");
  if (a.researcher) {
    if (employer) add("EB1B", "You said you're a researcher or professor known outside your country, and a US employer is offering the job.");
    else notes.push("EB-1B needs a US employer offering a permanent research or tenure-track teaching position.");
  }
  if (a.multinational) {
    if (employer) add("EB1C", "You said you managed abroad for a company tied to the US employer, and are coming to manage for it here.");
    else notes.push("EB-1C needs the US employer whose affiliate you worked for abroad.");
  }

  if (employer) {
    if (QUAL_RANK[a.qualification] < JOB_NEEDS[a.job]) {
      notes.push(
        "The job requires more than you said you hold. On a PERM, the person must meet the job's own minimum requirements.",
      );
    } else if (a.job === "advanced") {
      add("EB2", "The job requires an advanced degree (or a bachelor's plus five years' progressive experience), and you hold it.");
    } else if (a.job === "bachelors" || a.job === "two-years") {
      add("EB3", a.job === "bachelors"
        ? "The job requires a bachelor's degree, which makes it a professional EB-3 job."
        : "The job requires at least two years of training or experience, which makes it a skilled-worker EB-3 job.");
    } else {
      add("EW3", "The job requires less than two years of training or experience. The job sets the category, whatever degrees you hold.");
    }
  }

  if (a.nationalInterest) {
    if (advancedPerson || a.exceptional) {
      add("EB2NIW", "You said your work matters to the US as a whole, and you hold an advanced degree or have skill well above most people's in your field. No employer or PERM is needed.");
    } else {
      notes.push("A national interest waiver is an EB-2 route, so it needs an advanced degree or exceptional ability first.");
    }
  }

  // A job needing an advanced degree also supports EB-3: a second I-140 on the
  // same PERM keeps the original priority date (8 CFR 204.5(e)).
  if (fits.some((f) => f.code === "EB2")) {
    add("EB3", "A job requiring an advanced degree also meets EB-3, so a second I-140 in EB-3 can be filed on the same PERM, keeping the priority date.");
  }

  // A relative or an investment is a road of its own whatever else fits; "yourself" needs one only when nothing does.
  const road = a.sponsor === "employer" || (a.sponsor === "self" && fits.length > 0) ? null : OTHER_ROADS[a.sponsor];

  fits.sort((x, y) => ORDER.indexOf(x.code) - ORDER.indexOf(y.code));
  return { fits, notes, road, workVisa: a.acclaim ? O1 : null };
}

/** The newest bulletin's final action dates, as the green card quiz shows each fit's line (null without one). */
export function latestChooserBulletin(
  rows: readonly { bulletinMonth: string; finalAction: unknown }[],
): { month: string; finalAction: Record<string, Partial<Record<CountryKey, string>>> } | null {
  // Indexed, not `.at(-1)`: Convex typechecks this file too (its count reads CATEGORY_CODES), against ES2021.
  const latest = rows[rows.length - 1];
  if (!latest?.finalAction || typeof latest.finalAction !== "object") return null;
  return { month: latest.bulletinMonth, finalAction: latest.finalAction as Record<string, Partial<Record<CountryKey, string>>> };
}
