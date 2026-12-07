"use client";

import { isPermWageRequest } from "@/lib/flagCaseNumber";

import { BrowserPushAlert } from "./BrowserPushAlert";

/**
 * A browser notification when DOL's status for a case changes (convex/casePushAlerts.ts). For a PERM job's wage request
 * it also brings, once DOL issues the wage, each PERM case that may follow it (convex/lib/pipelineMatch.ts).
 */
export function CasePushAlert({ caseNumber, className }: { caseNumber: string; className?: string }) {
  const wage = isPermWageRequest(caseNumber);
  return (
    <BrowserPushAlert
      subscribePath="/case-alert/push"
      stopPath="/case-alert/push/stop"
      fields={{ caseNumber }}
      summary="Or a browser notification"
      explanation={
        wage
          ? "No email and no account. The browser gives this site an address for the browser alone. One notification goes out minutes after the status changes, and once DOL issues the wage, one for each PERM case that may follow it. Turn it off here or in the browser's settings."
          : "No email and no account. The browser gives this site an address for the browser alone. One notification goes out minutes after the status changes. Turn it off here or in the browser's settings."
      }
      onMessage={
        wage
          ? "This browser will be notified when DOL's status changes, and once DOL issues the wage, about a PERM case that may follow it."
          : "This browser will be notified when DOL's status changes."
      }
      className={className}
    />
  );
}
