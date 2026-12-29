/**
 * The Convex reads that tell a prerendered page whether a feature's switch is on. queryStatic (./convexStatic.ts) keeps
 * each answer as long as the page (up to 30 days), so a switch turned on between two releases would stay unseen until
 * the next build. /api/revalidate-switches marks these answers stale right after a switch changes.
 */
export const SWITCH_READS = [
  "consularReports:extrasOpen",
  "consularReports:petitionOpen",
  "employerAlerts:courtOpen",
  "employerAlerts:firmOpen",
  "employerAlerts:h1bOpen",
  "employerAlerts:jobSearchesOpen",
  "employerAlerts:jobsOpen",
  "monthAlerts:consulateOpen",
  "monthAlerts:isOpen",
  "myRoad:ownRecruitmentRemindersOpen",
  "policyAlerts:i485Open",
  "policyAlerts:tpsOpen",
  "postedAlerts:visaWaitOpen",
] as const;
