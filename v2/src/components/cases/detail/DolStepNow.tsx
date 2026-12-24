import type { ReactNode } from "react";

import { formatShareOf } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";
import { holdsPermNumber } from "@convex/lib/dolCaseNumber";
import type { DenialReviewStep } from "@convex/lib/perm/calculators/denialReview";
import { daysBetween } from "@convex/lib/time";
import { useCaseCorpus } from "@/components/app/CaseCorpusProvider";
import { hasStagePage, stageMeta, stageSlug } from "@/components/rfi/stageMeta";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { formatDays, formatInt, formatWholeShare } from "@/lib/format";
import { furthestWatched } from "@/lib/reconsiderationPosted";
import { reconsiderationOutcome } from "@/lib/stageMoves";
import { exitMixFor, stageDurationFor, type StageStats } from "@/lib/stageStatsShape";

/**
 * What DOL's live record shows about the step an audited or denied case is at: how many cases wait there, how long
 * they stay and how they leave it. The same measurements as that step's public page (/perm-rfi-audit/<stage>), read
 * from the corpus the case page already holds. No day is given for this case: an appeal has no filing-order line to
 * place it in.
 */

const RECON = "RECONSIDERATION APPEALS";
const BALCA = "BALCA APPEALS";
const AUDIT = "PENDING AUDIT RESPONSE";

/** The DOL steps worth showing at each point: both, while the employer still chooses which to ask for. */
const STAGES: Record<DenialReviewStep | "audit", readonly string[]> = {
  audit: [AUDIT],
  "request-review": [RECON, BALCA],
  reconsidering: [RECON],
  "request-balca": [BALCA],
  "at-balca": [BALCA],
  "balca-decided": [],
};

const TITLE: Record<string, string> = {
  [RECON]: "Reconsideration at DOL",
  [BALCA]: "Review by BALCA",
  [AUDIT]: "Audits waiting for an answer",
};

/** The steps DOL's own status can put a case at, where its dates say none: the audit, supervised recruitment and each appeal. */
const BY_STATUS: ReadonlySet<string> = new Set([AUDIT, "SUPERVISED RECRUITMENT", RECON, "NORD ISSUED", "REQUEST FOR REVIEW", BALCA]);

/**
 * The step DOL's live record shows the case at, for its PERM number: read where the case holds no date of its own for it
 * (an employer's appeal the person was only told about). Null at any other status, or with no PERM number to ask about.
 */
export function dolStepStatus(c: { caseNumber?: unknown; liveStatus?: unknown }): string | null {
  const status = typeof c.liveStatus === "string" ? c.liveStatus.trim().toUpperCase() : "";
  return typeof c.caseNumber === "string" && holdsPermNumber({ caseNumber: c.caseNumber }) && BY_STATUS.has(status) ? status : null;
}

/** The sentences one step's record supports, each only when it holds enough cases; empty when it supports none. */
export function stageLines(stats: StageStats | null, status: string): string[] {
  if (!stats) return [];
  const out: string[] = [];
  const now = stats.stages.find((s) => s.status.toUpperCase() === status)?.pending ?? 0;
  const day = longDate(stats.asOf.slice(0, 10));
  if (now > 0 && day) out.push(`${formatInt(now)} ${now === 1 ? "case was" : "cases were"} at this step on ${day}.`);

  const stay = stageDurationFor(stats, status);
  const watched = furthestWatched(stats.durations?.find((d) => d.stage.toUpperCase() === status)?.curve ?? []);
  if (stay) {
    out.push(`${stay.share >= 0.75 ? formatWholeShare(stay.share) : "Half"} left within ${formatDays(stay.p50)}, of the ${formatInt(stay.eligible)} our daily check saw arrive and followed that long.`);
  } else if (watched) {
    out.push(`Of the ${formatInt(watched.eligible)} our daily check saw arrive and followed for at least ${formatDays(watched.days)}, ${formatInt(watched.left)} had left by then.`);
  }

  const recon = status === RECON ? reconsiderationOutcome(stats.exits) : null;
  const next = recon ? null : exitMixFor(stats, status);
  if (recon) {
    out.push(
      `Of ${formatInt(recon.decided)} requests we've seen decided, ${formatShareOf(recon.certified, recon.decided)} ended in certification, ` +
        `${formatInt(recon.reopened)} went back for review or on hold, and ${formatInt(recon.refused)} were refused.`,
    );
  } else if (next) {
    out.push(`Of ${formatInt(next.observed)} cases we've seen leave it, the most common next status was ${stageMeta(next.to).label} (${formatShareOf(next.share, 1)}).`);
  }
  return out;
}

export function DolStepNow({ step, status = null, since, today }: { step: DenialReviewStep | "audit" | null; status?: string | null; since?: string | null; today: string }): ReactNode {
  const stats = useCaseCorpus()?.stageStats ?? null;
  // The case's own dates first: DOL's record can trail a request just sent. Its status answers where they name no step,
  // and an appeal it shows is further along than an audit or a denial with nothing asked yet.
  const appealed = status !== null && stageMeta(status).group === "appeal" && (step === "request-review" || step === "audit");
  const at = status && (!step || appealed) ? [status] : step ? STAGES[step] : [];
  const parts = at.map((status) => ({ status, lines: stageLines(stats, status) })).filter((p) => p.lines.length > 0);
  if (parts.length === 0) return null;
  const waited = since && since <= today ? daysBetween(since, today) : null;
  return (
    <section aria-label="This step at DOL" className="grid grid-cols-1 gap-5 border-2 border-border bg-tint p-4 text-base leading-relaxed [&>*]:min-w-0">
      {parts.map(({ status, lines }) => (
        <div key={status}>
          <h3 className="font-heading text-lg font-bold">{keepWhole(TITLE[status] ?? stageMeta(status).label)}</h3>{" "}
          {waited !== null ? <p className="mt-1 font-semibold">{`This case has waited ${formatDays(waited)} so far.`}</p> : null}{" "}
          {lines.map((l) => (
            <p key={l} className="mt-1">
              <KeepWhole>{l}</KeepWhole>{" "}
            </p>
          ))}{" "}
          {hasStagePage(status) ? (
            <NewTabLink href={`/perm-rfi-audit/${stageSlug(status)}`} className="mt-1 min-h-11">
              Every case at this step, and where each one went
            </NewTabLink>
          ) : null}
        </div>
      ))}
    </section>
  );
}
