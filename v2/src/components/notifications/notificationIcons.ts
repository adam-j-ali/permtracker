/** The icon each kind of notification is drawn with, in the list and in the dropdown. */

import { ArrowsClockwiseIcon, CalendarIcon, ClockIcon, InfoIcon, WarningIcon } from "@phosphor-icons/react/ssr";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { NotificationType, PriorityLevel } from "@convex/lib/notificationHelpers";

export const NOTIFICATION_ICONS: Record<NotificationType, PhosphorIcon> = {
  deadline_reminder: CalendarIcon,
  status_change: ArrowsClockwiseIcon,
  rfe_alert: WarningIcon,
  rfi_alert: WarningIcon,
  auto_closure: ClockIcon,
  system: InfoIcon,
};

/** The icon's square, filled by what the notice means: red once urgent, yellow for a date or a request to answer, blue
 * for news, grey otherwise. Black reads on each fill in both themes, save the dark slate (DESIGN_SYSTEM, Colour). */
const TYPE_FILL: Record<NotificationType, string> = {
  deadline_reminder: "bg-data-warn text-black",
  status_change: "bg-data-info text-black",
  rfe_alert: "bg-data-warn text-black",
  rfi_alert: "bg-data-warn text-black",
  auto_closure: "bg-muted text-foreground",
  system: "bg-muted text-foreground",
};

export function noticeFill(type: NotificationType, priority: PriorityLevel): string {
  return priority === "urgent" ? "bg-data-bad text-black" : TYPE_FILL[type];
}
