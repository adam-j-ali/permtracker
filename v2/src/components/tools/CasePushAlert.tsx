"use client";

import { longDate } from "@convex/lib/months";
import { isPermWageRequest } from "@/lib/flagCaseNumber";

import { BrowserPushAlert } from "./BrowserPushAlert";

/**
 * A browser notification when DOL's status for a case changes (convex/casePushAlerts.ts). For a PERM job's wage request
 * it also brings, once DOL issues the wage, each PERM case that may follow it (convex/lib/pipelineMatch.ts).
 */
export function CasePushAlert({
  caseNumber,
  afterIssue = false,
  expires = null,
  className,
}: {
  caseNumber: string;
  /** DOL has issued this PERM job's wage: what's left to tell is the PERM that may follow it. */
  afterIssue?: boolean;
  expires?: string | null;
  className?: string;
}) {
  const wage = isPermWageRequest(caseNumber);
  const until = expires ? `until the wage expires on ${longDate(expires) ?? expires}` : "until the wage expires";
  return (
    <BrowserPushAlert
      subscribePath="/case-alert/push"
      stopPath="/case-alert/push/stop"
      fields={{ caseNumber }}
      summary="Or a browser notification"
      explanation={
        afterIssue
          ? `No email and no account. The browser gives this site an address for the browser alone. One notification for each PERM case that may follow this wage request, ${until}. Turn it off here or in the browser's settings.`
          : wage
          ? "No email and no account. The browser gives this site an address for the browser alone. One notification goes out minutes after the status changes, and once DOL issues the wage, one for each PERM case that may follow it. Turn it off here or in the browser's settings."
          : "No email and no account. The browser gives this site an address for the browser alone. One notification goes out minutes after the status changes. Turn it off here or in the browser's settings."
      }
      onMessage={
        afterIssue
          ? "This browser will be notified about a PERM case that may follow this wage request."
          : wage
          ? "This browser will be notified when DOL's status changes, and once DOL issues the wage, about a PERM case that may follow it."
          : "This browser will be notified when DOL's status changes."
      }
      className={className}
    />
  );
}
