import type { ReactNode } from "react";
import { WarningIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { NVC_INQUIRY_URL, POST_STATUS_READ_ON, postStatusOf } from "@/lib/consular/postStatus";
import { lastChangeOf, type PostStateChange } from "@/lib/consular/postStatusHistory";
import { longDate } from "@convex/lib/months";
import { cn } from "@/lib/utils";

/**
 * A caution beside a consulate that isn't holding immigrant visa interviews (src/lib/consular/postStatus.ts): State's
 * position, the post it sends these cases to, and NVC's form for a transfer. Nothing for a post that's holding them.
 * Once a change at the post has been seen, it says since when, by the day State's page was read, and a post that
 * came off the list says so. `forCase`: on a person's own case, it speaks to them ("your case"); on the consulate's public page, to anyone.
 */
export function PostStatusNote({ slug, forCase = false, className, changes }: { slug: string | null | undefined; forCase?: boolean; className?: string; /** The dated record; given only in tests. */ changes?: readonly PostStateChange[] }): ReactNode {
  const s = postStatusOf(slug);
  const change = lastChangeOf(slug, changes);
  const since = change ? `Since about ${longDate(change.on)}, the day we first read it on State's page.` : null;
  if (!s) {
    return change ? (
      <p className={cn("text-base", className)}>
        <KeepWhole>{`State's page no longer says immigrant visa interviews are suspended here. ${since}`}</KeepWhole>
      </p>
    ) : null;
  }
  const headline =
    s.state === "limited"
      ? `The US embassy or consulate in ${s.name} has only limited visa processing now.`
      : `The US embassy or consulate in ${s.name} isn't holding immigrant visa interviews now.`;
  const goTo = s.goTo ? `State sends immigrant visa cases from there to ${s.goTo}.` : s.state === "closed" ? "State names no other post for these cases yet." : null;
  const transfer =
    s.transfer === "automatic" && s.goTo
      ? `NVC moves a case still waiting there to ${s.goTo} on its own.`
      : forCase
        ? "You may submit an NVC inquiry to request to transfer your case to another post."
        : "An applicant may submit an NVC inquiry to request a transfer to another post.";
  return (
    <div role="note" aria-label="Consulate status" className={cn("flex gap-3 border-2 border-data-warn-ink bg-data-warn/10 p-4 text-base", className)}>
      <WarningIcon className="mt-0.5 size-5 shrink-0" weight="bold" aria-hidden="true" />{" "}
      <div className="min-w-0 space-y-2">
        <p className="font-semibold">
          <KeepWhole>{headline}</KeepWhole>
        </p>{" "}
        <p>
          <KeepWhole>{[s.said, goTo].filter(Boolean).join(" ")}</KeepWhole>
        </p>{" "}
        <p>
          <KeepWhole>{transfer}</KeepWhole>{" "}
          <NewTabLink href={NVC_INQUIRY_URL} className="min-h-11 font-semibold">
            {"NVC's Public Inquiry Form"}
          </NewTabLink>
        </p>{" "}
        {since ? <p>{since}</p> : null}{" "}
        <p className="text-sm text-muted-foreground">
          <NewTabLink href={s.source} className="min-h-11">
            {`From the State Department's page, read ${longDate(POST_STATUS_READ_ON) ?? POST_STATUS_READ_ON}`}
          </NewTabLink>
        </p>
      </div>
    </div>
  );
}
