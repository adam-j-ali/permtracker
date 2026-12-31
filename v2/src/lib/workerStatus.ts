import statuses from "../../scripts/data/worker_statuses.json";

const WORDS: Readonly<Record<string, string>> = statuses.words;
const SAME: Readonly<Record<string, string>> = statuses.same;

/** The one spelling the case search holds for a visa DOL's forms name two ways. */
export const oneVisa = (visa: string): string => SAME[visa] ?? visa;

/** The visa or status DOL's file gives for a case's worker, as a page reads it: "NOT IN USA" is "Living abroad". */
export const workerStatus = (code: string): string => WORDS[code] ?? code;
