import { NextResponse } from "next/server";
import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import type { FunctionReturnType } from "convex/server";

import { api } from "@convex/_generated/api";
import { caseTypeOf } from "@convex/lib/perm/workVisa";
import { MIN_DECIDED_FOR_SHARE, lookupEmployer } from "@/lib/api/employerLookup";
import { lcaRecord, type CaseEmployerAnswer, type CaseEmployerRecord } from "@/lib/caseEmployerRecord";
import { seasonalLine } from "@/lib/db/employerPrograms";
import { WAGE_FLOOR } from "@/lib/employerPrograms";
import { employerMatch } from "@/lib/db/employerSlugs";
import { jobOrderMatch } from "@/lib/db/seasonalCases";
import { softFail } from "@/lib/softRead";
import { lcaWagePlace } from "@/lib/db/lcaWageSpread";
import { lcaYears } from "@/lib/db/lcaYears";

export const dynamic = "force-dynamic";

/**
 * GET /api/case-employer?case=<id>
 * An H-2A case also gets its job order and application, once DOL's SeasonalJobs feed shows them matched, and an H-1B
 * case its LCA's wage among the certified LCAs for the same job, once DOL's files hold the LCA.
 *
 * The employer's own record for a signed-in person's H-1B or H-2 case (src/lib/caseEmployerRecord.ts): its H-1B LCAs
 * by fiscal year, or its H-2A, H-2B and CW-1 line, read by the same readers as its public employer page. The case
 * comes from Convex with the person's own session (cases.get), never the employer's name from the request, so this
 * answers only for an employer on one of the person's own cases; signed out is a 401.
 *
 * The case's employer name maps to a page as the case page's employer line maps it (the lookup's exact match over
 * entitySlug's keys): a near match can be another company, so it's no match. No match is `employer: null`, and a read
 * that fails is a 503 that says so, never an empty record.
 */

const PRIVATE = { "Cache-Control": "private, max-age=600" };
const NO_STORE = { "Cache-Control": "private, no-store" };
const UNREADABLE = "The employer's records couldn't be read just now.";

const answer = (body: CaseEmployerAnswer, status = 200, headers: Record<string, string> = PRIVATE) =>
  NextResponse.json(body, { status, headers });

export async function GET(request: Request): Promise<NextResponse> {
  const caseId = new URL(request.url).searchParams.get("case");
  if (!caseId) return answer({ ok: false, message: "Name the case as ?case=." }, 400, NO_STORE);
  let token: string | undefined;
  try {
    token = await convexAuthNextjsToken();
  } catch (error) {
    console.warn("[case-employer] couldn't read the session:", String(error));
  }
  if (!token) return answer({ ok: false, message: "Sign in to see the employer's records." }, 401, NO_STORE);

  let c: FunctionReturnType<typeof api.cases.get>;
  try {
    c = await fetchQuery(api.cases.get, { id: caseId }, { token });
  } catch (error) {
    console.warn("[case-employer] couldn't read the case:", String(error));
    return answer({ ok: false, message: UNREADABLE }, 503, NO_STORE);
  }
  if (!c) return answer({ ok: false, message: "That case wasn't found." }, 404, NO_STORE);

  const kind = caseTypeOf(c);
  const name = (c.employerName ?? "").trim();
  if (kind === "green-card") return answer({ ok: true, employer: null });
  // An H-2A case's job order and application, matched by DOL's number, so the employer's name plays no part. The card
  // can live without it: a read that fails is logged and the line is left out.
  const match = kind === "h2a" && c.h2CaseNumber ? await jobOrderMatch(c.h2CaseNumber).catch(softFail("caseEmployer.jobOrderMatch", null)) : null;
  const wages = kind === "h1b" && c.lcaCaseNumber ? await lcaWagePlace(c.lcaCaseNumber).catch(softFail("caseEmployer.lcaWagePlace", null)) : null;
  const matched = { ...(match ? { match } : {}), ...(wages ? { wages } : {}) };
  if (name.length < 2) return answer({ ok: true, employer: null, ...matched });

  try {
    const found = await lookupEmployer(name);
    if (!found.ok) {
      // A name the lookup can't take is no page; anything else is a read that failed.
      if (found.status === 400) return answer({ ok: true, employer: null, ...matched });
      throw new Error(`lookup ${found.status} ${found.code}`);
    }
    if (found.data.match !== "exact") return answer({ ok: true, employer: null, ...matched });
    const { name: pageName, slug } = found.data.employer;
    const record: CaseEmployerRecord = { name: pageName, slug };
    if (kind === "h1b") {
      const lca = lcaRecord(await lcaYears(slug), MIN_DECIDED_FOR_SHARE);
      if (lca) record.lca = lca;
    } else {
      const match = await employerMatch(slug);
      const line = match ? await seasonalLine(match) : null;
      if (line) {
        record.seasonal = {
          applications: line.published,
          pending: line.pending,
          workersCertified: line.workersCertified ?? null,
          // The employer page's rule: no median from fewer than WAGE_FLOOR wages.
          medianHourlyWage: line.wageN >= WAGE_FLOOR ? (line.medianHourlyWage ?? null) : null,
        };
      }
    }
    return answer({ ok: true, employer: record, ...matched });
  } catch (error) {
    console.error("[case-employer] read failed", error);
    return answer({ ok: false, message: UNREADABLE }, 503, NO_STORE);
  }
}
