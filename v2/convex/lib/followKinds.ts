/**
 * What an `employerAlerts` row follows, read from its key: an employer's PERM cases (the page's own slug), a law firm's
 * results (firmFollow.ts), an employer's H-1B filings (h1bFollow.ts), its open jobs (jobsFollow.ts) or an immigration
 * court (courtFollow.ts). The words each kind uses in its emails are here, so the confirmation, the alert and their text versions can't say different things.
 */
import { followFooter, followPromise, type FollowScope } from "../../src/lib/employerCaseMoves";
import { COURT_CLOSING, COURT_FOLLOW_PROMISE, courtFollowFooter, courtFollowOpen, courtOfFollow } from "./courtFollow";
import { FIRM_CLOSING, FIRM_FOLLOW_PROMISE, firmFollowFooter, firmOfFollow } from "./firmFollow";
import { H1B_CLOSING, H1B_FOLLOW_PROMISE, h1bFollowFooter, h1bOfFollow } from "./h1bFollow";
import { jobsFollowFooter, jobsFollowName, jobsOfFollow, jobsPromise, searchFollowName, searchFooter, searchOfFollow, searchPromise, jobSearchOpen, type SearchSays } from "./jobsFollow";

export type FollowKind = "employer" | "firm" | "h1b" | "court" | "jobs" | "search";
/** The kinds the shared sweep tells (convex/employerAlerts.ts). Open jobs, an employer's or a search's, have a run of their own (convex/jobFollows.ts). */
export type MovedKind = Exclude<FollowKind, "jobs" | "search">;
export const toldByJobsRun = (kind: FollowKind): kind is "jobs" | "search" => kind === "jobs" || kind === "search";

/** A firm's quarter, an H-1B week or a court's month in its parts: the heading's count, and its split as bars or the next figure under it. */
export interface ToldInParts {
  head: string;
  split?: { n: number; label: string; fill: "good" | "bad" | "withdrawn" | "count" }[];
  rest?: string;
}

export const followKind = (key: string): FollowKind =>
  firmOfFollow(key) !== null ? "firm" : h1bOfFollow(key) !== null ? "h1b" : courtOfFollow(key) !== null ? "court" : jobsOfFollow(key) !== null ? "jobs" : searchOfFollow(key) !== null ? "search" : "employer";

/** The slug of the page a follow is about, whichever its kind; a search's own digest, which has no page. */
export const followedSlug = (key: string): string => firmOfFollow(key) ?? h1bOfFollow(key) ?? courtOfFollow(key) ?? jobsOfFollow(key) ?? searchOfFollow(key) ?? key;

/** What a follow of open jobs keeps to, beside its row's name and key: how often, and the title, state and sponsorship picked. */
export interface FollowPicks {
  scope?: FollowScope;
  jobTitle?: string;
  jobState?: string;
  jobSays?: SearchSays;
}

export const jobFilterOf = (picks: FollowPicks) => ({ title: picks.jobTitle, state: picks.jobState, says: picks.jobSays });

/**
 * A follow of a firm, an employer's H-1B filings or open jobs, a search of open jobs or a court, as its owner's lists of follows name it, or
 * null for a PERM follow.
 */
export function namedFollow(key: string, name: string, picks: FollowPicks = {}): string | null {
  const kind = followKind(key);
  if (kind === "jobs") return jobsFollowName(name, picks.scope ?? "group", jobFilterOf(picks));
  if (kind === "search") return searchFollowName(picks.scope ?? "group", jobFilterOf(picks));
  if (kind === "firm") return `${name}, a law firm: DOL's quarterly results`;
  if (kind === "h1b") return `${name}, new H-1B filings`;
  return kind === "court" ? `${name}, its cases waiting and typical wait` : null;
}

export function promiseOf(kind: FollowKind, scope: FollowScope): string {
  return kind === "jobs" ? jobsPromise(scope) : kind === "search" ? searchPromise({}, scope) : kind === "firm" ? FIRM_FOLLOW_PROMISE : kind === "h1b" ? H1B_FOLLOW_PROMISE : kind === "court" ? COURT_FOLLOW_PROMISE : followPromise(scope);
}

export function footerOf(kind: FollowKind, name: string, scope: FollowScope): string {
  return kind === "jobs" ? jobsFollowFooter(name, scope) : kind === "search" ? searchFooter(scope, {}) : kind === "firm" ? firmFollowFooter(name) : kind === "h1b" ? h1bFollowFooter(name) : kind === "court" ? courtFollowFooter(name) : followFooter(name, scope);
}

/** The closing lines of the kinds told from a count, null for a PERM follow, whose closing names its census day. */
export const COUNT_CLOSING: Record<MovedKind, string | null> = { employer: null, firm: FIRM_CLOSING, h1b: H1B_CLOSING, court: COURT_CLOSING };

/** What one stop link ends, for its label and its page: every follow the address has. Courts are named once they can be followed. */
export const stopWords = (join: "and" | "or"): string => {
  const words = ["employer", "law firm", ...(courtFollowOpen() ? ["immigration court"] : []), ...(jobSearchOpen() ? ["job search"] : [])];
  return `${words.slice(0, -1).join(", ")} ${join} ${words[words.length - 1]}`;
};
