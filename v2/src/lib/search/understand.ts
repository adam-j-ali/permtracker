/**
 * What a line typed into the homepage's one box asks for (U1, Dec 2026).
 *
 * A DOL case number or a USCIS receipt opens its record at once. Anything else is a search: the words that name a
 * state, a filing year or month, a fiscal year, a program or an outcome are read as those filters, and the rest stay
 * words ("software engineer texas 2025" is the words "software engineer", Texas, filed in 2025). Which employer or law
 * firm a name means is the server's question, asked first, since it needs the names (a typed "Texas Instruments" is
 * an employer, never Texas). Pure: no reads.
 */
import { idOf } from "./target";
import { readLineWords } from "./lineWords";
import { EMPTY_QUERY, sortFor, TEXT_MAX, type SearchQuery } from "./query";

export type Understood =
  | { kind: "record"; direct: { caseNumber: string; kind: "dol" | "receipt" } }
  /** `taken`: the words read as filters, as typed, so the page can say how it read the line. */
  | { kind: "search"; query: SearchQuery; taken: string[] };

/** `states: false` leaves state names and codes as words: the one box reads a name in the words before any state. */
export function understand(line: string, options: { states?: boolean } = {}): Understood {
  const direct = idOf(line);
  if (direct) return { kind: "record", direct };

  const { states, programs, groups, filed, decided, rest, taken } = readLineWords(line, options);
  const query: SearchQuery = {
    ...EMPTY_QUERY,
    text: rest ? rest.slice(0, TEXT_MAX) : null,
    programs,
    groups,
    states,
    filedFrom: filed ? filed[0] : null,
    filedTo: filed ? filed[1] : null,
    decidedFrom: decided ? decided[0] : null,
    decidedTo: decided ? decided[1] : null,
  };
  query.sort = sortFor(query);
  return { kind: "search", query, taken };
}
