import { IntentLink } from "@/components/ui/intent-link";
import { LinkPending } from "@/components/ui/pending-link";
import { Fragment } from "react";

import { caseHref, namedByLabel } from "@/lib/caseLinks";
import { entityHref } from "@/lib/entityPayload";
import type { DayCase } from "@/lib/filingDay";
import { sinceLine } from "@/lib/statusDates";
import { CASE_STATUS_FILL, caseStatusTint, prettyStatus } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

/**
 * One case in a list of a day's filings: its number (the case page), the employer (its page), the
 * job, what DOL's file adds, and the status in the site's status colours. One row for the day page
 * and for the finder that reads the same list, so a case looks the same wherever it's listed. A host
 * may add one control to a row (`action`).
 */
export function DayCaseRow({
  c,
  action,
  filed = false,
  firm = false,
  className,
}: {
  c: DayCase;
  className?: string;
  action?: React.ReactNode;
  /** Say the day it was filed: for a list that spans more than one day. */
  filed?: boolean;
  /** Name the law firm DOL's file gives: for a list found by one. */
  firm?: boolean;
}) {
  return (
    <li className={cn("grid grid-cols-1 gap-x-4 gap-y-1 py-3 sm:grid-cols-[13rem_minmax(0,1fr)_auto] sm:items-center [&>*]:min-w-0", className)}>
      {/* The case page asks DOL live for a case it doesn't hold: the spinner says the press was heard. */}
      <IntentLink href={caseHref(c.caseNumber)} className="link inline-flex min-h-11 items-center font-mono text-sm">
        {c.caseNumber}
        <LinkPending className="ml-1.5" />
      </IntentLink>{" "}
      <span className="leading-snug">
        {c.employer && c.employerSlug ? (
          // 44px tall to tap on a phone (the deploy's phone sweep refused the page over these at 22px); a wider
          // screen keeps the compact row.
          <IntentLink href={entityHref("employer", c.employerSlug)} className="link flex min-h-11 items-center font-semibold sm:block sm:min-h-0">
            {c.employer}
          </IntentLink>
        ) : (
          <span className="block font-semibold">{c.employer || "Employer not named"}</span>
        )}{" "}
        <span className="block text-sm text-soft">{c.jobTitle}</span>{" "}
        <CaseFacts c={c} filed={filed} firm={firm} />
      </span>{" "}
      {action ? (
        // A host that acts on a row (the case form's "Use this number") puts its control under the status.
        <span className="flex flex-col items-start gap-2 justify-self-start">
          <span className={cn("px-2 py-1 text-sm font-semibold", CASE_STATUS_FILL[caseStatusTint(c.status)])}>{prettyStatus(c.status)}</span>{" "}
          {action}
        </span>
      ) : (
        <span className={cn("justify-self-start px-2 py-1 text-sm font-semibold", CASE_STATUS_FILL[caseStatusTint(c.status)])}>
          {prettyStatus(c.status)}
        </span>
      )}{" "}
    </li>
  );
}

/**
 * What a row says under the job: the day it was filed and the firm that filed it where a host asks for them,
 * its decision day or how long it has held its status, then what DOL's file adds to a case: the worksite, the wage, where the case is held,
 * and the filings the file ties it to (a decided PERM case's wage request, the decided PERM cases a
 * wage request is named on), each a link to that filing's own page.
 */
function CaseFacts({ c, filed, firm }: { c: DayCase; filed: boolean; firm: boolean }) {
  const facts: { key: string; node: React.ReactNode }[] = [
    filed && c.filedOn ? `Filed ${longDate(c.filedOn) ?? c.filedOn}` : null,
    // A decided case's day is DOL's own; the day our check first saw it would be a second date for one event.
    c.decided ? `Decided ${longDate(c.decided) ?? c.decided}` : c.seenDecided ? `Decided by ${longDate(c.seenDecided) ?? c.seenDecided}` : sinceLine(c, longDate),
    firm && c.firm ? `Filed by ${c.firm}` : null,
    c.state,
    c.wage,
    c.source === "file" ? "Only in DOL's published files" : null,
    c.fileDate ? `DOL's file dates it ${longDate(c.fileDate) ?? c.fileDate}` : null,
  ]
    .filter((f): f is string => Boolean(f))
    .map((f) => ({ key: f, node: f }));
  if (c.wageRequest) {
    facts.push({
      key: "wage-request",
      node: (
        <IntentLink href={caseHref(c.wageRequest)} className="link inline-flex min-h-11 items-center sm:min-h-0">
          Wage request {c.wageRequest}
        </IntentLink>
      ),
    });
  }
  if (c.namedBy) {
    facts.push({
      key: "named-by",
      node: (
        <IntentLink href={caseHref(c.caseNumber)} className="link inline-flex min-h-11 items-center sm:min-h-0">
          {namedByLabel(c.namedBy)}
        </IntentLink>
      ),
    });
  }
  if (facts.length === 0) return null;
  return (
    <span className="flex flex-wrap items-center gap-x-4 text-sm text-soft">
      {facts.map((f) => (
        <Fragment key={f.key}>
          <span>{f.node}</span>{" "}
        </Fragment>
      ))}
    </span>
  );
}
