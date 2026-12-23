import { daysBetween } from "@convex/lib/time";
import { longDate } from "@convex/lib/months";
import { SITE_URL } from "@/lib/constants/site";
import type { TimelineCard } from "@/lib/timelinePicture";

/**
 * A step on the person's own road that just cleared, said once: congratulations, how long it took, and what's next.
 * Only an agency's decision counts (DOL determined the wage or certified the PERM, USCIS approved a petition, the
 * consulate issued the visa, the card came), never a step the person finished themselves, and only one dated in the
 * last few weeks: adding a number that fills in a year of history celebrates nothing. Which steps the person had
 * already seen done is kept in their browser; the first look only records them.
 */

/** A step that clears with an agency's decision, the word for it and what the share picture counts to. */
export const MILESTONE_STEPS: Readonly<Record<string, { done: string; word: string; noun: string }>> = {
  pwd: { done: "Wage determined", word: "Determined", noun: "determination" },
  perm: { done: "PERM certified", word: "Certified", noun: "certification" },
  i130: { done: "I-130 approved", word: "Approved", noun: "approval" },
  i140: { done: "I-140 approved", word: "Approved", noun: "approval" },
  i485: { done: "Green card approved", word: "Approved", noun: "approval" },
  consular: { done: "Immigrant visa issued", word: "Issued", noun: "the visa" },
  card: { done: "Green card received", word: "Received", noun: "the card" },
  asylum: { done: "Asylum decided", word: "Decided", noun: "the decision" },
  tpsDecision: { done: "TPS approved", word: "Approved", noun: "approval" },
  dacaDecision: { done: "DACA approved", word: "Approved", noun: "approval" },
  n400Decision: { done: "N-400 approved", word: "Approved", noun: "approval" },
  n400Oath: { done: "You took the oath", word: "Sworn in", noun: "the oath" },
  o1Decision: { done: "O-1 approved", word: "Approved", noun: "approval" },
  k1Decision: { done: "I-129F approved", word: "Approved", noun: "approval" },
  h4Decision: { done: "H-4 work permit approved", word: "Approved", noun: "approval" },
  optDecision: { done: "OPT approved", word: "Approved", noun: "approval" },
};

/** How recent a step's last day must be to be celebrated: a few weeks covers a person who looks in now and then. */
export const MILESTONE_RECENT_DAYS = 45;

export interface MilestoneRoadStep {
  id: string;
  name: string;
  state: "done" | "now" | "ahead" | "stopped";
  started: string | null;
  ended: string | null;
}

/** What the browser keeps per road: the steps seen done, and a milestone shown but not yet closed. */
export interface MilestoneSeen {
  done: string[];
  open: string | null;
}

export interface Milestone {
  id: string;
  /** "PERM certified" */
  title: string;
  /** The step's own name, "PERM". */
  name: string;
  started: string | null;
  ended: string;
  /** Days from the step's start to its decision; null when its start isn't known. */
  days: number | null;
  /** The next step on the road, if any. */
  next: { id: string; name: string } | null;
}

/**
 * The milestone to show now, and what to keep. Nothing on a first look (it only records what's done), nothing for a
 * step outside MILESTONE_STEPS, and nothing for one whose deciding day is in the future or older than
 * MILESTONE_RECENT_DAYS. Of several cleared at once, the furthest along. One shown and not yet closed stays while its
 * step is still done.
 */
export function milestoneFor(prev: MilestoneSeen | null, steps: readonly MilestoneRoadStep[], today: string): { show: Milestone | null; keep: MilestoneSeen } {
  const done = steps.filter((s) => s.state === "done").map((s) => s.id);
  if (prev === null) return { show: null, keep: { done, open: null } };
  const seen = new Set(prev.done);
  const fresh = steps.filter((s) => {
    if (s.state !== "done" || seen.has(s.id) || !MILESTONE_STEPS[s.id] || !s.ended) return false;
    const ago = daysBetween(s.ended, today);
    return Number.isFinite(ago) && ago >= 0 && ago <= MILESTONE_RECENT_DAYS;
  });
  const still = prev.open ? steps.find((s) => s.id === prev.open && s.state === "done" && s.ended) : undefined;
  const pick = fresh.at(-1) ?? still ?? null;
  const show = pick ? milestoneOf(pick, steps) : null;
  return { show, keep: { done, open: show?.id ?? null } };
}

