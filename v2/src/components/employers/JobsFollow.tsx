/**
 * Follow an employer's open jobs by email, under the list of them. Draws nothing until the follow is open
 * (JOBS_FOLLOW_OPEN on Convex, convex/lib/jobsFollow.ts) and nothing when that can't be read: the page never fails for it.
 */
import { api } from "../../../convex/_generated/api";
import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
import { FollowBox } from "@/components/employers/FollowBox";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";

export async function JobsFollow({ slug, revalidate }: { slug: string; revalidate: number }) {
  const open = await queryStatic(api.employerAlerts.jobsOpen, {}, revalidate).catch(softFail("JobsFollow.jobsOpen", false));
  if (!open) return null;
  return (
    <FollowBox id="follow-jobs" title="Get its new jobs by email">
      <EmployerFollowForm slug={slug} source="employer-page-jobs" kind="jobs" />
    </FollowBox>
  );
}
