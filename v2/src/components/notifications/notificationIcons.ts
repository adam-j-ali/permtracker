/** The icon each kind of notification is drawn with, in the list and in the dropdown. */

import { ArrowsClockwiseIcon, CalendarIcon, ClockIcon, InfoIcon, WarningIcon } from "@phosphor-icons/react/ssr";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import type { NotificationType } from "@convex/lib/notificationHelpers";

export const NOTIFICATION_ICONS: Record<NotificationType, PhosphorIcon> = {
  deadline_reminder: CalendarIcon,
  status_change: ArrowsClockwiseIcon,
  rfe_alert: WarningIcon,
  rfi_alert: WarningIcon,
  auto_closure: ClockIcon,
  system: InfoIcon,
};
