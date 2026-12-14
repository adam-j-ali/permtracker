"use client";

import { TrendUpIcon as TrendingUp } from "@phosphor-icons/react";
import { parseISO, differenceInDays } from "date-fns";
import { buildDeadlineInput, caseRoadOf, extractActiveDeadlines, isDeadlineActive, petitionFormOf, type LooseDeadlineCaseData } from "@/lib/perm";
import { extractMilestones } from "@/lib/timeline/milestones";
import { countDueDeadlines } from "./next-up-section.utils";
import { daysBetween } from "@convex/lib/time";
import { readerToday } from "@/lib/readerToday";
import type { CaseDetailData } from "./case-detail-types";

interface QuickStatsPanelProps {
  caseData: CaseDetailData;
}

// The figure itself, at once. A count-up used to start when the panel scrolled
// into view and reset to 0 whenever the case data arrived after that, with its
// observer already gone, so the panel could sit at "0 days left" for good.
function CountUpStat({ target, color, label, sub }: { target: number | null; color?: string; label: string; sub: string }) {
  return (
    <div className="stat">
      {/* No date is a dash, never a 0 that reads as "expires today". */}
      <div className="stat-val" style={color ? { color } : undefined}>{target === null ? "-" : target}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-sub">{sub}</div>
    </div>
  );
}

export function QuickStatsPanel({ caseData }: QuickStatsPanelProps) {
  const now = new Date();

  // The PWD's expiry counts only while the central rules say it still matters
  // (until the ETA 9089 is filed). After that, the clock that matters is how
  // long the filing has been with DOL.
  const input = buildDeadlineInput(caseData as LooseDeadlineCaseData);
  const pwdMatters = isDeadlineActive("pwd_expiration", input).isActive;
  // The central list's own count, so this matches the dashboard to the day.
  // (Subtracting now from a midnight date dropped a day after midnight.)
  const pwdDeadline = extractActiveDeadlines(input).find((d) => d.type === "pwd_expiration");
  // Once recruitment began inside the PWD's validity, the central list drops its expiry (it no longer limits the
  // case), and the panel read "0 days left" on a determination good for months: the day's own count then, unwarned.
  const pwdExpiryDays = pwdDeadline
    ? Math.max(0, pwdDeadline.daysUntil)
    : caseData.pwdExpirationDate
      ? Math.max(0, daysBetween(readerToday(), caseData.pwdExpirationDate))
      : 0;
  const etaFiledDays = caseData.eta9089FilingDate
    ? Math.max(0, differenceInDays(now, parseISO(caseData.eta9089FilingDate)))
    : null;

  // A family case's clock is its I-130, and a case whose category needs no labor certification its I-140: how long the
  // petition has been with USCIS, and the case counted from its filing.
  const road = caseRoadOf(caseData);
  const petition = road === "family" ? "I-130" : petitionFormOf(caseData);
  const petitionFiledOn = road === "family" ? caseData.i130FilingDate : road === "petition" ? caseData.i140FilingDate : undefined;
  const petitionFiledDays = petitionFiledOn ? Math.max(0, differenceInDays(now, parseISO(petitionFiledOn))) : null;

  // Time in process, counted from the PWD filing (the start of the PERM path), or the petition's filing on a road
  // without a PERM, or from when the case was added here while neither is recorded.
  const startDate = road === "perm" ? caseData.pwdFilingDate : petitionFiledOn;
  const processStart = startDate ? parseISO(startDate) : new Date(caseData.createdAt);
  const daysInProcess = Math.max(0, differenceInDays(now, processStart));

  // Milestones completed vs total
  const allMilestones = extractMilestones(caseData);
  const todayStr = now.toISOString().split("T")[0] as string;
  const completedMilestones = allMilestones.filter(
    (m) => m.date && m.date <= todayStr && !m.isCalculated
  ).length;

  // Deadlines due within 30 days, from the same central list as the next-up box
  // above (which already shows the single nearest one).
  const { due, late } = countDueDeadlines(caseData);

  return (
    <div className="detail-card">
      <div className="detail-card-head ch-muted">
        <h2 className="flex items-center gap-1.5">
          <TrendingUp className="h-3.5 w-3.5" />
          Quick stats
        </h2>
      </div>
      <div className="stats-grid">
        {road !== "perm" ? (
          <CountUpStat
            target={petitionFiledDays}
            color={road === "family" ? "var(--stage-i130-ink)" : "var(--stage-i140-ink)"}
            label={`${petition} filed`}
            sub={petitionFiledDays === null ? "no date yet" : "days with USCIS"}
          />
        ) : !pwdMatters && etaFiledDays !== null ? (
          <CountUpStat target={etaFiledDays} color="var(--stage-eta9089-ink)" label="ETA 9089 filed" sub="days with DOL" />
        ) : (
          <CountUpStat
            target={caseData.pwdExpirationDate ? pwdExpiryDays : null}
            color={caseData.pwdExpirationDate && pwdMatters && pwdExpiryDays <= 30 ? "var(--data-warn-ink)" : "var(--stage-pwd-ink)"}
            label="PWD expires"
            sub={caseData.pwdExpirationDate ? "days left" : "no date yet"}
          />
        )}
        <CountUpStat
          target={daysInProcess}
          label="In process"
          sub={startDate ? (road === "perm" ? "days since PWD filed" : `days since the ${petition} was filed`) : "days since added"}
        />
        <CountUpStat target={completedMilestones} color="var(--primary-text)" label="Milestones" sub={`of ${allMilestones.length} done`} />
        <CountUpStat
          target={due}
          color={late > 0 ? "var(--destructive-text)" : due > 0 ? "var(--data-warn-ink)" : undefined}
          label="Due in 30 days"
          sub={late > 0 ? `${late} already late` : due === 1 ? "deadline" : "deadlines"}
        />
      </div>
    </div>
  );
}
