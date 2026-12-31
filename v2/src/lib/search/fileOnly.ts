/**
 * What a search leaves out because DOL's live record doesn't hold it. The live record gives a case's number, employer,
 * job title, status and dates; the rest arrives once DOL prints the decided case in a quarterly file. A filter on one
 * of those finds no newer case and none still waiting, so the answer says so, with the day the files run through.
 */
import { andWords } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";

import type { Program, SearchQuery } from "./query";

/** Each filter's word, for the programs whose live record lacks it. A wage request and an LCA name their visa live. */
const FILE_ONLY: readonly { word: string; asked: (q: SearchQuery) => boolean; programs: readonly FilePrograms[] }[] = [
  { word: "state", asked: (q) => q.states.length > 0, programs: ["perm", "pwd", "lca"] },
  { word: "occupation", asked: (q) => q.socs.length > 0, programs: ["perm", "pwd", "lca"] },
  { word: "wage", asked: (q) => q.wageMin !== null || q.wageMax !== null, programs: ["perm", "pwd", "lca"] },
  { word: "law firm", asked: (q) => q.firms.length > 0, programs: ["perm", "pwd", "lca"] },
  { word: "worker's visa", asked: (q) => q.visas.length > 0, programs: ["perm"] },
  { word: "worker's citizenship", asked: (q) => q.countries.length > 0, programs: ["perm"] },
];

type FilePrograms = Extract<Program, "perm" | "pwd" | "lca">;
/** The record each program's file is dated in (data_freshness), and its cases in a sentence. */
export const FILE_OF: Record<FilePrograms, { dataset: string; cases: string }> = {
  perm: { dataset: "perm-cases", cases: "PERM cases" },
  pwd: { dataset: "pw-disclosure", cases: "wage requests" },
  lca: { dataset: "lca-disclosure", cases: "LCAs" },
};

/** The filters asked that only a file can answer, in words, and the programs they cut short. */
function cutShort(q: SearchQuery): { words: string; programs: FilePrograms[] } | null {
  const asked = FILE_ONLY.filter((f) => f.asked(q));
  // A country is asked of PERM cases alone, so no other program is in the answer.
  const listed = (p: FilePrograms) => (q.programs.length === 0 || q.programs.includes(p)) && (q.countries.length === 0 || p === "perm");
  const programs = (Object.keys(FILE_OF) as FilePrograms[]).filter((p) => listed(p) && asked.some((f) => f.programs.includes(p)));
  if (programs.length === 0) return null;
  return { words: andWords(asked.filter((f) => f.programs.some((p) => programs.includes(p))).map((f) => f.word)), programs };
}

/** Why a search of cases still waiting alone finds none by such a filter, or null when it asks for none. */
export function waitingUnfiled(q: SearchQuery): string | null {
  const cut = cutShort(q);
  return cut && `DOL gives a case's ${cut.words} only once its quarterly file prints the decision, so no case still waiting is found by it`;
}

/** What a search leaves out, or null for nothing. `through` is the newest decision day each program's file holds. */
export function fileOnlyNote(q: SearchQuery, through: Partial<Record<FilePrograms, string | null>>): string | null {
  const short = cutShort(q);
  const cut = (short?.programs ?? []).filter((p) => !!through[p] && !(q.decidedTo !== null && q.decidedTo <= through[p]!));
  if (!short || cut.length === 0) return null;
  const byDay = new Map<string, string[]>();
  for (const p of cut) byDay.set(through[p]!, [...(byDay.get(through[p]!) ?? []), FILE_OF[p].cases]);
  const newer = andWords([...byDay].map(([day, cases]) => `${andWords(cases)} decided after ${longDate(day)}`));
  return `DOL gives a case's ${short.words} only once its quarterly file prints the decision, so this leaves out ${newer}, and those still waiting`;
}
