import statuses from "../../scripts/data/worker_statuses.json";

const WORDS: Readonly<Record<string, string>> = statuses.words;

/** The visa or status DOL's file gives for a case's worker, as a page reads it: "NOT IN USA" is "Living abroad". */
export const workerStatus = (code: string): string => WORDS[code] ?? code;
