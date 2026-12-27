"use client";

import { useCaseCorpus } from "@/components/app/CaseCorpusProvider";
import { useRoadWindow } from "@/components/cases/useRoadWindow";
import type { StepBeside } from "@/components/timeline/StepBeside";
import type { StopPace } from "@/components/timeline/StepLeg";
import { useStepFigures } from "@/hooks/useStepFigures";
import { useStepPeers } from "@/hooks/useStepPeers";
import { useVisaCurrent } from "@/hooks/useVisaCurrent";
import type { RoadWindow } from "@/lib/caseRoadView";
import { dependsOn } from "@/lib/greenCard/home";
import { lineFactsMissing, monthsText, stepUsual, type StepUsual, type UsualFigures } from "@/lib/greenCard/stepUsual";
import { myTimeline, timelinePath, type MyTimeline, type PathStep, type TimelinePath } from "@/lib/myCase/timeline";
import { legOf, type Leg } from "@/lib/myCase/timelineLegs";
import { WINDOW_STEP } from "@/lib/myCase/windowStep";
import { besideStep, decidedOn, pathGlance } from "@/lib/stepBesideRoad";
import { aheadDays, compareStep, inUnits, monthStanding, type PeerCase, type PeerStep, type StepComparison } from "@/lib/stepPeers";
import { comparePosted, paperPosted, postedStepOf, postedTimeOf, type PostedComparison } from "@/lib/stepPosted";
import type { CaseRoadStepId } from "@convex/lib/road/caseRoadView";
import { shortDate } from "@convex/lib/months";
import { hasNoGreenCard } from "@convex/lib/perm/greenCard";
import { OWN_ROAD_FORM, uscisFormOf } from "@convex/lib/roadNumbers";

type BesideProps = Parameters<typeof StepBeside>[0];

const day = (iso: string) => shortDate(iso) ?? iso;

/** Each step's own colour, in the road's order, on the ring and on its leg. Never red (a denial), lime (where they are) or yellow (what's likely). */
const STEP_COLORS = ["var(--chart-orange)", "var(--chart-purple)", "var(--chart-sage)", "var(--chart-blue)", "var(--chart-green)"] as const;
/** The steps whose usual length somebody publishes, by the one road's ids (stepUsual). */
const USUAL_ID: Readonly<Record<string, CaseRoadStepId>> = { pwd: "pwd", perm: "perm", petition: "i140", adjustment: "i485", card: "card" };
/** The days inside a pending I-485 that can be set beside other people's (src/lib/stepPeers.ts). */
const ON_THE_WAY: Readonly<Record<string, PeerStep>> = { i485BiometricsDate: "biometrics", eadApprovalDate: "ead", apApprovalDate: "ap", i485InterviewDate: "interview" };
const PAPER_PACE: Record<"within" | "past" | "none", StopPace | null> = {
  within: { text: "Within USCIS's usual time", tone: "text-data-good-ink" },
  past: { text: "Longer than USCIS's usual time", tone: "text-data-bad-ink" },
  none: null,
};
function stopPace(c: StepComparison): StopPace | null {
  const you = c.you;
  if (!you) return null;
  if (you.pace === "usual" || !you.tenths) return { text: "About as long as most", tone: "text-soft" };
  const quick = you.pace === "quick";
  return { text: `${quick ? "Faster" : "Slower"} than ${you.tenths.of10} in 10 people`, tone: quick ? "text-data-good-ink" : "text-data-bad-ink" };
}

/** A step's colour on its road: red where it stopped, lime where the road is, else its own by its place. */
function stepColor(path: TimelinePath, key: string, hereKey: string | null): string {
  const at = path.steps.findIndex((s) => s.key === key);
  if (path.steps[at]?.state === "stopped") return "var(--chart-red)";
  return key === hereKey ? "var(--primary)" : STEP_COLORS[Math.max(0, at) % STEP_COLORS.length]!;
}

const hereKeyOf = (path: TimelinePath, at: number | undefined): string | null => (at === undefined ? null : path.steps[at]!.key);

/** One step of the road with everything the site knows about it. */
export interface RoadLeg {
  step: PathStep;
  leg: Leg;
  color: string;
  /** The step the road is at. */
  here: boolean;
  /** Before the step they're at, with no date saved. */
  behind: boolean;
  /** When it's likely decided, on the step the road is at. */
  window: RoadWindow | null;
  /** Its days beside other people's. */
  beside: BesideProps | null;
  /** Where too few people reported the step, USCIS's posted time for the case's own form, category and office. */
  posted: PostedComparison | null;
  /** How long it usually takes, where nothing closer to this case is known. */
  usual: StepUsual | null;
  /** The visa step's wait while the case lacks the facts its line is read by. */
  waitsOn: string | null;
}

/** A step as its own dates say it, with no estimate and nobody beside it. */
export type PlainLeg = Pick<RoadLeg, "step" | "leg" | "color" | "here">;

/** A road's steps from their dates alone: a work visa case's, and a client's on their firm's page. */
export function plainLegs(t: MyTimeline, today: string): PlainLeg[] {
  const path = timelinePath(t, today);
  const hereKey = hereKeyOf(path, pathGlance(path, today).here?.index);
  return path.steps.map((s) => ({ step: s, leg: legOf(s, path, null, today), color: stepColor(path, s.key, hereKey), here: hereKey === s.key }));
}

/**
 * A person's road as legs, each with its likely end and how its days compare: what the timeline draws and what the case
 * page's own road reads, worked out once so the two can't disagree. `timeline` is another road's own (the person's H-1B,
 * visaTimeline), which has its petition's likely end and nobody to compare with.
 */
