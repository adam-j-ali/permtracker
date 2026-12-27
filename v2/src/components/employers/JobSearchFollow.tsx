/**
 * Follow the search on the sponsor finder's open jobs by email, filled in from what the person is looking at. Draws
 * nothing until the follow is open (convex/lib/jobsFollow.ts) and nothing when that can't be read: the page never fails
 * for it.
 */
import { api } from "../../../convex/_generated/api";
import { EmployerFollowForm } from "@/components/employers/EmployerFollowForm";
import { FollowBox } from "@/components/employers/FollowBox";
import { queryStatic } from "@/lib/convexStatic";
import type { OpenJobsFilters } from "@/lib/openJobs";
import { softFail } from "@/lib/softRead";

export const FOLLOW_SEARCH_ID = "follow-search";

/** Whether the form can be offered. */
export const jobSearchFollowOpen = (revalidate: number): Promise<boolean> =>
  queryStatic(api.employerAlerts.jobSearchesOpen, {}, revalidate).catch(softFail("JobSearchFollow.jobSearchesOpen", false));

export function JobSearchFollow({ f }: { f: OpenJobsFilters }) {
  const search = { title: f.title, place: f.place === "unclear" ? null : f.place, says: f.says };
  return (
    <FollowBox id={FOLLOW_SEARCH_ID} title="Get new matching jobs by email">
      {/* A choice on the page is a new address, which this starts over from. */}
      <EmployerFollowForm key={JSON.stringify(search)} source="sponsor-finder-jobs" kind="search" search={search} />
    </FollowBox>
  );
}
