import { getEmployerStarts } from "@/lib/db/employerStarts";
import { softFail } from "@/lib/softRead";
import { longDate } from "@convex/lib/months";

/**
 * An employer's last PERM filing day on record, inside an article's table cell, read when the page is rendered (the
 * same read as the employer's own page), so it is never typed. Without the figure the cell says where to find it.
 */
export async function LastPermFiling({ slug }: { slug: string }) {
  const starts = await getEmployerStarts(slug).catch(softFail("LastPermFiling", null));
  return <>{starts?.newestPerm ? longDate(starts.newestPerm) : "on the employer's page"}</>;
}
