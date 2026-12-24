import "server-only";

import { cache } from "react";

import type { CourtCase } from "@/lib/supremeCourt";

import { rows } from "./client";
import { beforeFirstLoad } from "./firstLoad";

/**
 * The Supreme Court's immigration cases (scripts/build_supreme_court_cases.py writes `supreme_court_cases`), the ones
 * still open first and then the newest decision. Names were already put as initials by the builder. A failed read
 * throws, so the page keeps its last good render; before the first build there are none.
 */
export const listSupremeCourtCases = cache(async (): Promise<CourtCase[]> => {
  const found = await rows<Record<string, string | number | null>>(
    `SELECT docket, term, name, question, question_url, granted_on, argued_on, decided_on, outcome, summary, opinion_url,
            docket_url, read_on
       FROM supreme_court_cases
      ORDER BY outcome <> 'Not decided yet', COALESCE(decided_on, argued_on, granted_on) DESC, docket`,
  ).catch(beforeFirstLoad([]));
  const text = (v: string | number | null | undefined) => (v == null || v === "" ? null : String(v));
  return found.map((r) => ({
    docket: String(r.docket),
    name: String(r.name),
    question: text(r.question),
    questionUrl: text(r.question_url),
    grantedOn: text(r.granted_on),
    arguedOn: text(r.argued_on),
    decidedOn: text(r.decided_on),
    outcome: String(r.outcome),
    summary: text(r.summary),
    opinionUrl: text(r.opinion_url),
    docketUrl: String(r.docket_url),
    readOn: String(r.read_on),
  }));
});
