/**
 * DOL's own status words as the search's fixed pick list (Dec 9 2026): the site's vocabulary by program
 * (scripts/data/status_groups.json, built from the rule in src/lib/caseIndex/statusGroupsDocument.ts), each word once.
 *
 * A fixed list, never a count: the case index holds no index on the exact word, so counting them over a whole program
 * passed 3 s on the live index. DOL's files spell some words two ways ("CERTIFIED - EXPIRED", "CERTIFIED-EXPIRED"), and
 * the index keeps each as printed, so the list shows a word once and a pick matches both spellings.
 */
import doc from "../../../scripts/data/status_groups.json";
import { USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";

import type { Program } from "./query";

/** The vocabulary each DOL program's words are listed under (lib_status_groups.py WORDS_PROGRAM); USCIS receipts and people's reports have none. */
const VOCABULARY: Partial<Record<Program, keyof typeof doc.dol.words>> = {
  perm: "perm",
  pwd: "pwd",
  lca: "lca",
  h2a: "seasonal",
  h2b: "seasonal",
  cw1: "seasonal",
};

/** One key per word whatever its hyphen spacing. */
const spellingKey = (word: string) => word.replace(/\s*-\s*/g, "-");

/** Every spelling of `word` the files use: the spaced and the closed hyphen. */
export function statusSpellings(word: string): string[] {
  if (!word.includes("-")) return [word];
  const closed = spellingKey(word);
  const spaced = closed.replace(/-/g, " - ");
  return [...new Set([word, closed, spaced])];
}

/** Every spelling of any of the words a search picked, each once. */
export const spellingsOf = (words: readonly string[]): string[] => [...new Set(words.flatMap(statusSpellings))];

/**
 * The status words of `programs` (DOL's programs when none is picked), each once, the spaced spelling kept. USCIS's
 * receipts (Dec 9 2026) list USCIS's own titles (src/lib/uscis/statusGroups.ts), in capitals as a pick is held; the
 * receipts' table compares them without case.
 */
export function statusWordsFor(programs: readonly Program[]): string[] {
  const names = programs.length
    ? [...new Set(programs.flatMap((p) => VOCABULARY[p] ?? []))]
    : (Object.keys(doc.dol.words) as (keyof typeof doc.dol.words)[]);
  const byKey = new Map<string, string>();
  for (const name of names) {
    for (const word of Object.keys(doc.dol.words[name])) {
      const key = spellingKey(word);
      const kept = byKey.get(key);
      // The spaced spelling reads best; keep it when both exist.
      if (!kept || (word.includes(" - ") && !kept.includes(" - "))) byKey.set(key, word);
    }
  }
  if (programs.includes("uscis")) {
    for (const g of USCIS_STATUS_GROUPS) for (const t of g.titles) byKey.set(`uscis:${t.toUpperCase()}`, t.toUpperCase());
  }
  return [...new Set(byKey.values())].sort();
}
