"use client";

import { lookFor, onceActed, stepAfter } from "@/lib/stepAfter";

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
  /** DOL has finished with this filing (src/lib/stepAfter.ts): what's left to tell is the next one that may follow it. */
  afterIssue?: boolean;
  expires?: string | null;
  className?: string;
}) {
  const step = stepAfter(caseNumber);
  return (
    <BrowserPushAlert
      subscribePath="/case-alert/push"
      stopPath="/case-alert/push/stop"
      fields={{ caseNumber }}
      summary="Or a browser notification"
      explanation={
        afterIssue && step
          ? `No email and no account. The browser gives this site an address for the browser alone. One notification for each ${step.nextNoun} that may follow this ${step.first}, ${lookFor(step, expires)}. Turn it off here or in the browser's settings.`
          : step
          ? `No email and no account. The browser gives this site an address for the browser alone. One notification goes out minutes after the status changes, and ${onceActed(step)}one for each ${step.nextNoun} that may follow it. Turn it off here or in the browser's settings.`
          : "No email and no account. The browser gives this site an address for the browser alone. One notification goes out minutes after the status changes. Turn it off here or in the browser's settings."
      }
      onMessage={
        afterIssue && step
          ? `This browser will be notified about ${step.next} that may follow this ${step.first}.`
          : step
          ? `This browser will be notified when DOL's status changes, and ${onceActed(step)}about ${step.next} that may follow it.`
          : "This browser will be notified when DOL's status changes."
      }
      className={className}
    />
  );
}
