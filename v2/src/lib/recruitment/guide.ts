/**
 * The recruitment guide's pages, in the order they're filled in on a person's own case: one subject a page. The rows on
 * the case page, the guide's progress and address, and where a mistake sends the person all read this list. The part of
 * the case form that draws each one is named beside the guide itself (recruitmentGuide/GuidePanel.tsx).
 */
import { PWD_REVIEW_FIELDS, SUPERVISED_FIELDS } from "@convex/lib/dolReviewSteps";
import { PWD_RFI_FIELDS } from "@convex/lib/perm/deadlines/pwdRfi";
import type { RecruitmentStepKey } from "@convex/lib/perm/recruitment/steps";
import type { BoldPictureName } from "@/lib/boldPictures";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { PERM_AUDIT_DAYS, PERM_DENIAL_DAYS } from "@/lib/myCase/permDays";
import { ADDITIONAL_STEPS_REQUIRED, adWords, JOB_ORDER_MIN_DAYS, NOTICE_MIN_BUSINESS_DAYS, type AdChoices, type RecruitmentPartKey } from "@/lib/perm";

export type GuidePageKey = "the-job" | "wage-request" | "job-order" | "sunday-ads" | "notice" | "extra-steps" | "filing-days" | "perm";

export interface GuidePage {
  key: GuidePageKey;
  title: string;
  /** What this is, for someone who has never heard of it. */
  about: string;
  /** `about` where the area has no Sunday paper, for the page whose sentence names Sundays. */
  aboutNoSundayPaper?: string;
  picture: BoldPictureName;
  /** Whether the recruitment step lists the page among its rows: the wage request has a step of its own on the road. */
  row?: true;
  /** The recruitment step the page fills in. */
  part?: RecruitmentPartKey;
  /** The steps whose proof the rule names, for the page to tell; the extra steps' are the ones the case chose. */
  proof?: readonly RecruitmentStepKey[];
  /** The case fields that are this page's to fill in: a mistake in one of them opens it. */
  fields: readonly (keyof CaseFormData)[];
}

/** A page in this case's words: its ads aren't Sunday ones where the area has no Sunday paper. */
export function guidePageFor(page: GuidePage, c: AdChoices): GuidePage {
  if (!c.noSundayPaper) return page;
  return { ...page, title: adWords(page.title, c), about: page.aboutNoSundayPaper ?? page.about };
}

/** The guide's name in a case page's address (recruitmentGuide/useGuideAddress.ts). */
export const RECRUITMENT_GUIDE = "recruitment";

export const FILING_DAYS_PAGE = "filing-days" satisfies GuidePageKey;
export const WAGE_PAGE = "wage-request" satisfies GuidePageKey;

export const GUIDE_PAGES: readonly GuidePage[] = [
  {
    key: "the-job",
    title: "The job",
    about: "The job your green card is for. DOL's wage levels go by its code and where it is.",
    picture: "employer",
    row: true,
    fields: ["positionTitle", "socCode", "socTitle", "jobOrderState", "isProfessionalOccupation", "jobDescription"],
  },
  {
    key: WAGE_PAGE,
    title: "Wage request",
    about: "Your employer asks DOL what the job has to pay. DOL's answer holds for 90 days to a year.",
    picture: "coins",
    fields: ["pwdCaseNumber", "pwdFilingDate", "pwdDeterminationDate", "pwdExpirationDate", "pwdWageLevel", "pwdWageAmount", "offeredWageAmount", ...PWD_RFI_FIELDS, ...PWD_REVIEW_FIELDS],
  },
  {
    key: "job-order",
    title: "Job order",
    about: `Your employer posts the job with the state's job service for at least ${JOB_ORDER_MIN_DAYS} days. Your law firm has the days.`,
    picture: "map",
    row: true,
    part: "jobOrder",
    proof: ["job_order"],
    fields: ["jobOrderStartDate", "jobOrderEndDate"],
  },
  {
    key: "sunday-ads",
    title: "Sunday ads",
    about: "Your employer runs the job in a newspaper on two different Sundays.",
    aboutNoSundayPaper: "Your employer runs the job in a newspaper twice, in the edition with the widest circulation in the area.",
    picture: "news",
    row: true,
    part: "sundayAds",
    proof: ["sunday_ad_1", "sunday_ad_2"],
    fields: ["sundayAdFirstDate", "sundayAdSecondDate", "sundayAdNewspaper", "sundayAdSecondInJournal", "sundayAdJournalName"],
  },
  {
    key: "notice",
    title: "Notice of filing",
    about: `Your employer posts a notice at work that it's filing for this job, for ${NOTICE_MIN_BUSINESS_DAYS} business days in a row.`,
    picture: "signpost",
    row: true,
    part: "notice",
    proof: ["notice_of_filing"],
    fields: ["noticeOfFilingStartDate", "noticeOfFilingEndDate"],
  },
  {
    key: "extra-steps",
    title: "Extra steps",
    about: `Only for a job that needs a bachelor's degree: ${ADDITIONAL_STEPS_REQUIRED} more ways your employer looks for workers.`,
    picture: "cap",
    row: true,
    part: "extraSteps",
    fields: ["additionalRecruitmentMethods"],
  },
  {
    key: FILING_DAYS_PAGE,
    title: "Your filing days",
    about: "The first and last day your PERM can be filed, counted from the days you added.",
    picture: "date",
    fields: [],
  },
];

/** The PERM itself, opened from its own step on the road: what comes after recruitment, so it's no page of the run above. */
export const PERM_PAGE: GuidePage = {
  key: "perm",
  title: "Your PERM",
  about: "The form your employer files with DOL once recruitment ends. DOL calls it ETA 9089.",
  picture: "stamp",
  fields: ["eta9089FilingDate", "eta9089CertificationDate", "eta9089ExpirationDate", ...PERM_AUDIT_DAYS, "rfiEntries", ...PERM_DENIAL_DAYS, ...SUPERVISED_FIELDS],
};

const ALL_PAGES: readonly GuidePage[] = [...GUIDE_PAGES, PERM_PAGE];

/** A person's own case with the guide open at one of its pages. */
export const guideHref = (caseId: string, at: GuidePageKey): string => `/cases/${caseId}?${new URLSearchParams({ guide: RECRUITMENT_GUIDE, at })}`;

export const guidePage = (key: string | null): GuidePage | undefined => ALL_PAGES.find((p) => p.key === key);

/** The page a field is on, by its name or its path ("additionalRecruitmentMethods.0.date"). */
export function guidePageOf(field: string): GuidePage | undefined {
  const name = field.split(".")[0];
  return ALL_PAGES.find((p) => (p.fields as readonly string[]).includes(name!));
}
