/**
 * The search in each program's own words (Dec 2 2026: picking PERM showed "certified or approved" beside DOL's
 * "determination issued", which reads as a wage request's). A wage request is determined; a PERM case, an H-1B LCA
 * and an H-2A, H-2B or CW-1 filing are certified; a USCIS form is approved. The groups themselves stay one set
 * (src/lib/search/query.ts), so a search across programs still counts them together.
 */
import { PROGRAMS, type Program, type StatusGroup } from "./query";

/** Each group's plain name; the approved group's is the picked programs' word (`groupLabel`). */
export const GROUP_LABEL: Record<StatusGroup, string> = {
  waiting: "Waiting",
  approved: "Certified or approved",
  denied: "Denied",
  withdrawn: "Withdrawn",
  closed: "Closed",
  other: "Other",
};

const APPROVED_WORD: Record<Program, string> = {
  perm: "Certified",
  lca: "Certified",
  h2a: "Certified",
  h2b: "Certified",
  cw1: "Certified",
  pwd: "Determined",
  uscis: "Approved",
  report: "Approved",
};
const WORD_ORDER = ["Certified", "Determined", "Approved"];

/** "Certified", "Certified or determined", "Certified, determined or approved". */
function joined(words: string[]): string {
  const [first, ...rest] = words;
  if (!first) return "";
  if (rest.length === 0) return first;
  const tail = rest.map((w) => w.toLowerCase());
  return `${[first, ...tail.slice(0, -1)].join(", ")} or ${tail[tail.length - 1]}`;
}

/** A status group's name for the programs picked (every program when none is). */
export function groupLabel(group: StatusGroup, programs: readonly Program[]): string {
  if (group !== "approved") return GROUP_LABEL[group];
  const picked = programs.length ? programs : PROGRAMS;
  const words = WORD_ORDER.filter((w) => picked.some((p) => APPROVED_WORD[p] === w));
  return joined(words);
}

/** DOL's live record marks some certifications "DETERMINATION ISSUED", the wage requests' word; shown as certified. */
const CERTIFIES = new Set<string>(["perm", "lca", "h2a", "h2b", "cw1"]);

/** A case's status as its row shows it: DOL's own word, except a certification written in a wage request's word. */
export function statusShown(program: string, status: string): string {
  return CERTIFIES.has(program) && status.trim().toUpperCase() === "DETERMINATION ISSUED" ? "CERTIFIED" : status;
}
