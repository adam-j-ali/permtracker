/**
 * When a consulate's state changed: the dated record beside today's list (postStatus.ts).
 *
 * The list is kept by hand from State's own pages, so its record is too. Whoever changes a post in IV_POST_STATUS adds
 * one row here in the same commit, dated the day the page was read; postStatusHistory.test.ts replays the rows from the
 * first read and fails when they don't end at today's list. The first read says only what each post was that day: when it
 * became so was never seen, so it's never given a day, and no row is dated earlier than the read that found it.
 */
import type { PostStatus } from "./postStatus";

/** "open": off the list, so State's pages no longer say it isn't holding immigrant visa interviews. */
export type PostState = PostStatus["state"] | "open";

export interface PostStateChange {
  /** The post's page address, as IV_POST_STATUS keys it. */
  slug: string;
  /** The day State's page was read and said so. */
  on: string;
  from: PostState;
  to: PostState;
}

/** What the first read found, on its day. Never edited: a change is a row below. */
export const FIRST_READ: { on: string; closed: readonly string[]; limited: readonly string[] } = {
  on: "2026-12-21",
  closed: [
    "kabul", "moscow", "vladivostok", "yekaterinburg", "minsk", "caracas", "sanaa", "damascus", "khartoum", "tripoli",
    "port-au-prince", "asmara", "juba", "bamako", "niamey", "ouagadougou", "bangui", "mogadishu", "harare",
    "kinshasa", "baghdad", "erbil", "riyadh", "jeddah", "dhahran", "abuja", "antananarivo", "banjul", "brazzaville",
    "bujumbura", "conakry", "cotonou", "freetown", "gaborone", "libreville", "lilongwe", "lusaka", "maputo", "maseru",
    "mbabane", "n-djamena", "nouakchott", "windhoek", "lome", "kampala",
  ],
  limited: ["abu-dhabi", "dubai", "doha"],
};

/** Every change seen since, oldest first. */
export const POST_STATE_CHANGES: readonly PostStateChange[] = [];

/** The newest change seen at a post, or null while none has been. */
export function lastChangeOf(slug: string | null | undefined, changes: readonly PostStateChange[] = POST_STATE_CHANGES): PostStateChange | null {
  return changes.findLast((c) => c.slug === slug) ?? null;
}

/** The changes replayed from the first read: every post not open, with its state. Throws on a row that doesn't follow the last. */
export function replayed(changes: readonly PostStateChange[] = POST_STATE_CHANGES): Record<string, PostState> {
  const now = new Map<string, PostState>([
    ...FIRST_READ.closed.map((s) => [s, "closed"] as const),
    ...FIRST_READ.limited.map((s) => [s, "limited"] as const),
  ]);
  let day = FIRST_READ.on;
  for (const c of changes) {
    const held = now.get(c.slug) ?? "open";
    if (c.on <= FIRST_READ.on || c.on < day) throw new Error(`${c.slug}: ${c.on} is before the read that came before it`);
    if (c.from !== held || c.to === held) throw new Error(`${c.slug} was ${held} before ${c.on}`);
    day = c.on;
    if (c.to === "open") now.delete(c.slug);
    else now.set(c.slug, c.to);
  }
  return Object.fromEntries(now);
}
