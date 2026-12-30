import { calculateFilingWindowFromCase, getReadyToFileDate, pwdExpirationOnRecord, type FilingWindow } from "@/lib/perm";
import { formatWage } from "@/lib/wageFormat";
import { daysBetween } from "@convex/lib/time";

import stepTable from "../../scripts/data/recruitment_steps.json";

/**
 * A decided PERM case's own dates, in order: its wage request, each recruitment step DOL's file
 * prints, the first day it could be filed, the filing and the decision. Read from DOL's published
 * file (perm_cases) joined to the wage request the case names (pwd_cases); the first filing day and
 * the window's close come from the central filing-window rule, so the case page dates them the
 * way the app's deadlines do.
 */

export interface DecidedRecord {
  receivedDate: string | null;
  decisionDate: string | null;
  status: string | null;
  jobOrderStart: string | null;
  jobOrderEnd: string | null;
  paper1: string | null;
  ad1: string | null;
  paper2: string | null;
  ad2: string | null;
  /** DOL's "is the newspaper a Sunday edition" (RECR_INFO_IS_NEWSPAPER_SUNDAY): "Y", "N" or null. */
  sundayEdition?: string | null;
  /** The second ad's kind (RECR_INFO_RECRUIT_AD_TYPE): "Newspaper of General Circulation" or "Professional Journal". */
  secondAdType?: string | null;
  /** DOL's additional steps as stored: JSON of step id -> [from, to]. */
  recrSteps: string | null;
  /** Mailed in October 2025, so the received date is the day DOL typed it in (mailedApplication.ts). */
  mailed?: boolean;
  pwd: {
    number: string;
    filed: string | null;
    determined: string | null;
    level: string | null;
    wage: number | null;
    unit: string | null;
    /** DOL's printed validity end, where its file carries one. */
    expires: string | null;
  } | null;
}

export type TimelineTone = "pwd" | "recruitment" | "quiet" | "filed" | "certified" | "denied" | "withdrawn";

export interface TimelineStep {
  key: string;
  date: string;
  /** The last day, for a step that runs over days (the job order, an additional step). */
  until?: string;
  label: string;
  detail?: string;
  tone: TimelineTone;
}

export interface DecidedTimeline {
  steps: TimelineStep[];
  /** The first day the PERM could be filed: the quiet period's end, or once the last posting was down. */
  readyOn: string | null;
  /** Days from that day to the filing; null when either is missing. */
  filedAfterReady: number | null;
}

const STEP_LABEL: Record<string, string> = Object.fromEntries(
  (stepTable as { steps: { id: string; label: string }[] }).steps.map((s) => [s.id, s.label]),
);

const iso = (v: string | null | undefined): string | null => {
  const s = (v ?? "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
};

function stepsOf(raw: string | null): [string, string, string | null][] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return Object.entries(parsed).flatMap(([id, span]) => {
      const from = Array.isArray(span) ? iso(span[0] as string) : null;
      return from ? [[id, from, Array.isArray(span) ? iso(span[1] as string) : null] as [string, string, string | null]] : [];
    });
  } catch {
    return [];
  }
}

function decidedTone(status: string): TimelineTone {
  const s = status.toUpperCase();
  if (s.startsWith("CERTIFIED")) return "certified";
  if (s.startsWith("WITHDRAWN")) return "withdrawn";
  return "denied";
}

const sentence = (status: string) => status.charAt(0).toUpperCase() + status.slice(1).toLowerCase();

