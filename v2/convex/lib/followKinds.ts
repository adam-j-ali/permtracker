/**
 * What an `employerAlerts` row follows, read from its key: an employer's PERM cases (the page's own slug), a law firm's
 * results (firmFollow.ts) or an employer's H-1B filings (h1bFollow.ts). The words each kind uses in its emails are here,
 * so the confirmation, the alert and their text versions can't say different things.
 */
import { followFooter, followPromise, type FollowScope } from "../../src/lib/employerCaseMoves";
import { FIRM_CLOSING, FIRM_FOLLOW_PROMISE, firmFollowFooter, firmOfFollow } from "./firmFollow";
import { H1B_CLOSING, H1B_FOLLOW_PROMISE, h1bFollowFooter, h1bOfFollow } from "./h1bFollow";

export type FollowKind = "employer" | "firm" | "h1b";

export const followKind = (key: string): FollowKind => (firmOfFollow(key) !== null ? "firm" : h1bOfFollow(key) !== null ? "h1b" : "employer");

/** The slug of the page a follow is about, whichever its kind. */
export const followedSlug = (key: string): string => firmOfFollow(key) ?? h1bOfFollow(key) ?? key;

export function promiseOf(kind: FollowKind, scope: FollowScope): string {
  return kind === "firm" ? FIRM_FOLLOW_PROMISE : kind === "h1b" ? H1B_FOLLOW_PROMISE : followPromise(scope);
}

export function footerOf(kind: FollowKind, name: string, scope: FollowScope): string {
  return kind === "firm" ? firmFollowFooter(name) : kind === "h1b" ? h1bFollowFooter(name) : followFooter(name, scope);
}

/** The closing lines of the kinds told from a count, null for a PERM follow, whose closing names its census day. */
export const COUNT_CLOSING: Record<FollowKind, string | null> = { employer: null, firm: FIRM_CLOSING, h1b: H1B_CLOSING };
