"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { familyFollowsCase } from "@convex/lib/perm/greenCard";
import { roadShownOf, roadUnderWay, type OwnRoadCandidate } from "@convex/lib/ownRoad";
import { OnYourCase } from "@/components/cases/OnYourCase";
import { buttonVariants } from "@/components/ui/button";
import { analytics } from "@/lib/analytics";
import { pushWithProgress } from "@/lib/navigationProgress";
import { cn } from "@/lib/utils";

type Whose = "own" | "spouse" | "child";

const WHOSE_CHOICES: readonly { whose: Whose; label: string }[] = [
  { whose: "own", label: "A new case of my own" },
  { whose: "spouse", label: "My spouse’s case" },
  { whose: "child", label: "My child’s case" },
];

/**
 * No number to hand: the road is made empty and its own page opens, where the filing dates, the employer and the
 * category stand in for the number until it's found (convex/myRoad.ts `start`). Once the person's road is under way
 * (roadUnderWay), it asks whose dates they are first: a new case of their own, a spouse's or a child's (linked to the
 * road, on its petition or not), or the case they already have. It never sends them back to that case without asking.
 */
export function StartFromDates({
  onStarted,
  asButton = false,
}: {
  onStarted?: (caseId: Id<"cases">) => void | Promise<void>;
  /** Its button alone, where the page has already said there's no number to hand. */
  asButton?: boolean;
}): ReactNode {
  const start = useMutation(api.myRoad.start);
  const cases = useQuery(api.cases.list, {});
  const router = useRouter();
  const legendId = useId();
  const [busy, setBusy] = useState<Whose | "road" | null>(null);
  const [asking, setAsking] = useState(false);
  // The spouse or child whose case it is, while the page asks whether they're on the person's own petition.
  const [member, setMember] = useState<"spouse" | "child" | null>(null);
  const [failed, setFailed] = useState(false);
  const road = cases ? roadShownOf(cases as unknown as (OwnRoadCandidate & { _id: Id<"cases"> })[]) : null;
  const underWay = road !== null && roadUnderWay(road);

  const go = async (whose: Whose | null, derivative = false) => {
    setBusy(whose ?? "road");
    setFailed(false);
    try {
      const { caseId } = await start(
        whose === null ? {} : whose === "own" ? { whose } : { whose, derivative, ...(road ? { mainCaseId: road._id } : {}) },
      );
      analytics.capture("road_started_from_dates", whose === null ? {} : { whose });
      if (onStarted) await onStarted(caseId);
      else pushWithProgress(router, `/cases/${caseId}`);
    } catch {
      setFailed(true);
      setBusy(null);
    }
  };

  return (
    <div className={cn("text-base", asButton ? "w-full" : "mt-3")}>
      <p>
        {asButton ? null : "No number? "}
        <button
          type="button"
          disabled={busy !== null}
          aria-busy={busy === "road"}
          aria-expanded={underWay ? asking : undefined}
          onClick={() => (underWay ? setAsking(true) : void go(null))}
          className={asButton ? buttonVariants({ variant: "outline", className: "h-auto min-h-11 max-w-full whitespace-normal text-left" }) : "link inline-flex min-h-11 items-center font-semibold"}
        >
          {busy === "road" ? "Opening your case" : "Start from your dates"}
        </button>
      </p>{" "}
      {underWay && asking && road && member ? (
        <div className="mt-5">
          <OnYourCase role={member} busy={busy !== null} onPick={(onThis) => void go(member, onThis)} onBack={() => setMember(null)} />
        </div>
      ) : underWay && asking && road ? (
        <div role="group" aria-labelledby={legendId} className={asButton ? "mt-5" : "mt-2"}>
          <p id={legendId} className="text-sm font-semibold text-foreground">
            You already have a case. Whose dates are these?
          </p>{" "}
          <div className={cn("mt-2 grid grid-cols-1 gap-2 [&>*]:min-w-0", !asButton && "sm:grid-cols-2")}>
            {WHOSE_CHOICES.map((c) => (
              <button
                key={c.whose}
                type="button"
                disabled={busy !== null}
                aria-busy={busy === c.whose}
                onClick={() => (c.whose !== "own" && road && familyFollowsCase(road as Parameters<typeof familyFollowsCase>[0]) ? setMember(c.whose) : void go(c.whose))}
                className="flex min-h-11 items-center border-2 border-input bg-card px-3 text-left text-sm font-semibold hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {busy === c.whose ? "Starting that case" : c.label}
              </button>
            ))}{" "}
            <Link
              href={`/cases/${road._id}`}
              className="flex min-h-11 items-center border-2 border-input bg-card px-3 text-sm font-semibold hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              The case I already have
            </Link>
          </div>
        </div>
      ) : null}{" "}
      {failed ? <p className="text-sm font-semibold text-data-warn-ink">That didn&apos;t open just now. Try again in a minute.</p> : null}
    </div>
  );
}
