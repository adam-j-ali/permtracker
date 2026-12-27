/**
 * A case's own road beside other people's: which of its steps can be compared, and the comparison of the step it's at.
 * One rule for the timeline, the home and the case page (src/lib/stepPeers.ts has the figures' own rules).
 */
import { eta9089Filed, type FiledInput } from "@convex/lib/perm/filed";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";

import type { StepFiguresPayload } from "./caseStepEstimates";
import type { AppCaseCorpus } from "./db/appCaseCorpus";
import { roadGlance, type RoadGlance } from "./myCase/roadGlance";
import { myTimeline, timelinePath, type PathStep, type TimelinePath } from "./myCase/timeline";
import { comparePosted, type PostedComparison } from "./stepPosted";
import { compareStep, monthStanding, type MonthStanding, type PeerCase, type PeerStep, type StepComparison, type StepPeersPayload } from "./stepPeers";

/** The steps that can be set beside other people's. */
const BESIDE: ReadonlySet<string> = new Set<PeerStep>(["pwd", "recruitment", "perm", "petition", "adjustment", "consulate", "card"]);

/** The glance of a drawn road: where the person is, since when and what's dated next. */
export function pathGlance(path: TimelinePath, today: string): RoadGlance {
  return roadGlance(
    path.steps.map((s) => ({ id: s.key, name: s.title, state: s.state, events: s.events.map((e) => ({ label: e.phrase, date: e.date })) })),
    today,
  );
}

/**
 * One step of a green card road beside the people in the same step, or null. The card in the mail is timed from an
 * I-485's approval, so it says nothing on a road through a consulate. A step a denial stopped has people to stand
 * beside only at DOL, whose days count every decision. While neither path is picked, the I-485's people stand in: most
 * people waiting on a job's green card file one. Recruitment runs to the PERM's filing, so it's still under way once its
 * last step is over. A step behind the person that holds no dates is never compared.
 */
export function besideStep(s: PathStep, path: TimelinePath, hereAt: number, c: PeerCase, peers: StepPeersPayload | null, figures: StepFiguresPayload | null, today: string): StepComparison | null {
  const key = s.key === "undecided" ? "adjustment" : s.key;
  if (!BESIDE.has(key) || (s.key === "card" && !path.steps.some((x) => x.key === "adjustment"))) return null;
  if ((s.state === "ahead" && path.steps.indexOf(s) < hereAt) || (s.state === "stopped" && s.key !== "perm")) return null;
  const unfiled = key === "recruitment" && s.state === "done" && !eta9089Filed(c as FiledInput);
  return compareStep(key as PeerStep, unfiled ? "now" : s.state === "stopped" ? "done" : s.state, c, peers, figures, today);
}

/** The step's last date that has come: the decision's, on a step that's over. */
export const decidedOn = (s: PathStep): string | null => s.events.filter((e) => !e.ahead).at(-1)?.date ?? null;

export interface HereBeside {
  title: string;
  /** Beside the people in the same step; null when too few reported it, and `posted` speaks instead. */
  beside: StepComparison | null;
  month: MonthStanding | null;
  posted: PostedComparison | null;
}

/** The step a case is at, compared; null when nothing honest can be said of it. */
export function hereBeside(
  c: Record<string, unknown>,
  today: string,
  { peers, corpus, figures }: { peers: StepPeersPayload | null; corpus?: Pick<AppCaseCorpus, "backlog"> | null; figures: StepFiguresPayload | null },
): HereBeside | null {
  const path = timelinePath(myTimeline(c, today), today);
  const at = pathGlance(path, today).here;
  const here = at ? path.steps[at.index]! : null;
  if (!here || here.state !== "now") return null;
  // Until the PERM is filed there's no wait on it to compare: the step running is still recruitment.
  const s = (here.key === "perm" && !eta9089Filed(c as FiledInput) && path.steps.find((x) => x.key === "recruitment")) || here;
  const beside = hasNoGreenCard(c) ? null : besideStep(s, path, at!.index, c as PeerCase, peers, figures, today);
  const posted = beside ? null : comparePosted(here.key, "now", c, figures, today, null);
  if (!beside && !posted) return null;
  return { title: s.title, beside, month: beside ? monthStanding(s.key as PeerStep, c as PeerCase, { corpus, figures }) : null, posted };
}
