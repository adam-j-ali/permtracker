import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { CalendarCheckIcon, CalendarPlusIcon, CalendarSlashIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Google Calendar beside a calendar's title: the offer to connect, or once connected whether the events are synced.
 * Nothing until the profile has loaded, so a connected account is never asked to connect. `quiet` draws the offer as a
 * link, where the page's own button comes first.
 */
export function GoogleSyncLink({
  profile,
  quiet = false,
  className,
}: {
  profile: { googleCalendarConnected?: boolean; calendarSyncEnabled?: boolean } | null | undefined;
  quiet?: boolean;
  className?: string;
}) {
  if (profile === undefined) return null;
  const connected = profile?.googleCalendarConnected ?? false;
  // The switch in Settings that stops events going to Google while the account stays connected.
  const on = profile?.calendarSyncEnabled ?? true;
  const link = "link inline-flex min-h-11 shrink-0 items-center gap-2 font-semibold";
  if (!connected) {
    return (
      <Link href="/settings?tab=calendar-sync" className={cn(quiet ? link : `${buttonVariants({ variant: "outline" })} min-h-11 shrink-0`, className)}>
        <CalendarPlusIcon className={quiet ? "size-5" : "size-4"} weight={quiet ? "bold" : undefined} aria-hidden="true" />
        Sync to Google Calendar
      </Link>
    );
  }
  return (
    <IntentLink href="/settings?tab=calendar-sync" className={cn(link, !quiet && "text-sm", className)}>
      {on ? <CalendarCheckIcon className="size-5 text-primary-text" aria-hidden="true" /> : <CalendarSlashIcon className="size-5 text-data-warn-ink" aria-hidden="true" />}
      {on ? "Synced to Google Calendar" : "Google Calendar sync is off"}
    </IntentLink>
  );
}
