"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { GoalPicker } from "@/components/onboarding/GoalPicker";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CARD_TITLE } from "@/lib/pageTitle";
import { goalWords, whoseOf } from "@/lib/myCase/road";
import { pushWithProgress } from "@/lib/navigationProgress";
import { upperFirst } from "@convex/lib/format";
import type { Id } from "../../../convex/_generated/dataModel";

const SKIP_KEY = (caseId: string) => `pt-myroad-skip-${caseId}`;

/** The questions this person skipped on this case, kept in this browser so they don't come back each visit. */
export function useSkips(caseId: string): [ReadonlySet<string>, (field: string) => void] {
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SKIP_KEY(caseId));
      const list: unknown = raw ? JSON.parse(raw) : [];
      if (Array.isArray(list)) setSkip(new Set(list.filter((x): x is string => typeof x === "string")));
    } catch {
      /* nothing kept: every question can be asked */
    }
  }, [caseId]);
  const add = (field: string) =>
    setSkip((prev) => {
      const next = new Set(prev).add(field);
      try {
        window.localStorage.setItem(SKIP_KEY(caseId), JSON.stringify([...next]));
      } catch {
        /* kept for this visit only */
      }
      return next;
    });
  return [skip, add];
}

/** The first question on an empty road of one's own: what the case is for, so its steps are the right ones. */
export function GoalAsk({ caseId, role, onSkip, heading }: { caseId: Id<"cases">; role?: unknown; onSkip?: () => void; heading?: string }): ReactNode {
  const words = goalWords(whoseOf({ householdRole: role }));
  const router = useRouter();
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId} className="object object-mine p-5 sm:p-7">
      {heading ? <h2 className={`${CARD_TITLE} mb-4`}>{heading}</h2> : null}{" "}
      <p id={headingId} className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
        {words.question}
      </p>{" "}
      <p className="mt-2 max-w-2xl text-base text-muted-foreground">
        <KeepWhole>{words.help}</KeepWhole>
      </p>{" "}
      {/* The person's H-1B is its own case, made when its first number is added on the home. */}
      <GoalPicker caseId={caseId} family={!!role} onPicked={(g) => (g === "h1b" ? pushWithProgress(router, "/cases/new") : undefined)} className="mt-5" />{" "}
      {onSkip ? (
        <button type="button" onClick={onSkip} className="link mt-3 inline-flex min-h-11 items-center text-base">
          Skip for now
        </button>
      ) : null}
    </div>
  );
}

const STEPS_LATER = "The steps appear once you say what the case is for.";

/** "Your case", "Your spouse's case". */
const whoseCase = (role: unknown): string => `${upperFirst(whoseOf({ householdRole: role }).whose)} case`;

/** A case nobody has said the purpose of, listed beside others: no road and no step, only the way to its question. */
export function UnknownCaseCard({ caseId, role, heading: H = "h2" }: { caseId: string; role?: unknown; heading?: "h2" | "h3" }): ReactNode {
  return (
    <article className="object object-mine p-5 sm:p-6">
      <H className={CARD_TITLE}>{whoseCase(role)}</H>{" "}
      <p className="mt-2 text-base text-muted-foreground">
        <KeepWhole>{STEPS_LATER}</KeepWhole>
      </p>{" "}
      <Link href={`/cases/${caseId}`} className="link mt-2 inline-flex min-h-11 items-center text-base font-semibold">
        Choose what the case is for
      </Link>
    </article>
  );
}

/**
 * The home's card for that case: the question itself, so picking draws the road right there. Skipped once, it stays one
 * line with the same choices behind a button.
 */
export function HomeGoalCard({ caseId, role }: { caseId: Id<"cases">; role?: unknown }): ReactNode {
  const [skip, addSkip] = useSkips(String(caseId));
  const [open, setOpen] = useState(false);
  if (!skip.has("goal") || open) {
    return <GoalAsk caseId={caseId} role={role} heading={whoseCase(role)} onSkip={skip.has("goal") ? undefined : () => addSkip("goal")} />;
  }
  return (
    <article className="object object-mine p-5 sm:p-7">
      <h2 className={CARD_TITLE}>{whoseCase(role)}</h2>{" "}
      <p className="mt-2 text-base text-muted-foreground">
        <KeepWhole>{STEPS_LATER}</KeepWhole>
      </p>{" "}
      <Button type="button" className="mt-4" onClick={() => setOpen(true)}>
        Choose what the case is for
      </Button>
    </article>
  );
}