function milestoneOf(s: MilestoneRoadStep, steps: readonly MilestoneRoadStep[]): Milestone {
  const at = steps.indexOf(s);
  const after = steps.slice(at + 1).find((x) => x.state !== "done") ?? null;
  const days = s.started && s.ended && s.started < s.ended ? daysBetween(s.started, s.ended) : null;
  return {
    id: s.id,
    // The petition step carries its own form's name (I-360, I-526).
    title: s.id === "i140" ? `${s.name} approved` : (MILESTONE_STEPS[s.id]?.done ?? `${s.name} done`),
    name: s.name,
    started: s.started,
    ended: s.ended!,
    days,
    next: after ? { id: after.id, name: after.name } : null,
  };
}

/** "412 days, about 14 months": the months only past two of them. */
export function tookWords(days: number): string {
  const unit = days === 1 ? "day" : "days";
  const months = Math.round(days / 30.44);
  return days >= 60 ? `${days.toLocaleString("en-US")} ${unit}, about ${months} months` : `${days.toLocaleString("en-US")} ${unit}`;
}

/** The steps whose news has a line about the wait: the noun, the verb and the public page the line links to. */
const WAIT_LINES: Readonly<Record<string, { thing: string; verb: string; page: string }>> = {
  perm: { thing: "PERM", verb: "certified", page: "/perm-queue" },
  i140: { thing: "I-140", verb: "approved", page: "/uscis-processing-times/i-140" },
  i485: { thing: "I-485", verb: "approved", page: "/uscis-processing-times/i-485" },
};

/**
 * The news worded around the wait, for someone still in line: "My PERM was certified after 7 months. DOL is at May
 * 2026 filings, as of December 5, 2026. <link>". Only the wait, the step, DOL's own dated month (PERM alone) and a
 * public page: never a number, an employer or a name. Null for every other step.
 */
export function waitShareLine(m: Milestone, dol: { month: string; asOf: string } | null = null): string | null {
  const step = WAIT_LINES[m.id];
  if (!step) return null;
  const months = m.days === null ? 0 : Math.round(m.days / 30.44);
  const wait =
    m.days === null ? "" : m.days >= 60 ? ` after ${months} months` : ` after ${m.days} ${m.days === 1 ? "day" : "days"}`;
  // The petition step carries its own form's name (I-360, I-526): the line and the link are the I-140's alone.
  if (m.id === "i140" && m.name !== step.thing) return null;
  const front = m.id === "perm" && dol ? ` DOL is at ${dol.month} filings, as of ${dol.asOf}.` : "";
  return `My ${step.thing} was ${step.verb}${wait}.${front} ${SITE_URL}${step.page}`;
}

/** The milestone as one of the timeline pictures (src/lib/timelinePicture.ts): the step, its two days, no number. */
export function milestonePicture(m: Milestone): TimelineCard {
  const words = MILESTONE_STEPS[m.id] ?? { done: m.title, word: "Approved", noun: "approval" };
  const marks = [
    ...(m.started ? [{ on: m.started, code: null, label: "Filed", kind: "step" as const }] : []),
    { on: m.ended, code: null, label: m.title, kind: "decision" as const },
  ];
  const months = m.days !== null ? Math.round(m.days / 30.44) : null;
  const took = m.days === null ? null : m.days >= 60 ? `about ${months} months` : `${m.days} ${m.days === 1 ? "day" : "days"}`;
  return {
    form: m.name,
    name: took ? `${words.word} in ${took}` : m.title,
    office: null,
    start: m.started ? { on: m.started, how: "filed" } : null,
    end: { on: m.ended, decided: true },
    days: m.days,
    marks,
    quiet: null,
    source: "timeline",
    decision: { word: words.word, noun: words.noun },
  };
}

/** "From April 14, 2026 to December 4, 2026." */
export function spanWords(m: Milestone): string {
  return m.started ? `From ${longDate(m.started)} to ${longDate(m.ended)}.` : `On ${longDate(m.ended)}.`;
}
