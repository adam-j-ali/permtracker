import { IntentLink } from "@/components/ui/intent-link";
import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole } from "@/components/ui/keep-whole";
import { UpdatesView } from "@/components/updates/UpdatesView";
import { readUpdates } from "@/lib/db/reportedSummary";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { softFail } from "@/lib/softRead";
import { updatesHref, type UpdatesGroup } from "@/lib/updateFigures";
import { groupWords } from "@/lib/updateGroups";
import { cn } from "@/lib/utils";
import { shareTimelineHref } from "@convex/lib/timelineShareRoads";

export const ADD_UPDATES_HREF = shareTimelineHref();

/**
 * A page's own slice of the account updates people report: this group's figures, "add yours" and the way to the whole
 * picture. Nothing until the group has five people, so a small office says nothing.
 */
export async function UpdatesHere({ group, className }: { group: UpdatesGroup; className?: string }) {
  const figures = await readUpdates(group).catch(softFail("updatesHere", null));
  if (!figures) return null;
  const words = groupWords(group);
  return (
    <section id="account-updates" aria-labelledby="account-updates-h" className={cn("mt-12 max-w-4xl scroll-mt-28", className)}>
      <h2 id="account-updates-h" className={SECTION_TITLE}>
        <KeepWhole>{`Silent updates and codes${words ? ` ${words}` : ""}`}</KeepWhole>
      </h2>{" "}
      <div className="mt-3">
        <UpdatesView figures={figures} heading="h3" />
      </div>{" "}
      <NextTool href={ADD_UPDATES_HREF}>Add your updates</NextTool>{" "}
      <IntentLink href={updatesHref(group)} className="link mt-2 inline-flex min-h-11 items-center font-bold">
        All silent updates, by office, category and country
      </IntentLink>
    </section>
  );
}