export function useRoadLegs(caseData: Record<string, unknown>, today: string, { timeline, plan = null }: { timeline?: MyTimeline; plan?: UsualFigures | null } = {}) {
  const t = timeline ?? myTimeline(caseData, today);
  // A TPS, DACA, naturalization, O-1 or OPT road has no green card at its end: its own words when it rests
  // (convex/lib/road/caseRoadView.ts), its form as USCIS names it.
  const ownForm = !timeline && hasNoGreenCard(caseData) ? uscisFormOf(OWN_ROAD_FORM[caseData.caseBasis as keyof typeof OWN_ROAD_FORM]) : null;
  // The bulletin belongs to the green card road; an H-1B waits on none.
  const withVisa = useVisaCurrent(timeline ? null : [caseData]);
  const window = useRoadWindow(withVisa(caseData));
  const windowRow = window ? (WINDOW_STEP[window.step] ?? null) : null;
  const path = timelinePath(t, today, { until: window?.to });
  const glance = pathGlance(path, today);
  const hereKey = hereKeyOf(path, glance.here?.index);
  const colorOf = (key: string): string => stepColor(path, key, hereKey);
  const { figures } = useStepFigures(!timeline, typeof caseData.i485FieldOffice === "string" ? caseData.i485FieldOffice : null, caseData.caseBasis);
  const usualOf = (s: PathStep): StepUsual | null =>
    timeline || ownForm || (s.state !== "now" && s.state !== "ahead") || !USUAL_ID[s.key] || (s.key === "petition" && caseData.caseBasis === "family")
      ? null
      : stepUsual(USUAL_ID[s.key]!, caseData as never, { plan, stepFigures: figures, main: caseData });
  const corpus = useCaseCorpus();
  const peers = useStepPeers(!timeline && !ownForm, caseData.caseBasis);
  const own = caseData as PeerCase;
  const hereAt = glance.here?.index ?? -1;
  const beside = path.steps.map((s) => (timeline || ownForm ? null : besideStep(s, path, hereAt, own, peers, figures, today)));
  // Where too few people reported the step, USCIS's posted time for the case's own form, category and office.
  const posted = path.steps.map((s, i): PostedComparison | null =>
    timeline || beside[i] || (s.state !== "now" && s.state !== "done") ? null : comparePosted(s.key, s.state, caseData, figures, today, decidedOn(s)),
  );
  /** A decision still ahead on another form than the one pending: how long USCIS posts for it. */
  const postedAhead = (s: PathStep, i: number): StepUsual | null => {
    if (timeline || s.state !== "ahead" || i < hereAt || !/Decision$|GreenCard$|WorkPermit$/.test(s.key)) return null;
    const of = postedStepOf(s.key, caseData);
    if (path.steps.some((x, n) => posted[n] && postedStepOf(x.key, caseData) === of)) return null;
    const at = postedTimeOf(s.key, caseData, figures);
    return at?.time ? { figure: `within ${monthsText(at.time.min, at.time.max)}`, source: `For 8 in 10 ${at.group} (USCIS's posted time, ${day(at.time.postedOn)})` } : null;
  };
  /** What a step ahead's comparison adds: the days it would mean, when the step before it has likely days, and premium's. */
  const aheadOf = (s: PathStep, i: number): Pick<BesideProps, "dates" | "also" | "lead"> => {
    const c = beside[i];
    if (!c || c.when !== "ahead") return {};
    const before = path.steps[i - 1];
    const days = before && window && windowRow === before.key && (s.key === "petition" || s.key === "card") ? aheadDays(c, window, today) : null;
    const faster = s.key === "petition" && c.unit === "day" && caseData.caseBasis !== "family" ? compareStep("petition", "ahead", { ...own, i140PremiumProcessing: true }, peers, figures, today) : null;
    return {
      lead: s.key === "undecided" ? "If you file an I-485" : null,
      dates: days ? { ...days, supposing: s.key === "petition" ? `If it's filed the day your ${before!.title} is decided` : "If your I-485 is approved on time" } : null,
      also: faster ? `With premium processing, half are decided within ${inUnits(faster.median, faster)}.` : null,
    };
  };
  const lineLacks = timeline || ownForm ? [] : lineFactsMissing(caseData);
  const legs = path.steps.map((s, i): RoadLeg => {
    const likely = windowRow === s.key ? window : null;
    return {
      step: s,
      leg: legOf(s, path, likely, today),
      color: colorOf(s.key),
      here: hereKey === s.key,
      behind: glance.here !== null && i < hereAt && s.state === "ahead",
      window: likely,
      beside: beside[i] ? { c: beside[i]!, month: s.state === "now" ? monthStanding(s.key as PeerStep, own, { corpus, figures }) : null, ...aheadOf(s, i) } : null,
      posted: posted[i] ?? null,
      usual: beside[i] || posted[i] ? null : (usualOf(s) ?? postedAhead(s, i)),
      waitsOn: s.key === "line" && s.state === "ahead" && lineLacks.length > 0 ? dependsOn(lineLacks) : null,
    };
  });
  /** How a day inside a pending I-485 (biometrics, the work permit) compares with other people's same day. */
  const paceOnTheWay = (s: PathStep, field: string | undefined, days: number | null): StopPace | null => {
    const step = field && s.key === "adjustment" ? ON_THE_WAY[field] : undefined;
    if (!step) return null;
    const c = compareStep(step, "done", own, peers, figures, today);
    return c ? stopPace(c) : (step === "ead" || step === "ap") && days !== null ? PAPER_PACE[paperPosted(step, days, caseData, figures) ?? "none"] : null;
  };
  return { t, path, glance, window, ownForm, hereAt, colorOf, legs, paceOnTheWay };
}