export function decidedTimeline(r: DecidedRecord): DecidedTimeline {
  const steps: TimelineStep[] = [];
  const add = (s: TimelineStep | null) => {
    if (s) steps.push(s);
  };
  const pwd = r.pwd;
  const determined = iso(pwd?.determined);
  // DOL's wage file lists each expiration a day before the determination's own: see pwdExpirationOnRecord.
  const expiry = determined ? pwdExpirationOnRecord(determined, iso(pwd?.expires)) : null;
  if (pwd) {
    const filed = iso(pwd.filed);
    if (filed) add({ key: "pwd-filed", date: filed, label: "Wage request filed", detail: pwd.number, tone: "pwd" });
    if (determined) {
      const wage = formatWage(pwd.wage, pwd.unit);
      const level = pwd.level ? `Level ${pwd.level.replace(/^level\s*/i, "")}` : null;
      add({ key: "pwd-determined", date: determined, label: "Wage determined", detail: [level, wage].filter(Boolean).join(", ") || undefined, tone: "pwd" });
    }
  }
  const jobFrom = iso(r.jobOrderStart);
  if (jobFrom) add({ key: "job-order", date: jobFrom, until: iso(r.jobOrderEnd) ?? undefined, label: "Job order", tone: "recruitment" });
  const ad1 = iso(r.ad1);
  const ad2 = iso(r.ad2);
  // Each ad named by what DOL's file says it was: a Sunday edition unless the file says the paper isn't one (an
  // area with no Sunday paper uses its widest-read edition), and the second ad a professional journal when the file
  // says so. A file that doesn't say keeps the usual Sunday ad.
  const notSunday = (r.sundayEdition ?? "").trim().toUpperCase() === "N";
  const journal = /journal/i.test(r.secondAdType ?? "");
  const paperAd = notSunday ? "newspaper ad" : "Sunday ad";
  if (ad1) add({ key: "ad1", date: ad1, label: ad2 ? `First ${paperAd}` : paperAd.charAt(0).toUpperCase() + paperAd.slice(1), detail: r.paper1 ?? undefined, tone: "recruitment" });
  if (ad2)
    add({
      key: "ad2",
      date: ad2,
      label: journal ? "Professional journal ad" : `Second ${paperAd}`,
      detail: r.paper2 ?? (journal ? undefined : r.paper1) ?? undefined,
      tone: "recruitment",
    });
  const extra = stepsOf(r.recrSteps);
  for (const [id, from, to] of extra) {
    add({ key: `step-${id}`, date: from, until: to ?? undefined, label: STEP_LABEL[id] ?? id.replace(/_/g, " "), tone: "recruitment" });
  }

  const recruitment = {
    sundayAdFirstDate: ad1 ?? undefined,
    sundayAdSecondDate: ad2 ?? ad1 ?? undefined,
    jobOrderStartDate: jobFrom ?? undefined,
    jobOrderEndDate: iso(r.jobOrderEnd) ?? undefined,
    additionalRecruitmentMethods: extra.map(([, from, to]) => ({ startDate: from, endDate: to ?? undefined })),
    isProfessionalOccupation: extra.length > 0,
    pwdDeterminationDate: determined ?? undefined,
    // The determination's own last day (the file lists the day before it). With no determination date on
    // record, the file's date stands: a day early is the safe side of a window's close.
    pwdExpirationDate: expiry?.date ?? iso(pwd?.expires) ?? undefined,
  };
  const window: FilingWindow | null = calculateFilingWindowFromCase(recruitment);
  const readyOn = (window && getReadyToFileDate(recruitment, window.opens)) ?? null;
  if (readyOn) {
    const label = readyOn === window?.opens ? "Quiet period ended" : "Recruitment was over";
    add({ key: "quiet", date: readyOn, label, detail: "The first day the PERM could be filed", tone: "quiet" });
  }

  const filed = iso(r.receivedDate);
  const filedAfterReady = filed && readyOn && !r.mailed ? daysBetween(readyOn, filed) : null;
  if (filed) {
    add({
      key: "filed",
      date: filed,
      label: r.mailed ? "DOL typed the PERM in" : "PERM filed",
      detail: r.mailed
        ? "Likely mailed in October 2025, while DOL's filing system was closed"
        : filedAfterReady === null || filedAfterReady < 0
          ? undefined
          : filedAfterReady === 0
            ? "The first day it could be"
            : `${filedAfterReady} ${filedAfterReady === 1 ? "day" : "days"} after the first day it could be`,
      tone: "filed",
    });
  }
  if (expiry) {
    add({
      key: "pwd-expires",
      date: expiry.date,
      label: "Wage determination's last day",
      detail: expiry.asListed ? "As DOL's wage file lists it" : undefined,
      tone: "pwd",
    });
  }
  const decided = iso(r.decisionDate);
  if (decided && r.status) add({ key: "decided", date: decided, label: sentence(r.status), tone: decidedTone(r.status) });

  // Stable by date: on one day, the order the steps happen in (as added).
  const ordered = steps.map((s, i) => ({ s, i })).sort((a, b) => a.s.date.localeCompare(b.s.date) || a.i - b.i).map((x) => x.s);
  return { steps: ordered, readyOn, filedAfterReady };
}
