/**
 * The recruitment guide's pages, in the order they're filled in on a person's own case: one subject a page. The rows on
 * the case page, the guide's progress and address, and where a mistake sends the person all read this list. The part of
 * the case form that draws each one is named beside the guide itself (recruitmentGuide/GuidePanel.tsx).
 */
import type { BoldPictureName } from "@/lib/boldPictures";
import type { CaseFormData } from "@/lib/forms/case-form-schema";
import { ADDITIONAL_STEPS_REQUIRED, JOB_ORDER_MIN_DAYS, NOTICE_MIN_BUSINESS_DAYS, type RecruitmentPartKey } from "@/lib/perm";

export type GuidePageKey = "job-order" | "sunday-ads" | "notice" | "extra-steps" | "filing-days";

export interface GuidePage {
  key: GuidePageKey;
  title: string;
  /** What this is, for someone who has never heard of it. */
  about: string;
  picture: BoldPictureName;
  /** The recruitment step the page fills in; none on the last page, which only answers. */
  part?: RecruitmentPartKey;
  /** The case fields asked on the page. */
  fields: readonly (keyof CaseFormData)[];
}

export const FILING_DAYS_PAGE = "filing-days" satisfies GuidePageKey;

export const GUIDE_PAGES: readonly GuidePage[] = [
  {
    key: "job-order",
    title: "Job order",
    about: `Your employer posts the job with the state's job service for at least ${JOB_ORDER_MIN_DAYS} days. Your law firm has the days.`,
    picture: "map",
    part: "jobOrder",
    fields: ["jobOrderStartDate", "jobOrderEndDate", "jobOrderState"],
  },
  {
    key: "sunday-ads",
    title: "Sunday ads",
    about: "Your employer runs the job in a newspaper on two different Sundays.",
    picture: "news",
    part: "sundayAds",
    fields: ["sundayAdFirstDate", "sundayAdSecondDate", "sundayAdNewspaper", "sundayAdSecondInJournal", "sundayAdJournalName"],
  },
  {
    key: "notice",
    title: "Notice of filing",
    about: `Your employer posts a notice at work that it's filing for this job, for ${NOTICE_MIN_BUSINESS_DAYS} business days in a row.`,
    picture: "signpost",
    part: "notice",
    fields: ["noticeOfFilingStartDate", "noticeOfFilingEndDate"],
  },
  {
    key: "extra-steps",
    title: "Extra steps",
    about: `Only for a job that needs a bachelor's degree: ${ADDITIONAL_STEPS_REQUIRED} more ways your employer looks for workers.`,
    picture: "cap",
    part: "extraSteps",
    fields: ["isProfessionalOccupation", "additionalRecruitmentMethods"],
  },
  {
    key: FILING_DAYS_PAGE,
    title: "Your filing days",
    about: "The first and last day your PERM can be filed, counted from the days you added.",
    picture: "date",
    fields: [],
  },
];

export const guidePage = (key: string | null): GuidePage | undefined => GUIDE_PAGES.find((p) => p.key === key);

/** The page a field is on, by its name or its path ("additionalRecruitmentMethods.0.date"). */
export function guidePageOf(field: string): GuidePage | undefined {
  const name = field.split(".")[0];
  return GUIDE_PAGES.find((p) => (p.fields as readonly string[]).includes(name!));
}
