/**
 * What a follow's row (`employerAlerts`) drops when a request is answered or the follow ends, wherever that happens: the
 * confirm click, a stop link, the preferences page, an account's move, an address that can't take mail.
 */
import { followScope } from "../../src/lib/employerCaseMoves";
import type { Doc } from "../_generated/dataModel";

/** Everything a form staged, gone: confirmed, or taken back. */
export const NOTHING_STAGED = {
  pendingSlug: undefined,
  pendingName: undefined,
  pendingScope: undefined,
  pendingJobTitle: undefined,
  pendingJobState: undefined,
  pendingJobSays: undefined,
  confirmationOwed: undefined,
} as const;

/** What ending a follow writes: a job title, a state and a sponsorship choice picked for it go with it. */
export const followStopped = (at: number) => ({ ...NOTHING_STAGED, jobTitle: undefined, jobState: undefined, jobSays: undefined, unsubscribedAt: at });

type Picks = Pick<Doc<"employerAlerts">, "scope" | "jobTitle" | "jobState" | "jobSays">;

/** What a request staged on a row asked for, in a follow's own fields. */
export const stagedPicks = (r: Doc<"employerAlerts">): Picks => ({ scope: r.pendingScope, jobTitle: r.pendingJobTitle, jobState: r.pendingJobState, jobSays: r.pendingJobSays });

/** Whether two requests for one employer ask for the same thing. */
export const samePicks = (a: Picks, b: Picks): boolean =>
  followScope(a.scope) === followScope(b.scope) && a.jobTitle === b.jobTitle && a.jobState === b.jobState && a.jobSays === b.jobSays;
