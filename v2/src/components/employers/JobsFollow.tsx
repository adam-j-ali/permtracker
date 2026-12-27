/**
 * Follow an employer's open jobs by email, under the list of them. Draws nothing until the follow is open
 * (JOBS_FOLLOW_OPEN on Convex, convex/lib/jobsFollow.ts) and nothing when that can't be read: the page never fails for it.
 */
import { api } from "../../../convex/_generated/api";
import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";

export async function JobsFollow({ slug, revalidate }: { slug: string; revalidate: number }) {
  const open = await queryStatic(api.employerAlerts.jobsOpen, {}, revalidate).catch(softFail("JobsFollow.jobsOpen", false));
  if (!open) return null;
  return (
    <div id="follow-jobs" className="mt-5 scroll-mt-28 border-2 border-border bg-card p-5 shadow-hard print:hidden sm:p-6">
      <h3 className="font-heading text-xl font-bold">Get its new jobs by email</h3>{" "}
      <div className="mt-2 max-w-2xl">
        <EmployerFollowForm slug={slug} source="employer-page-jobs" kind="jobs" />
      </div>
    </div>
  );
}
