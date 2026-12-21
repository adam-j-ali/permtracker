"use client";

import { useCallback, useEffect, useId, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowLeftIcon,
  BriefcaseIcon,
  CalendarCheckIcon,
  CaretDownIcon,
  CaretRightIcon,
  CertificateIcon,
  FlagIcon,
  GraduationCapIcon,
  IdentificationCardIcon,
  LightbulbIcon,
  MedalIcon,
  ShieldCheckIcon,
  StarIcon,
  UmbrellaIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { daysBetween } from "@convex/lib/time";
import { FieldInput, useSaveField } from "@/components/cases/detail/MyCaseDetails";
import { RoadNumberForm } from "@/components/dashboard/RoadNumberForm";
import { RoadStations, type LaneState } from "@/components/greenCard/JourneyMap";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { SiteImage } from "@/components/ui/site-image";
import { useCarriedNumber } from "@/hooks/useCarriedDates";
import { useOpenRoads, withOpenRoads } from "@/hooks/useOpenRoads";
import { carriedNumberNoun, forgetCarriedNumber } from "@/lib/carriedCase";
import { WAITING_HOME_NAME } from "@/lib/constants/navigation";
import { caseRoadView, roadNameOf } from "@/lib/caseRoadView";
import { handleOperationError } from "@/lib/errors";
import { GOAL_CHOICES, type Goal } from "@/lib/myCase/goals";
import { h1bSteps } from "@/lib/myCase/h1bSteps";
import type { MyRoadAsk } from "@/lib/myCase/road";
import { roadCaseOf, visaCaseOf } from "@/lib/myCase/roadCase";
import { setupAsks, setupProgress, setupStart, type ManagingStage, type SetupStage } from "@/lib/onboarding/waitingSetup";
import { readerToday } from "@/lib/readerToday";
import { cn } from "@/lib/utils";

type Row = Record<string, unknown> & { _id: string; _creationTime: number };
type Screen = "goal" | "number" | "answer" | "line";

/** Each goal's picture beside its words, so the choices read at a glance. */
const GOAL_ICON: Record<Goal, ComponentType<{ className?: string; weight?: "bold" | "regular" }>> = {
  perm: BriefcaseIcon,
  niw: LightbulbIcon,
  eb1a: MedalIcon,
  family: UsersThreeIcon,
  asylum: ShieldCheckIcon,
  tps: UmbrellaIcon,
  daca: CertificateIcon,
  n400: FlagIcon,
  o1: StarIcon,
  opt: GraduationCapIcon,
  i751: CalendarCheckIcon,
  h1b: IdentificationCardIcon,
};

/**
 * Setup for someone waiting on their own green card, one question a screen under a bar that starts part full
 * (src/lib/onboarding/waitingSetup.ts): what they're waiting on, then a number from their case, then their own road as
 * it now stands, then at most two facts the road still lacks, each optional. With no number to hand, the road starts
 * from its dates and the filing day is asked first. A reload opens on the first thing still unknown.
 *
 * A number they looked up and chose "Save it to my road" for (src/lib/carriedCase.ts) is in the box already, so adding
 * it is one press. Nothing sends the person out of the app; setup's last step, the tour's offer, follows in the wizard.
 */
export function WaitingSetup(): ReactNode {
  const cases = useQuery(api.cases.list, {}) as Row[] | undefined;
  const { carried, key } = useCarriedNumber();
  const finish = useMutation(api.onboarding.updateOnboardingStep);
  // Where setup opens comes from what the account already holds; once the person moves, their screen holds.
  const [moved, setScreen] = useState<Screen | null>(null);
  const [goal, setGoal] = useState<Goal | null>(null);
  const [sawGoal, setSawGoal] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [noNumber, setNoNumber] = useState(false);
  const [asks, setAsks] = useState<MyRoadAsk[] | null>(null);
  const [at, setAt] = useState(0);
  const finished = useRef(false);

  const rows = cases ?? [];
  const road = cases ? roadCaseOf(rows) : null;
  const visa = cases ? visaCaseOf(rows) : null;
  const screen: Screen | null = moved ?? (cases === undefined ? null : setupStart({ road, visa: !!visa, carried: !!carried }));

  /** On to setup's last step, the tour's offer, once; a failure here mustn't trap the person. */
  const done = useCallback(async () => {
    if (finished.current) return;
    finished.current = true;
    try {
      await finish({ step: "completion" });
    } catch (error) {
      finished.current = false;
      handleOperationError(error, { userMessage: "Couldn't save your onboarding step.", context: { operation: "waitingSetup.finish" }, silent: true });
    }
  }, [finish]);

  // The road's open questions, read once as their stage opens (a road started just now may take a moment to arrive), so
  // an answer never reshuffles the ones after it. With none open, setup is done.
  useEffect(() => {
    if (screen !== "line" || asks !== null) return;
    // An H-1B asks nothing more of setup.
    if (!road) {
      if (visa) void done();
      return;
    }
    const list = setupAsks(road, { noNumber });
    if (list.length === 0) void done();
    else setAsks(list);
  }, [screen, asks, road, visa, noNumber, done]);

  if (screen === null) return null;

  const stage: Exclude<SetupStage, "account"> = screen === "goal" ? "goal" : screen === "number" ? "number" : "line";
  const within = screen === "line" && asks ? (at + 1) / (asks.length + 1) : 0;
  const leftInStage = screen === "line" && asks ? asks.length - at : undefined;

  return (
    <div className="flex flex-col">
      <SetupBar stage={stage} within={within} leftInStage={leftInStage} />{" "}
      <div className="mt-6">
        {screen === "goal" ? (
          <GoalScreen
            onPicked={(g) => {
              setGoal(g);
              setSawGoal(true);
              setScreen("number");
            }}
            onSkip={() => {
              setSawGoal(true);
              setScreen("number");
            }}
          />
        ) : screen === "number" ? (
          <NumberScreen
            goal={goal}
            carried={carried}
            carriedKey={key}
            onBack={sawGoal ? () => setScreen("goal") : undefined}
            onAdded={(message) => {
              forgetCarriedNumber();
              setSaid(message);
              setScreen("answer");
            }}
            onStarted={() => {
              setNoNumber(true);
              setScreen("line");
            }}
            onSkip={() => void done()}
          />
        ) : screen === "answer" ? (
          <AnswerScreen road={road} visa={visa} said={said} onNext={() => setScreen("line")} />
        ) : asks && road && asks[at] ? (
          <AskScreen
            key={asks[at]!.field}
            caseId={road._id as Id<"cases">}
            ask={asks[at]!}
            onNext={() => (at + 1 < asks.length ? setAt(at + 1) : void done())}
          />
        ) : (
          <p role="status" className="text-base text-muted-foreground">
            Opening your road&hellip;
          </p>
        )}
      </div>
    </div>
  );
}

/**
 * The bar across the top: the stages behind in green, the one the person is on already started in lime, the rest open,
 * with words that count down ("Account made", "2 to go", "Last one"). `stages` is the side's list (MANAGING_STAGES for
 * the case manager); the waiting side's by default.
 */
export function SetupBar({
  stage,
  within = 0,
  stages,
  leftInStage,
}: {
  stage: Exclude<SetupStage, "account"> | Exclude<ManagingStage, "account">;
  within?: number;
  stages?: readonly string[];
  /** Questions still to answer inside this stage, the current one included. */
  leftInStage?: number;
}): ReactNode {
  const p = setupProgress(stage, within, stages, leftInStage);
  const pct = Math.round(p.share * 100);
  const donePct = Math.round(p.done * 100);
  const text = p.question ? `${p.words}. Question ${p.question.at} of ${p.question.of}.` : p.words;
  return (
    <div className="pr-12 sm:pr-16">
      <p className="text-sm font-semibold text-foreground" aria-hidden="true">
        {p.words}
      </p>{" "}
      <div
        role="progressbar"
        aria-label="Setup"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={text}
        className="mt-2 flex h-3 border-2 border-foreground bg-card"
      >
        <span className="h-full bg-[var(--chart-green)]" style={{ width: `${donePct}%` }} />
        {pct > donePct ? <span className="h-full border-l-2 border-foreground bg-primary" style={{ width: `${pct - donePct}%` }} /> : null}
      </div>
    </div>
  );
}

/** The green card roads, asked first; every other road is one tap further, under "Something else". */
const GREEN_CARD_GOALS: ReadonlySet<Goal> = new Set<Goal>(["perm", "niw", "eb1a", "family"]);

/** Each other road's short name, for the line that says what "Something else" holds. */
const SHORT_NAME: Partial<Record<Goal, string>> = {
  asylum: "asylum",
  tps: "TPS",
  daca: "DACA",
  n400: "citizenship",
  o1: "O-1",
  opt: "OPT",
  i751: "I-751",
  h1b: "H-1B",
};

/** "Asylum, TPS, DACA, citizenship, O-1, OPT, I-751 or H-1B": the roads the fold holds, in its own order. */
export function otherRoadsLine(goals: readonly Goal[]): string {
  const names = goals.map((g) => SHORT_NAME[g] ?? g);
  if (names.length === 0) return "";
  const line = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * "What are you waiting on?": one tap picks the road's kind (myRoad.setGoal), shown as picked only once it's saved. The
 * four green card roads show first, so the first question fits a phone's first screen; the others are folded under
 * "Something else", which names them.
 */
function GoalScreen({ onPicked, onSkip }: { onPicked: (g: Goal) => void; onSkip: () => void }) {
  const setGoal = useMutation(api.myRoad.setGoal);
  const goals = withOpenRoads(GOAL_CHOICES, useOpenRoads(), (c) => c.goal);
  const first = goals.filter((c) => GREEN_CARD_GOALS.has(c.goal));
  const others = goals.filter((c) => !GREEN_CARD_GOALS.has(c.goal));
  const headingId = useId();
  const othersId = useId();
  const [showOthers, setShowOthers] = useState(false);
  // The fold's button goes once it opens: focus moves to the first road it held, so a keyboard keeps its place.
  const othersRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (showOthers) othersRef.current?.querySelector("button")?.focus();
  }, [showOthers]);
  const [saving, setSaving] = useState<Goal | null>(null);
  const [picked, setPicked] = useState<Goal | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const pick = async (g: Goal) => {
    if (saving) return;
    setSaving(g);
    setRefusal(null);
    try {
      const result = await setGoal({ goal: g });
      if (result.ok) {
        setPicked(g);
        onPicked(g);
      } else setRefusal(result.message);
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn't save that choice.", context: { operation: "waitingSetup.setGoal" }, silent: true });
      setRefusal("Couldn't save that choice. Check your connection and try again.");
    } finally {
      setSaving(null);
    }
  };
  return (
    <fieldset aria-labelledby={headingId}>
      <h2 id={headingId} className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
        What are you waiting on?
      </h2>{" "}
      <p className="mt-2 text-base text-muted-foreground">It sets the steps on your road.</p>{" "}
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {first.map((c) => (
          <GoalChoice key={c.goal} goal={c.goal} label={c.label} on={picked === c.goal} saving={saving} onPick={pick} />
        ))}
        {others.length > 0 && !showOthers ? (
          <button
            type="button"
            aria-expanded={false}
            aria-controls={othersId}
            disabled={saving !== null}
            onClick={() => setShowOthers(true)}
            className={cn(
              "flex min-h-16 w-full items-center gap-4 border-2 border-dashed border-foreground bg-card p-3 text-left transition-colors hover:bg-accent",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold leading-snug">Something else</span>{" "}
              <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">
                <KeepWhole>{otherRoadsLine(others.map((c) => c.goal))}</KeepWhole>
              </span>
            </span>
            <CaretDownIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground" />
          </button>
        ) : null}
      </div>{" "}
      {others.length > 0 && showOthers ? (
        <div id={othersId} ref={othersRef} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
          {others.map((c) => (
            <GoalChoice key={c.goal} goal={c.goal} label={c.label} on={picked === c.goal} saving={saving} onPick={pick} />
          ))}
        </div>
      ) : (
        <div id={othersId} hidden />
      )}{" "}
      <p role="status" aria-live="polite" className={cn("text-sm font-semibold text-destructive-text", refusal ? "mt-3" : "sr-only")}>
        {refusal ?? ""}
      </p>{" "}
      <button type="button" onClick={onSkip} className="mt-4 inline-flex min-h-11 items-center text-base text-muted-foreground underline underline-offset-2 hover:text-foreground">
        Not sure yet? Skip this
      </button>
    </fieldset>
  );
}

/** One road to pick, its picture beside its words; lime once it's saved. */
function GoalChoice({
  goal,
  label,
  on,
  saving,
  onPick,
}: {
  goal: Goal;
  label: string;
  on: boolean;
  saving: Goal | null;
  onPick: (g: Goal) => Promise<void>;
}) {
  const Icon = GOAL_ICON[goal];
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-busy={saving === goal}
      disabled={saving !== null}
      onClick={() => void onPick(goal)}
      className={cn(
        "group flex min-h-16 w-full items-center gap-4 border-2 border-foreground p-3 text-left transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-wait",
        on ? "bg-primary text-primary-foreground shadow-hard-sm" : "bg-card hover:bg-accent",
      )}
    >
      <span aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center", on ? "bg-card" : "bg-tint")}>
        <Icon className="size-6" weight="bold" />
      </span>{" "}
      <span className="min-w-0 flex-1 text-base font-semibold leading-snug">
        <KeepWhole>{saving === goal ? "Saving" : label}</KeepWhole>
      </span>
      <CaretRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

/** The number from their case, in the home's own box (RoadNumberForm), with the goal's words for where to find it. */
function NumberScreen({
  goal,
  carried,
  carriedKey,
  onBack,
  onAdded,
  onStarted,
  onSkip,
}: {
  goal: Goal | null;
  carried: ReturnType<typeof useCarriedNumber>["carried"];
  carriedKey: string;
  onBack?: () => void;
  onAdded: (message: string) => void;
  onStarted: () => void;
  onSkip: () => void;
}) {
  const hint = goal ? GOAL_CHOICES.find((c) => c.goal === goal)?.hint : null;
  return (
    <div>
      {onBack ? (
        <button type="button" onClick={onBack} className="-mt-2 mb-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" /> Change what you&apos;re waiting on
        </button>
      ) : null}{" "}
      <h2 className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
        {carried ? <KeepWhole>{`Add the ${carriedNumberNoun(carried)} you looked up`}</KeepWhole> : "Add a number from your case"}
      </h2>{" "}
      <p className="mt-2 max-w-lg text-base text-muted-foreground">
        <KeepWhole>
          {carried
            ? "It's in the box. We fill in its dates, show where you are, and email you when it moves."
            : `${hint ?? "Your PERM case (G-100-…), your wage request (P-100-…) or a USCIS receipt from your I-797 notice."} We fill in its dates and email you when it moves.`}
        </KeepWhole>
      </p>{" "}
      <RoadNumberForm
        key={carriedKey}
        initialNumber={carried?.number ?? ""}
        initialForm={carried?.form ?? null}
        submitLabel="Add my case"
        className="mt-6 w-full"
        onAdded={onAdded}
        onStarted={() => onStarted()}
      />{" "}
      <div className="mt-4 flex flex-col items-start gap-1 border-t-2 border-border pt-3 text-sm sm:flex-row sm:items-center sm:justify-between">
        <a href="/case-search" target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
          Find the case by your employer&apos;s name
          <span className="sr-only"> (opens in a new tab)</span>
        </a>{" "}
        <button type="button" onClick={onSkip} className="inline-flex min-h-11 items-center text-muted-foreground underline underline-offset-2 hover:text-foreground">
          Skip for now
        </button>
      </div>
    </div>
  );
}

/** A road's stations and where the person is on it: the green card road, or their own H-1B. */
function roadOf(road: Row | null, visa: Row | null, today: string) {
  // `named`: the person's own name for the road, theirs, so the screen-sharing mask blurs it.
  if (road) {
    const steps = caseRoadView(road as never).map((s) => ({ key: s.id, name: s.name, state: s.state as LaneState, started: s.started }));
    return { title: roadNameOf(road, "Your green card"), named: roadNameOf(road, "") !== "", steps };
  }
  if (visa) {
    const steps = h1bSteps(visa as never, today).map((s) => ({ key: s.key, name: s.name, state: s.state as LaneState, started: s.started }));
    return { title: roadNameOf(visa, "Your H-1B"), named: roadNameOf(visa, "") !== "", steps };
  }
  return null;
}

/**
 * The person's own answer, before anything else is asked: their road as it now stands, the step they're at and how
 * long they've been at it, and what adding the number did.
 */
function AnswerScreen({ road, visa, said, onNext }: { road: Row | null; visa: Row | null; said: string | null; onNext: () => void }) {
  const today = readerToday();
  const drawn = roadOf(road, visa, today);
  const at = drawn ? drawn.steps.findIndex((s) => s.state === "now" || s.state === "stopped") : -1;
  const here = drawn && at >= 0 ? drawn.steps[at]! : null;
  const days = here?.started && here.started <= today ? daysBetween(here.started, today) : null;
  const next = drawn && here ? (drawn.steps.slice(at + 1).find((s) => s.state === "ahead") ?? null) : null;
  return (
    <div>
      <h2 className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
        {here ? <KeepWhole>{`You're at ${here.name}`}</KeepWhole> : "Your road is ready"}
      </h2>{" "}
      {said ? (
        <p className="mt-2 max-w-lg text-base text-muted-foreground" data-private>
          <KeepWhole>{said}</KeepWhole>
        </p>
      ) : null}{" "}
      {drawn ? (
        <div className="object object-mine mt-6 p-4 sm:p-5">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-heading text-lg font-bold" data-private={drawn.named ? true : undefined}>
              <KeepWhole>{drawn.title}</KeepWhole>
            </span>{" "}
            {at >= 0 ? <span className="font-mono text-sm font-bold text-muted-foreground">{`Step ${at + 1} of ${drawn.steps.length}`}</span> : null}
          </p>{" "}
          <RoadStations steps={drawn.steps} label={`${drawn.title}, step by step`} className="mt-3" />{" "}
          {days !== null || next ? (
            <div className="mt-4 flex flex-wrap items-end gap-x-8 gap-y-3 bg-tint p-3 sm:p-4">
              {days !== null && here ? (
                <p className="flex flex-col">
                  <span className="font-heading text-3xl font-bold leading-none tabular-nums">{days.toLocaleString("en-US")}</span>{" "}
                  <span className="mt-1 text-sm text-muted-foreground">
                    <KeepWhole>{`${days === 1 ? "day" : "days"} at ${here.name}`}</KeepWhole>
                  </span>
                </p>
              ) : null}{" "}
              {next ? (
                <span className="inline-flex w-fit items-center border-2 border-foreground bg-card px-2 py-0.5 text-sm font-semibold">
                  <KeepWhole>{`Next: ${next.name}`}</KeepWhole>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}{" "}
      <Button onClick={onNext} size="lg" className="mt-6 w-full sm:w-auto">
        Continue
      </Button>
    </div>
  );
}

/** One of the facts the road still lacks: optional, and said so, with a skip as plain as the save. */
function AskScreen({ caseId, ask, onNext }: { caseId: Id<"cases">; ask: MyRoadAsk; onNext: () => void }) {
  const save = useSaveField(caseId);
  const inputId = useId();
  const noteId = useId();
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const kind = ask.kind === "goal" ? "text" : ask.kind;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!draft.trim()) {
          setNote("Pick or type an answer, or skip it.");
          return;
        }
        setBusy(true);
        setNote(null);
        const { error } = await save({ field: ask.field, kind, value: null }, draft);
        setBusy(false);
        if (error) setNote(error);
        else onNext();
      }}
    >
      <p className="inline-flex border-2 border-dashed border-input px-2 py-0.5 text-sm font-semibold text-muted-foreground">Optional</p>{" "}
      <label htmlFor={inputId} className="mt-3 block font-heading text-2xl font-bold leading-tight sm:text-3xl">
        <KeepWhole>{ask.question}</KeepWhole>
      </label>{" "}
      <p className="mt-2 max-w-lg text-base text-muted-foreground">
        <KeepWhole>{ask.help}</KeepWhole>
      </p>{" "}
      <div className="mt-6 max-w-md">
        <FieldInput f={{ kind, field: ask.field }} id={inputId} value={draft} onChange={setDraft} describedBy={noteId} large autoFocus />
      </div>{" "}
      <p id={noteId} role="status" className={cn("text-sm font-semibold text-data-warn-ink", note ? "mt-2" : "sr-only")}>
        {note ?? ""}
      </p>{" "}
      <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <Button type="submit" size="lg" loading={busy} className="w-full sm:w-auto">
          Save
        </Button>{" "}
        <Button type="button" variant="ghost" size="lg" onClick={onNext} disabled={busy} className="w-full sm:w-auto">
          Skip
        </Button>
      </div>
    </form>
  );
}

/**
 * Setup's last screen on the waiting side: the bar full, the road they added (or, with none, the home they'll get,
 * drawn for a sample case), and the tour's offer.
 */
export function WaitingDone({ onTakeTour, onSkip }: { onTakeTour: () => void; onSkip: () => void }): ReactNode {
  const cases = useQuery(api.cases.list, {}) as Row[] | undefined;
  const rows = cases ?? [];
  const drawn = roadOf(cases ? roadCaseOf(rows) : null, cases ? visaCaseOf(rows) : null, readerToday());
  return (
    <div className="flex flex-col">
      <SetupBar stage="home" />{" "}
      <h2 className="mt-6 font-heading text-2xl font-bold leading-tight sm:text-3xl">{`${WAITING_HOME_NAME} is ready`}</h2>{" "}
      <p className="mt-2 max-w-lg text-base text-muted-foreground">
        {drawn
          ? "We'll email you when your case moves. A short tour shows where everything is."
          : `Add a number from your case to ${WAITING_HOME_NAME.toLowerCase()} any time, and your road fills in. A short tour shows where everything is.`}
      </p>{" "}
      {drawn ? (
        <div className="mt-6 border-2 border-border bg-card p-4">
          <p className="font-heading text-base font-bold" data-private={drawn.named ? true : undefined}>
            <KeepWhole>{drawn.title}</KeepWhole>
          </p>{" "}
          <RoadStations steps={drawn.steps} label={`${drawn.title}, step by step`} className="mt-2" />
        </div>
      ) : (
        <SampleHomePicture />
      )}{" "}
      <div className="mt-8 flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <Button onClick={onTakeTour} size="lg" className="w-full sm:w-auto">
          Take a short tour
        </Button>{" "}
        <Button onClick={onSkip} variant="ghost" size="lg" className="w-full sm:w-auto">
          {`Open ${WAITING_HOME_NAME.toLowerCase()}`}
        </Button>
      </div>{" "}
      <p className="mt-4 text-sm text-muted-foreground">You can replay the tour from Support in Settings.</p>
    </div>
  );
}

/** The home someone gets, as the app draws it for a sample case: the answer card, and the road under it. */
function SampleHomePicture() {
  return (
    <figure className="mt-6 w-full max-w-lg">
      <div className="relative pb-3 pr-3">
        <SiteImage
          src="/images/signup/green-card-answer.webp"
          width={1372}
          height={790}
          sizes="(min-width: 640px) 32rem, 92vw"
          className="h-auto w-full"
          alt={`${WAITING_HOME_NAME} for a sample case: the step it's at, when it's likely decided, what comes next, and the figures that place it in line.`}
        />{" "}
        <div className="relative -mt-4 ml-6 border-2 border-foreground bg-[#fafafa] p-2 shadow-hard">
          <SiteImage
            src="/images/signup/green-card-road.webp"
            width={2208}
            height={202}
            sizes="(min-width: 640px) 30rem, 85vw"
            className="h-auto w-full"
            alt="Its road: the wage request and recruitment done, PERM where the case is, then the I-140, visa availability, the I-485 or consulate, and the green card."
          />
        </div>
      </div>{" "}
      <figcaption className="mt-3 text-sm text-muted-foreground">{`${WAITING_HOME_NAME}, drawn for a sample case`}</figcaption>
    </figure>
  );
}
