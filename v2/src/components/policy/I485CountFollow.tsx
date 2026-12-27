import { I485_COUNT_FOLLOW } from "@convex/lib/policyGroups";
import { api } from "@convex/_generated/api";
import { PolicySignup } from "@/components/policy/PolicySignup";
import { KeepWhole } from "@/components/ui/keep-whole";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";

/** The window of the two pages that draw it (queryStatic keeps a read as long as its page). */
const PAGE_WINDOW = 86_400;

/**
 * An email the day USCIS posts a new count of pending I-485s, on the place in line page and in the inventory guide.
 * Nothing until the Convex setting I485_FOLLOW_OPEN is on.
 */
export async function I485CountFollow({ className = "not-prose prose-reset my-6" }: { className?: string }) {
  const open = await queryStatic(api.policyAlerts.i485Open, {}, PAGE_WINDOW).catch(softFail("i485.followOpen", false));
  if (!open) return null;
  return (
    <PolicySignup title="Email me when the next count comes out" groups={[I485_COUNT_FOLLOW]} source="i485-count" cta="i485-count-follow" className={className}>
      <p className="mt-2 text-base">
        <KeepWhole>USCIS posts its count of pending I-485s with no set day. We check every day, and write when there&apos;s a new one.</KeepWhole>
      </p>
    </PolicySignup>
  );
}
