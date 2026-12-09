"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, ListBulletsIcon } from "@phosphor-icons/react";

import { AddToMyRoad } from "@/components/dashboard/AddToMyRoad";
import { KeepWhole } from "@/components/ui/keep-whole";
import { myCaseRoad } from "@/lib/myCase/road";
import { cn } from "@/lib/utils";

export interface MyCaseCard {
  _id: string;
  householdRole?: "spouse" | "child" | null;
  [field: string]: unknown;
}

/**
 * The waiting side's "Your cases": a card per road the person keeps (their own, and a spouse's or child's), each saying
 * the step it's at and its main number, opening the road's own page; then the box that adds any number to their road.
 * The case manager's full list is one link away.
 */
export function MyCasesList({ cases, onShowAll }: { cases: MyCaseCard[]; onShowAll: () => void }): ReactNode {
  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-heading text-3xl font-bold leading-tight sm:text-4xl">Your cases</h1>{" "}
          <p className="mt-1 text-base text-muted-foreground">Your road, and the roads of family you follow.</p>
        </div>{" "}
        <button type="button" onClick={onShowAll} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
          <ListBulletsIcon className="size-5" weight="bold" aria-hidden="true" /> Every case in a list
        </button>
      </div>{" "}
      <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 [&>*]:min-w-0">
        {cases.map((c, i) => {
          const road = myCaseRoad(c);
          const now = road.steps.find((s) => s.state === "now") ?? null;
          const at = now ? road.steps.indexOf(now) : road.steps.length - 1;
          const number = road.steps.flatMap((s) => s.numbers).find((n) => n.value) ?? null;
          const whose = c.householdRole === "spouse" ? "Your spouse's case" : c.householdRole === "child" ? "Your child's case" : "Your case";
          return (
            <li key={c._id} className={cn("flex flex-col p-5", i === 0 ? "object object-mine" : "object")}>
              <p className="text-sm font-semibold text-muted-foreground">{whose}</p>{" "}
              <p className="mt-1 font-heading text-2xl font-bold leading-tight">
                <KeepWhole>{now ? now.title : "Green card received"}</KeepWhole>
              </p>{" "}
              <p className="mt-1 text-base text-muted-foreground">{`Step ${at + 1} of ${road.steps.length}`}</p>{" "}
              <ol aria-hidden="true" className="mt-4 flex items-center">
                {road.steps.map((s, j) => (
                  <li key={s.key} className={cn("flex items-center", j > 0 && "flex-1")}>
                    {j > 0 ? <span className={cn("h-0.5 flex-1", s.state === "ahead" ? "bg-foreground/20" : "bg-foreground")} /> : null}
                    <span
                      className={cn(
                        "size-4 border-2 border-foreground",
                        s.state === "done" && "bg-foreground",
                        s.state === "now" && "size-5 bg-primary",
                        s.state === "ahead" && "bg-card",
                      )}
                    />
                  </li>
                ))}
              </ol>{" "}
              {number ? (
                <p className="mt-4 text-sm text-muted-foreground">
                  <KeepWhole>{`${number.label} `}</KeepWhole>
                  <span className="font-mono font-bold text-foreground">{number.value}</span>
                </p>
              ) : null}{" "}
              <Link href={`/cases/${c._id}`} className="link mt-auto inline-flex min-h-11 items-center gap-2 pt-3 font-semibold">
                Open the road <ArrowRightIcon className="size-4" weight="bold" aria-hidden="true" />
              </Link>
            </li>
          );
        })}
      </ul>{" "}
      <AddToMyRoad />
    </div>
  );
}
