/**
 * What a search leaves out because DOL's live record doesn't hold it. The live record gives a case's number, employer,
 * job title, status and dates; the rest arrives once DOL prints the decided case in a quarterly file. A filter on one
 * of those finds no newer case and none still waiting, so the answer says so, with the day the files run through.
 */
import { andWords } from "@convex/lib/format";
import { longDate } from "@convex/lib/months";

import type { Program, SearchQuery } from "./query";

export type FilePrograms = Extract<Program, "perm" | "pwd" | "lca">;
/** The days each program's file runs through; null when unread. */
export type Through = Partial<Record<FilePrograms, string | null>>;
/** What is asked: the search's own filters, and a city, which only the case finder takes (lib/findCase.ts). */
export type Asked = SearchQuery & { city?: string };

/** Each filter's word, for the programs whose live record lacks it. A wage request and an LCA name their visa live. */
const FILE_ONLY: readonly { word: string; asked: (q: Asked) => boolean; programs: readonly FilePrograms[] }[] = [
  { word: "city", asked: (q) => !!q.city, programs: ["perm", "pwd", "lca"] },
  { word: "state", asked: (q) => q.states.length > 0, programs: ["perm", "pwd", "lca"] },
  { word: "occupation", asked: (q) => q.socs.length > 0, programs: ["perm", "pwd", "lca"] },
  { word: "wage", asked: (q) => q.wageMin !== null || q.wageMax !== null, programs: ["perm", "pwd", "lca"] },
  { word: "law firm", asked: (q) => q.firms.length > 0, programs: ["perm", "pwd", "lca"] },
  { word: "worker's visa", asked: (q) => q.visas.length > 0, programs: ["perm"] },
  { word: "worker's citizenship", asked: (q) => q.countries.length > 0, programs: ["perm"] },
];

/** Each program's cases in a sentence. */
const CASES: Record<FilePrograms, string> = { perm: "PERM cases", pwd: "wage requests", lca: "LCAs" };

/** The filters asked that only a file can answer, in words, and the programs they cut short. */
export function cutShort(q: Asked): { words: string; programs: FilePrograms[] } | null {
  const asked = FILE_ONLY.filter((f) => f.asked(q));
  // A country is asked of PERM cases alone, so no other program is in the answer.
  const listed = (p: FilePrograms) => (q.programs.length === 0 || q.programs.includes(p)) && (q.countries.length === 0 || p === "perm");
  const programs = (Object.keys(CASES) as FilePrograms[]).filter((p) => listed(p) && asked.some((f) => f.programs.includes(p)));
  if (programs.length === 0) return null;
  return { words: andWords(asked.filter((f) => f.programs.some((p) => programs.includes(p))).map((f) => f.word)), programs };
}

/** Why a search of cases still waiting alone finds none by such a filter, or null when it asks for none. */
export function waitingUnfiled(q: Asked): string | null {
  const cut = cutShort(q);
  return cut && `DOL gives a case's ${cut.words} only once its quarterly file prints the decision, so no case still waiting is found by it`;
}

/** What a search leaves out, or null for nothing. `through` is the newest decision day each program's file holds. */
export function fileOnlyNote(q: Asked, through: Through): string | null {
  const short = cutShort(q);
  const cut = (short?.programs ?? []).filter((p) => !!through[p] && !(q.decidedTo !== null && q.decidedTo <= through[p]!));
  if (!short || cut.length === 0) return null;
  const byDay = new Map<string, string[]>();
  for (const p of cut) byDay.set(through[p]!, [...(byDay.get(through[p]!) ?? []), CASES[p]]);
  const newer = andWords([...byDay].map(([day, cases]) => `${andWords(cases)} decided after ${longDate(day)}`));
  return `DOL gives a case's ${short.words} only once its quarterly file prints the decision, so this leaves out ${newer}, and those still waiting`;
}
