import "server-only";

import type { FinderProgram } from "@/lib/caseFinder";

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
