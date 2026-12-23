import Link from "next/link";
import type { ReactNode } from "react";

import { DolNow } from "@/components/content/DolNow";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { formatInt, formatShareOf } from "@/lib/format";

/**
 * What follows a PERM status, past the meaning, the clock and the rule its entry on /perm-case-statuses already gives:
 * what the letter asks for, what DOL does in practice, and how such cases have ended. One page answers what a status
 * means, so this detail lives in the status's own row (the guide that held it forwards to the page).
 *
 * Every figure typed here carries the day it was measured. The analyst review share is read live from the census.
 */

const P = "mt-2 text-sm leading-relaxed text-soft";

/** The live count at analyst review and every PERM case waiting on a decision, or null when the census is missing. */
export interface QueueShare {
  n: number;
  total: number;
}

export function PermStatusMore({ status, queue }: { status: string; queue: QueueShare | null }): ReactNode {
  switch (status) {
    case "ANALYST REVIEW":
      return (
        <p className={P}>
          Nothing has been asked of the employer.
          {queue && queue.total > 0
            ? ` Of the ${formatInt(queue.total)} PERM cases waiting on a decision, ${formatInt(queue.n)} are here (${formatShareOf(queue.n, queue.total)}).`
            : ""}{" "}
          <DolNow show="queue" />
        </p>
      );
    case "APPLICATION ON HOLD":
      return (
        <p className={P}>
          On November 1, 2026, 1,831 of the 2,880 cases on hold belonged to one employer, so a count of this status that
          reads like a program-wide pattern is mostly one company&apos;s filings. Most were filed in January 2026, a month
          DOL&apos;s normal queue hadn&apos;t reached on October 15, 2026.{" "}
          <Link href="/guides/perm-application-on-hold-meaning" className="link">
            What application on hold means
          </Link>{" "}
          has what&apos;s known about it.
        </p>
      );
    case "RFI ISSUED":
      return (
        <>
          <p className={P}>
            In practice DOL gives 30 days, as OFLC said at a stakeholder session on September 27, 2024, and{" "}
            <Link href="/guides/perm-rfi-issued-what-to-do" className="link">
              the guide to answering an RFI
            </Link>{" "}
            has the details. Go by the date printed on the letter.
          </p>{" "}
          <p className={P}>
            An RFI reads as bad news, and most end well. Of the RFIs on record that had reached a decision by November 1,
            2026, 85% were certified, 2,452 of 2,882. Half of the ones that resolved did so within 33 days. Both figures
            describe a group of cases. Neither is a schedule for any single one. For the days at each step after an RFI,
            read{" "}
            <Link href="/guides/perm-rfi-response-time" className="link">
              PERM RFI response time
            </Link>
            .
          </p>
        </>
      );
    case "PENDING AUDIT RESPONSE":
      return (
        <>
          <p className={P}>
            The audit letter asks for the documentation behind the application: the recruitment report, the tear sheets,
            the notice of filing, the resumes, and the reason each U.S. applicant was rejected. The 30 days run from the
            date on the letter, whatever day it arrives.
          </p>{" "}
          <p className={P}>
            Audited cases wait in their own queue, apart from analyst review. DOL printed where that queue stood until
            October 31, 2026, and prints no audit figure now.
          </p>
        </>
      );
    case "SUPERVISED RECRUITMENT":
      return (
        <p className={P}>
          There are two clocks, both 30 days: the draft advertisement within 30 days of being notified, and the
          recruitment report within 30 days of the Certifying Officer asking for it. Applicants send their resumes to the
          officer, who refers them to the employer.
        </p>
      );
    case "NORD ISSUED":
      return (
        <p className={P}>
          DOL spelled the name out in{" "}
          <NewTabLink inline href="https://www.federalregister.gov/citation/91-FR-73916">
            a proposed rule on November 17, 2026
          </NewTabLink>
          . Every one of the 547 cases our daily check saw reach this status by December 22, 2026 came from a request for
          reconsideration.
        </p>
      );
    case "CERTIFIED":
      return <p className={P}>The 180 days have no extensions.</p>;
    case "DENIED":
      return (
        <p className={P}>
          A request for review is sent to the officer who denied the case rather than to the board directly. The board
          reviews the record the decision was made on, so the request is a legal argument, and new evidence can&apos;t be
          added to fix what the denial was based on.
        </p>
      );
    default:
      return null;
  }
}

/** The Nov 1 2026 scan of every pending PERM case: how old a case tends to be when it's found at each stage. */
export const STAGE_AGES = [
  { status: "ANALYST REVIEW", label: "Analyst review", cases: 80_233, median: 129, from: 27, to: 264 },
  { status: "APPLICATION ON HOLD", label: "Application on hold", cases: 2_880, median: 276, from: 72, to: 305 },
  { status: "RFI ISSUED", label: "RFI issued", cases: 623, median: 321, from: 292, to: 358 },
  { status: "RECONSIDERATION APPEALS", label: "Reconsideration appeals", cases: 2_632, median: 527, from: 404, to: 689 },
  { status: "NORD ISSUED", label: "NORD issued", cases: 133, median: 683, from: 640, to: 727 },
  { status: "BALCA APPEALS", label: "BALCA appeals", cases: 898, median: 859, from: 684, to: 1_081 },
] as const;

/** What no status word can say, from the page's own limits. */
export const STATUS_LIMITS = [
  "DOL publishes a status without its reasoning, so a status won't say why DOL acted. The letter the employer got says more than any status word.",
  "A status can't tell you how long your case will sit where it is. This page's age table shows where a status appears. It doesn't show how long the status lasts, because a snapshot can't watch a case enter or leave a stage.",
  "That same snapshot can't show whether RFIs are becoming more common. Counting cases at a stage today is possible. Counting arrivals last month isn't.",
  "No rate says whether your case will be pulled for an RFI or an audit. Measured rates describe named groups. Belonging to a group with a 9% rate doesn't make a case 9% likely. This site deliberately has no blended risk score anywhere, because the factors aren't independent.",
  "Changes from the last few hours may not show yet. The counts are refreshed once a day, and DOL is the authority for any single case.",
] as const;
