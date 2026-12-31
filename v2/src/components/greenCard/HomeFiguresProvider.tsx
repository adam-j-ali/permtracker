"use client";

import { createContext, use, useContext, type ReactNode } from "react";

import type { BulletinCheck } from "@/lib/bulletinCheck";
import type { AppCaseCorpus } from "@/lib/db/appCaseCorpus";
import type { FamilyLinePace } from "@/lib/familyReach";
import type { EmployerMove } from "@/lib/employerStages";
import type { PlanBase, PlanReading } from "@/lib/db/planFigures";

/**
 * The figures "Your green card" dates a person's road with, read once on the dashboard's server (each is a
 * `server-only` read of the public mirror) and handed down here: the case page's estimate corpus (getAppCaseCorpus),
 * the green card planner's figures (getPlanReading), the bulletin backtest that widens the line's window
 * (getBulletinCheck) and the family charts' pace (getFamilyLinePace). None of it depends on the account, so nothing
 * about a case leaves the browser.
 *
 * Without a provider the home reads `undefined` and says nothing of DOL's line or the steps' windows (the stories); a
 * part that couldn't be read comes as null, and the home says so.
 */
export interface HomeFigures {
  corpus: AppCaseCorpus | null;
  plan: {
    figures: PlanBase;
    asOf: NonNullable<PlanReading["asOf"]> | null;
    check: BulletinCheck | null;
    /** Each family line's pace, for a family road's place in line; null when it couldn't be read. */
    family?: FamilyLinePace | null;
    /** Where each step stands today, one line each: what the empty home's road says as a step is tapped (StartAtStep). */
    standing?: PlanReading["standing"];
  } | null;
  /** This week's employer-wide moves (employer_stages), for the employer line; null when unread. */
  employerMoves?: EmployerMove[] | null;
}

const HomeFiguresContext = createContext<HomeFigures | undefined>(undefined);

/**
 * `figures` may still be on its way: the dashboard hands over the promise, so its page is drawn in the server's first
 * pass and the browser is told of its scripts there (a page that awaited had them found only once the others had run).
 * The Suspense above this shows the skeleton meanwhile.
 */
export function HomeFiguresProvider({ figures, children }: { figures: HomeFigures | PromiseLike<HomeFigures>; children: ReactNode }) {
  const value = "then" in figures ? use(figures) : figures;
  return <HomeFiguresContext.Provider value={value}>{children}</HomeFiguresContext.Provider>;
}

/** The home's figures, or undefined with no provider above it. */
export function useHomeFigures(): HomeFigures | undefined {
  return useContext(HomeFiguresContext);
}
