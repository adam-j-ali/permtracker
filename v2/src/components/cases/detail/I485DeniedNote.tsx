import type { ReactNode } from "react";

import { longDate } from "@convex/lib/months";
import { MOTION_DAYS, MOTION_MAIL_DAYS, motionDeadline } from "@convex/lib/perm/calculators/motionDeadline";
import { KeepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";
import { MotionWaitLink } from "./MotionWaitLink";

const day = (d: string) => longDate(d) ?? d;

/**
 * What can come after a denied I-485: the one next step, then the motion and its last day (convex/lib/perm/calculators/motionDeadline.ts, with
 * the regulations it's read from), filing again, and the stay to ask a lawyer about. No odds: USCIS publishes none for
 * one case. Nothing once the case holds an approval, which a reversed denial ends in.
 */
export function I485DeniedNote({ caseData, className }: { caseData: Record<string, unknown>; className?: string }): ReactNode {
  const denied = typeof caseData.i485DenialDate === "string" ? caseData.i485DenialDate : null;
  const last = caseData.i485ApprovalDate ? null : motionDeadline(denied);
  if (!denied || !last) return null;
  const today = readerToday();
  const mailed = last.dueIfMailed !== last.due ? `, or ${day(last.dueIfMailed)} if USCIS mailed the decision` : "";
  const when =
    today > last.dueIfMailed
      ? `The ${MOTION_DAYS} days for a motion ended on ${day(last.dueIfMailed)}. USCIS can still take a late motion to reopen when the delay was reasonable and beyond the applicant's control.`
      : `USCIS has to receive the motion by ${day(last.due)}${mailed}: ${MOTION_DAYS} days from the date on the decision, ${MOTION_MAIL_DAYS} more for mail.`;
  const items: { title: string; body: ReactNode }[] = [
    {
      title: "Ask USCIS to look again",
      body: (
        <>
          <KeepWhole>{`This is a motion to reopen or reconsider, on Form I-290B. ${when}`}</KeepWhole>{" "}
          <NewTabLink href="https://www.uscis.gov/i-290b" className="link">
            <KeepWhole>Form I-290B at USCIS</KeepWhole>
          </NewTabLink>
          {". "}
          <MotionWaitLink />
        </>
      ),
    },
    {
      title: "There's no appeal",
      body: <KeepWhole>A denied I-485 can&apos;t be appealed. In removal proceedings, most people can ask the immigration judge to decide the I-485 again.</KeepWhole>,
    },
    {
      title: "File again",
      body: <KeepWhole>A new I-485 needs what the first one did: an underlying petition, a visa number that&apos;s available and a fix for what the decision named.</KeepWhole>,
    },
    {
      title: "Check the right to stay first",
      body: (
        <>
          If staying in the US rested on the pending <KeepWhole>I-485</KeepWhole>, ask a lawyer right away, and before any travel. Days after an authorized stay ends can count as
          unlawful presence, and more than 180 of them can keep a person out for three years after leaving.{" "}
          <NewTabLink href="https://www.uscis.gov/laws-and-policy/other-resources/unlawful-presence-and-inadmissibility" className="link">
            Unlawful presence at USCIS
          </NewTabLink>{" "}
          <NewTabLink href="/tools/unlawful-presence" className="link">
            Count your days
          </NewTabLink>
        </>
      ),
    },
  ];
  return (
    <section aria-label="What can come after a denial" className={cn("border-2 border-border bg-tint p-4 text-base leading-relaxed", className)}>
      <h3 className="font-heading text-lg font-bold">What can come next</h3>{" "}
      <p className="mt-2 font-semibold">
        <KeepWhole>
          {today > last.dueIfMailed
            ? "The next step: ask an immigration attorney whether to file a new I-485, and about the right to stay until then."
            : `The next step: take the decision to an immigration attorney now, well before ${day(last.due)}.`}
        </KeepWhole>
      </p>{" "}
      <ul className="mt-2 space-y-3">
        {items.map((i) => (
          <li key={i.title}>
            <span className="block font-semibold">{i.title}</span> <span className="block">{i.body}</span>{" "}
          </li>
        ))}
      </ul>
    </section>
  );
}
