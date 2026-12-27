"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { BellIcon, CheckCircleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ReceiptAlertControl } from "@/components/receipts/ReceiptParts";
import { KeepWhole } from "@/components/ui/keep-whole";
import { caseNumberAlert } from "@/lib/greenCard/caseMail";
import type { MyRoadStep } from "@/lib/myCase/road";

/** The form a promise of an email names ("your I-821D", "your work permit"): its receipt is the one that must be watched. */
export function formNamed(line: string): string | null {
  return line.match(/\b[IN]-\d{3}[A-Z]?\b/)?.[0] ?? (/work permit/.test(line) ? "I-765" : null);
}

type Mail = "on" | "pending" | "off";

/**
 * What the step the person is at will do by email, said only as far as it's true: on, the promise; waiting for its
 * confirmation, that; off, the switch. A step nothing is watched on (no receipt saved, the visa line, a consulate)
 * makes no promise.
 */
export function StepEmail({ caseId, caseData, step, line }: { caseId: Id<"cases">; caseData: Record<string, unknown>; step: MyRoadStep; line: string }): ReactNode {
  const dol = step.key === "perm" || step.key === "pwd";
  const list = useQuery(api.caseReceipts.forCase, dol ? "skip" : { caseId });
  const prefs = useQuery(api.emailPrefs.mine, dol ? {} : "skip");
  const profile = useQuery(api.users.currentUserProfile, dol ? {} : "skip");
  if (dol) {
    const number = step.key === "pwd" ? (caseData.pwdCaseNumber ?? caseData.caseNumber) : caseData.caseNumber;
    if (typeof number !== "string" || !number || !prefs || !profile) return null;
    const mail = caseNumberAlert({ watchEnabled: caseData.watchEnabled !== false }, number, {
      follows: prefs.caseAlerts,
      statusEmails: profile.emailNotificationsEnabled && profile.emailStatusUpdates,
    });
    return (
      <Row mail={mail} line={mail === "off" ? "Emails about this case are off." : line}>
        {mail === "off" ? (
          <Link href="/settings?tab=notifications" className="link inline-flex min-h-11 items-center font-semibold">
            Your alert settings
          </Link>
        ) : null}
      </Row>
    );
  }
  // Asylum's reminders are our own, before a day the case holds: no receipt to watch.
  if (step.key === "asylum") return <Row mail="on" line={line} />;
  const form = formNamed(line);
  const item = form ? list?.receipts.find((r) => r.form === form) : undefined;
  if (!list || !item) return null;
  const mail = item.watch.state;
  return (
    <Row mail={mail} line={mail === "off" ? `Get an email when your ${form === "I-765" ? "work permit" : form} changes.` : line}>
      {mail === "off" ? <ReceiptAlertControl item={item} canWatch={list.canWatch} /> : null}
    </Row>
  );
}

function Row({ mail, line, children }: { mail: Mail; line: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 bg-tint px-4 py-3 sm:px-5">
      <p className="flex min-w-0 flex-1 basis-64 items-center gap-3 text-base font-semibold">
        {mail === "on" ? (
          <CheckCircleIcon className="size-6 shrink-0 text-primary-text" weight="fill" aria-hidden="true" />
        ) : (
          <BellIcon className="size-6 shrink-0" weight="bold" aria-hidden="true" />
        )}{" "}
        <span className="min-w-0">
          <KeepWhole>{mail === "pending" ? "Check your inbox to confirm the email alert." : line}</KeepWhole>
        </span>
      </p>{" "}
      {children}
    </div>
  );
}
