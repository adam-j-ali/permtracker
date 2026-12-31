import "server-only";

import type { FinderProgram } from "@/lib/caseFinder";
import { cutShort, fileOnlyNote, type Asked } from "@/lib/search/fileOnly";
import { onlyWaiting } from "@/lib/search/plan";

import { softFail } from "../softRead";
import { getLcaDisclosureSummary } from "./lcaCases";
import { getDenialYears } from "./publicData";
import { getPwdDisclosureSummary } from "./pwdCases";

/** The newest decision each program's files hold. The seasonal programs' files each end on a day of their own. */
const READS: Partial<Record<FinderProgram, () => Promise<string | null | undefined>>> = {
  perm: async () => Object.values((await getDenialYears())?.years ?? {}).map((y) => y.through).sort().at(-1),
  pwd: async () => (await getPwdDisclosureSummary())?.latestDecision,
  lca: async () => (await getLcaDisclosureSummary())?.latestDecision,
};

/**
 * The newest decision in DOL's published files for a program, which are where a law firm is named: a case decided after
 * it has no firm yet. Null where it isn't kept or can't be read.
 */
export async function filesThrough(program: FinderProgram): Promise<string | null> {
  return (await READS[program]?.().catch(softFail("filesThrough", null))) ?? null;
}

/**
 * What a search's filters leave out because only DOL's files hold them, in a sentence, or null. A search of waiting
 * cases alone gets its own from the plan (waitingUnfiled); a file whose day can't be read isn't spoken of.
 */
export async function leftOutByFiles(q: Asked): Promise<string | null> {
  if (onlyWaiting(q)) return null;
  const days = await Promise.all((cutShort(q)?.programs ?? []).map(async (p) => [p, await filesThrough(p)] as const));
  return days.length ? fileOnlyNote(q, Object.fromEntries(days)) : null;
}
