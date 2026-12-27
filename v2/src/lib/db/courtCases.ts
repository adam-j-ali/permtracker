import "server-only";

import { NAME_DIMS, type CourtAsk } from "@/lib/search/courts";
import { courtCases, type CaseAnswer, type CaseReader } from "@/lib/search/courtCases";

import { courtNames, type CourtNamesHeld } from "./eoirDecisions";
import { localPathFor, localRead, objectsOf } from "./localReads";

/**
 * The immigration court cases one by one (src/lib/search/courtCases.ts), read straight from their own file
 * (DATABASE_COURTS_LOCAL_PATH, written each month by scripts/ingest_eoir_courts.py). No database server holds that file, so
 * there's nothing to fall back to: with no file the cases are "being added", and a read that fails is a failure.
 *
 * The file has one reader of its own (localReads.ts), so the slowest list of cases waits behind other lists of cases and
 * holds up nothing else on the site.
 */

/** A slow list gives its reader back well before the 20 s every other read is held to. */
const CASE_DEADLINE_MS = 12_000;

/** The case file isn't on this machine, or isn't there yet. */
export class CaseFileMissing extends Error {}

const read: CaseReader = async (sql, args) => {
  const path = localPathFor("courts");
  if (!path) throw new CaseFileMissing("no DATABASE_COURTS_LOCAL_PATH");
  try {
    return objectsOf(await localRead(path, sql, args, CASE_DEADLINE_MS));
  } catch (err) {
    if (/ENOENT/.test(String((err as Error)?.message))) throw new CaseFileMissing(`no file at ${path}`);
    throw err;
  }
};

/** One page of a search's court cases, with the names of the values it shows and of each picked filter. */
export async function readCourtCases(ask: CourtAsk, text: string | null, page: number, per: number): Promise<CaseAnswer & Pick<CourtNamesHeld, "names">> {
  const { names } = await courtNames();
  const answer = await courtCases(ask, text, names, page, per, read);
  const shown = new Set<string>();
  for (const dim of NAME_DIMS) {
    for (const r of answer.rows) shown.add(`${dim}\u0000${r[dim]}`);
    for (const v of ask.filters[dim]) if (!v.startsWith("~")) shown.add(`${dim}\u0000${v === "-" ? "" : v}`);
  }
  return { ...answer, names: names.filter((n) => shown.has(`${n.dim}\u0000${n.code}`)) };
}
