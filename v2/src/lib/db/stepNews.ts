import "server-only";

import type { StepNews } from "@/lib/caseInquiry";
import { getTwoWeeks } from "@/lib/db/uscisDecisions";
import { getPostedPair } from "@/lib/db/uscisPosted";
import { getI130OfficeQuarters } from "@/lib/db/uscisQuarterly";
import { getSampleMonths } from "@/lib/db/uscisSample";
import { officePace } from "@/lib/i130Moved";
import { officeFormHere } from "@/lib/officeFormCounts";
import { softFail } from "@/lib/softRead";
import { isCenter, officeByCode } from "@/lib/uscisOffices";
import { weekPair } from "@/lib/uscisWeeks";
import { longWaits } from "@convex/lib/sampleMonths";

/**
 * What changed lately for the posted row a saved case's step reads: figures about everyone's cases, read by the form,
 * category and offices alone. Each part reads on its own; one that fails is null and the rest still answer.
 */
export async function stepNews(q: { form: string; category: string | null; offices: readonly string[]; field: string | null }): Promise<StepNews> {
  const office = q.form === "I-130" && q.field ? officeByCode(q.field) : undefined;
  const [pair, sample, weeks, quarters] = await Promise.all([
    q.offices.length > 0 ? getPostedPair(q.form).catch(softFail("stepNews.pair", null)) : null,
    getSampleMonths().catch(softFail("stepNews.sample", null)),
    getTwoWeeks().catch(softFail("stepNews.weeks", null)),
    office && !isCenter(office) ? getI130OfficeQuarters(office.code).catch(softFail("stepNews.office", null)) : null,
  ]);
  const moved = (pair?.rows ?? [])
    .filter((r) => r.subtype === q.category && q.offices.includes(r.office) && r.now !== r.before)
    .map((r) => ({ office: r.office, label: r.officeLabel ?? null, before: r.before, now: r.now }));
  const week = weekPair(weeks, q.form);
  const here = quarters ? officeFormHere(quarters) : null;
  const pace = here ? officePace(here.now) : null;
  return {
    moved: pair && moved.length > 0 ? { was: pair.was, rows: moved } : null,
    over: sample ? longWaits(sample, q.form) : null,
    week: weeks && week ? { ...week.approved, through: weeks.to } : null,
    office: office && here && pace ? { code: office.code, fy: here.now.fy, quarter: here.now.quarter, ...pace } : null,
  };
}
