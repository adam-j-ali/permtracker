import history from "./asylumOfficeHistory.json";
import { ASYLUM_OFFICES } from "./asylumOffices";

type Quarter = (typeof history)["all"]["quarter"];
interface Counts {
  /** Cases waiting on each day USCIS published, by ISO day. */
  waiting: Readonly<Record<string, number>>;
  /** What was filed and finished from `from` to `end`. */
  quarter: Quarter;
}

/**
 * USCIS's I-589 counts at each asylum office to the last day it published (scripts/read_asylum_office_counts.py writes
 * the file), each office named as this site names it: what the I-589's page, the API and the master search all read.
 */
export const ASYLUM_COUNTS: Omit<typeof history, "all" | "offices"> & { all: Counts; offices: readonly (Counts & { id: string; name: string })[] } = {
  ...history,
  offices: history.offices.map((o) => ({ ...o, name: ASYLUM_OFFICES.find((a) => a.id === o.id)?.name ?? o.id })),
};

/** The set these counts are in the master search, one row an office and day (src/lib/search/recordSets.ts). */
export const ASYLUM_COUNTS_SET = "uscis-asylum-offices";
