/**
 * Which open jobs a typed title and a picked state keep, in SQL over `job_openings`: one rule for the sponsor finder's
 * open jobs (src/lib/openJobs.ts) and the emails about an employer's new jobs (convex/jobFollows.ts), so a follow is
 * told about the jobs the same words find on the site.
 */
import { LIKE_ESCAPE, likeContains } from "../../src/lib/db/like";

/** A list read longer ago than this isn't shown as open. */
export const OPEN_FOR_DAYS = 3;
const MAX_WORDS = 6;

export interface SqlPart {
  sql: string;
  args: string[];
}

/** A title with its slashes, brackets, hyphens and commas as spaces, so every word in it follows one. */
const TITLE_WORDS = "' ' || replace(replace(replace(replace(replace(title, '/', ' '), '(', ' '), '-', ' '), ',', ' '), '&', ' ')";

/** A typed word as titles open one: "engineers" finds Engineer and Engineering, "secretaries" finds Secretary. */
const stem = (word: string) => (word.length > 6 && /ies$/i.test(word) ? word.slice(0, -3) : word.length > 3 && /[^s]s$/i.test(word) ? word.slice(0, -1) : word);

/** The typed text as one run anywhere in the title, or every typed word opening a word of it, in any order. */
export function titleMatches(typed: string): SqlPart | null {
  const words = typed.split(/[\s/(),&-]+/).filter(Boolean).slice(0, MAX_WORDS).map(stem);
  if (!words.length) return null;
  return {
    sql: `(title LIKE ? ${LIKE_ESCAPE} OR (${words.map(() => `${TITLE_WORDS} LIKE ? ${LIKE_ESCAPE}`).join(" AND ")}))`,
    args: [likeContains(typed), ...words.map((w) => likeContains(` ${w}`))],
  };
}

/** What a posting's own words say about visa sponsorship, as the finder and the emails print it. */
export const SAYS_SPONSOR = {
  yes: "Says it sponsors visas",
  no: "Says it doesn't sponsor visas",
  unsaid: "Doesn't say plainly if it sponsors",
} as const;

/** A mark in the job's own list of places: a state's code, or "remote". */
export const placeMatches = (mark: string): SqlPart => ({ sql: `states LIKE ? ${LIKE_ESCAPE}`, args: [likeContains(`,${mark},`)] });
