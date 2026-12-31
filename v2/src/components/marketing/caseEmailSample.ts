import type { CaseStatusChangedProps } from "@/emails/CaseStatusChanged";
import { statusMeaning } from "@/lib/caseStatusVocabulary";
import { SITE_URL } from "@/lib/constants/site";

/**
 * The alerts page's picture of the email is the case alert's own template (src/emails/CaseStatusChanged.tsx) drawn from
 * this sample, so the page can't show an email the product doesn't send. The case is made up and the page says so.
 *
 * To take it again after the template changes: `CASE_EMAIL_OUT=<file>.html pnpm vitest run --project components
 * src/components/marketing/__tests__/caseEmailSample.test.tsx`, then a browser captures the top of it at 640px wide,
 * in both colour schemes, down to the end of its button.
 */
export const CASE_EMAIL_SAMPLE: CaseStatusChangedProps = {
  caseNumber: "G-100-26070-123456",
  employerName: "Example Systems, Inc.",
  jobTitle: "Software Engineer",
  fromStatus: "ANALYST REVIEW",
  toStatus: "CERTIFIED",
  tone: "live",
  isFinal: true,
  meaning: statusMeaning("CERTIFIED"),
  observedAt: "November 12, 2026",
  contextRows: [],
  contextProvenance: "",
  caseUrl: `${SITE_URL}/perm-case-status?case=G-100-26070-123456`,
  unsubscribeUrl: `${SITE_URL}/email-preferences`,
};

export const CASE_EMAIL_SHOTS = {
  light: { src: "/images/alerts/case-email-light.webp", width: 1280, height: 1014 },
  dark: { src: "/images/alerts/case-email-dark.webp", width: 1280, height: 1014 },
};

export const CASE_EMAIL_ALT =
  "An example email for a sample case at Example Systems, Inc. Its heading says your PERM case is certified. The status was Analyst Review and is now Certified, with what that means and a button to open the case.";
