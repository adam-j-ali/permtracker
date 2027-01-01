"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useMutation } from "convex/react";
import { CaretRightIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ChoiceCard } from "@/components/onboarding/QuestionParts";
import { KeepWhole } from "@/components/ui/keep-whole";
import { useOpenRoads, withOpenRoads } from "@/hooks/useOpenRoads";
import type { BoldPictureName } from "@/lib/boldPictures";
import { kindPicture } from "@/lib/dayPictures";
import { handleOperationError } from "@/lib/errors";
import { GOAL_CHOICES, type Goal } from "@/lib/myCase/goals";
import { cn } from "@/lib/utils";

/** Each goal's picture beside its words, so the choices read at a glance: the picture its case wears in every list. */
const goalPicture = (goal: Goal): BoldPictureName => (goal === "perm" ? "queue" : goal === "niw" ? "books" : goal === "eb1a" ? "podium" : kindPicture(goal));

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
  h4: "H-4 work permit",
  k1: "K-1",
  other: "another form",
  h1b: "H-1B",
};

/** "Asylum, TPS, DACA, citizenship, O-1, OPT, I-751 or H-1B": the roads the fold holds, in its own order. */
function otherRoadsLine(goals: readonly Goal[]): string {
  const names = goals.map((g) => SHORT_NAME[g] ?? g);
  if (names.length === 0) return "";
  const line = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/**
 * What a case is for, one tap: it picks the road's kind (myRoad.setGoal), shown as picked only once it's saved. The four
 * green card roads show first, so the question fits a phone's first screen; the others are folded under "Something else",
 * which names them. Asked in setup, and on a case that has no road yet (`caseId`). An H-1B is only ever the person's own,
 * so a family member's case (`family`) doesn't offer it.
 */
export function GoalPicker({
  caseId,
  family = false,
  without,
  onPicked,
  className,
}: {
  caseId?: Id<"cases">;
  family?: boolean;
  /** Roads the page offers beside this already: the rest show at once, with no fold. */
  without?: ReadonlySet<Goal>;
  onPicked?: (g: Goal) => void;
  className?: string;
}) {
  const setGoal = useMutation(api.myRoad.setGoal);
  const goals = withOpenRoads(GOAL_CHOICES, useOpenRoads(), (c) => c.goal).filter((c) => !without?.has(c.goal));
  const first = without ? goals : goals.filter((c) => GREEN_CARD_GOALS.has(c.goal));
  const others = goals.filter((c) => !first.includes(c) && !(family && c.goal === "h1b"));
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
      const result = await setGoal({ goal: g, ...(caseId ? { caseId } : {}) });
      if (result.ok) {
        setPicked(g);
        onPicked?.(g);
      } else setRefusal(result.message);
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn't save that choice.", context: { operation: "GoalPicker.setGoal" }, silent: true });
      setRefusal("Couldn't save that choice. Check your connection and try again.");
    } finally {
      setSaving(null);
    }
  };
  return (
    <div className={className}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {first.map((c) => (
          <GoalChoice key={c.goal} goal={c.goal} label={family ? c.label.replace("on my own", "on their own") : c.label} on={picked === c.goal} saving={saving} onPick={pick} />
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
            <CaretRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground" />
          </button>
        ) : null}
      </div>{" "}
      {others.length > 0 && showOthers ? (
        <div id={othersId} ref={othersRef} className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
          {others.map((c) => (
            <GoalChoice key={c.goal} goal={c.goal} label={family ? c.label.replace("on my own", "on their own") : c.label} on={picked === c.goal} saving={saving} onPick={pick} />
          ))}
        </div>
      ) : (
        <div id={othersId} hidden />
      )}{" "}
      <p role="status" aria-live="polite" className={cn("text-sm font-semibold text-destructive-text", refusal ? "mt-3" : "sr-only")}>
        {refusal ?? ""}
      </p>
    </div>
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
  return (
    <ChoiceCard
      picture={goalPicture(goal)}
      label={saving === goal ? "Saving" : label}
      on={on}
      busy={saving === goal}
      disabled={saving !== null}
      onPick={() => void onPick(goal)}
    />
  );
}
