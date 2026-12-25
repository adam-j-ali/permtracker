"use client";

import { useEffect, useRef, useState } from "react";
import { useInView, useReducedMotion } from "motion/react";
import { TrendUpIcon as TrendingUp } from "@phosphor-icons/react";
import { buildDeadlineInput, caseRoadOf, extractActiveDeadlines, isDeadlineActive, petitionFormOf, type LooseDeadlineCaseData } from "@/lib/perm";
import { extractMilestones } from "@/lib/timeline/milestones";
import { countDueDeadlines } from "./next-up-section.utils";
import { daysBetween, easternDay } from "@convex/lib/time";
import { denialStands } from "@convex/lib/road/caseRoadView";
import { readerToday } from "@/lib/readerToday";
import type { CaseDetailData } from "./case-detail-types";

interface QuickStatsPanelProps {
  caseData: CaseDetailData;
}

/** The figures that have counted up since the page loaded, by their label: each does it once. */
const counted = new Set<string>();
const COUNT_MS = 800;

/**
 * A figure that counts up to itself when it scrolls into view. What's drawn is the real figure except during the count:
 * the server's HTML holds it, a figure that hasn't arrived stays a dash and counts when it does, and reduced motion or a
 * hidden tab (which draws no frames) shows it at once. Stopping the count for any reason puts the real figure back, so
 * the panel can never sit at 0.
 */
function CountUpStat({ target, color, label, sub }: { target: number | null; color?: string; label: string; sub: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true });
  const still = useReducedMotion();
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    if (!inView || still || !target || document.hidden || counted.has(label)) return;
    let frame = 0;
    let start: number | null = null;
    const tick = (now: number) => {
      start ??= now;
      const done = Math.min(1, (now - start) / COUNT_MS);
      if (done === 1) return setStep(null);
      counted.add(label);
      setStep(Math.round(target * (1 - (1 - done) ** 3)));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      setStep(null);
    };
  }, [inView, still, target, label]);

  return (
    <div className="stat" ref={ref}>
      {/* No date is a dash, never a 0 that reads as "expires today". */}
      <div className="stat-val" style={color ? { color } : undefined}>{target === null ? "-" : (step ?? target)}</div>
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
  // Each wait stops at its decision: a certified ETA 9089 is no longer with DOL, nor an approved petition with USCIS.
  const todayStr = easternDay(now);
  const waited = (from: string | null | undefined, ...ends: (string | null | undefined)[]): number | null => {
    if (!from) return null;
    const end = ends.find((d) => d && d >= from && d <= todayStr);
    return Math.max(0, daysBetween(from, end ?? todayStr));
  };
  const etaFiledDays = waited(caseData.eta9089FilingDate, caseData.eta9089CertificationDate, denialStands(caseData as never, "perm") ? caseData.eta9089DenialDate : null);

  // A family case's clock is its I-130, and a case whose category needs no labor certification its I-140: how long the
  // petition has been with USCIS, and the case counted from its filing.
  const road = caseRoadOf(caseData);
  const petition = road === "family" ? "I-130" : petitionFormOf(caseData);
  const petitionFiledOn = road === "family" ? caseData.i130FilingDate : caseData.i140FilingDate;
  const petitionFiledDays =
    road === "family" ? waited(petitionFiledOn, caseData.i130ApprovalDate, caseData.i130DenialDate) : waited(petitionFiledOn, caseData.i140ApprovalDate, caseData.i140DenialDate);

  // Time in process, counted from the earliest filing the case has: the wage request's on a PERM's road, then the ETA
  // 9089's, then the petition's; or from when the case was added here while none is recorded.
  const [startDate, startWords] =
    road === "perm" && caseData.pwdFilingDate
      ? [caseData.pwdFilingDate, "days since PWD filed"]
      : road === "perm" && caseData.eta9089FilingDate
        ? [caseData.eta9089FilingDate, "days since the ETA 9089 was filed"]
        : [petitionFiledOn, `days since the ${petition} was filed`];
  // A PERM's road brought here at its petition, with no wage request or ETA 9089 day saved: the petition is its clock.
  const petitionLeads = road !== "perm" || (!caseData.pwdExpirationDate && etaFiledDays === null && petitionFiledDays !== null);
  const daysInProcess = Math.max(0, daysBetween(startDate ?? easternDay(new Date(caseData.createdAt)), todayStr));

  // Milestones completed vs total
  const allMilestones = extractMilestones(caseData);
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
        {petitionLeads ? (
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
          sub={startDate ? startWords : "days since added"}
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
