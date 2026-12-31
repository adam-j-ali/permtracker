/**
 * The three kinds of figure behind the green card tab's per-step estimates (src/lib/caseStepEstimates.ts), built from
 * what the public pages read: USCIS's posted times (getUscisPosted), our receipt sample by the month USCIS received
 * each case (getSampleMonths) and the cases people reported (getReportedSummary). /api/step-estimates serves them.
 *
 * Aggregates only: shares and counts by month, posted months, medians. A source that couldn't be read, or holds
 * nothing for a step, is null for that step, never an empty figure.
 */

import type {
  DacaStepFigures,
  EstimateStep,
  I140Lanes,
  OfficialTime,
  ReportedStep,
  StepFigureSet,
  StepFiguresPayload,
  TpsStepFigures,
} from "@/lib/caseStepEstimates";
import { H4_STAY_SUBTYPES } from "@/lib/h4";
import { DESIGNATIONS } from "@convex/lib/tpsDesignations";
import { i485PostedKey, petitionPostedKey } from "@/lib/caseInquiry";
import { PETITION_KINDS } from "@convex/lib/petitionKind";
import { officeByCode } from "@/lib/uscisOffices";
import type { PlaceSummary, ReportedBins, ReportedSummary } from "@/lib/reportedSummary";
import { h4EadTimes, isCurrent, postedByCategory, waitPapers, type PostedRow, type UscisPosted } from "@/lib/uscisPosted";
import { FILED_WITH, sampleOfKind } from "@/lib/i485FiledWith";
import { estimateMonthsAhead } from "@/lib/monthAhead";
import type { OpenOddsDoc } from "@/lib/openOdds";
import { monthProgress, monthRows, type SampleMonthsDoc } from "@/lib/uscisSample";
import { pickFormRow } from "@/lib/uscisQuarterlyShape";
import { O_POSTED } from "@/lib/o1Posted";
import { otherFormAsksOffice, otherPostedSubtypes } from "@convex/lib/otherForm";
import otherForms from "../../scripts/data/other_forms.json";

/**
 * The green card steps, whose figures come from all three sources (a family road's I-130 too, its posted time by the
 * case's category in `petitions`); a TPS, DACA, naturalization, O-1, OPT, H-4, K-1 or I-751 road's are USCIS's posted times alone.
 */
type GreenCardStep = Exclude<EstimateStep, "i821" | "tpsEad" | "i140" | "i821d" | "dacaEad" | "n400" | "o1" | "opt" | "i751" | "h4" | "h4Stay" | "k1" | "other">;

/** The sample's form for each step. The I-765 counts every work permit category: the sample doesn't tell them apart. */
// A case on another form is counted by its own form number (sampleForm below).
const SAMPLE_FORM: Record<Exclude<EstimateStep, "other">, string> = {
  i485: "I-485",
  ead: "I-765",
  ap: "I-131",
  i130: "I-130",
  // The other roads' forms, counted the same way (every kind of each form: the sample doesn't tell an O-1's I-129 or an
  // NIW's I-140 apart from the rest, and the card's words say so).
  i140: "I-140",
  i821: "I-821",
  tpsEad: "I-765",
  i821d: "I-821D",
  dacaEad: "I-765",
  n400: "N-400",
  o1: "I-129",
  opt: "I-765",
  i751: "I-751",
  h4: "I-765",
  h4Stay: "I-539",
  k1: "I-129F",
};

/** The reported step each one reads (scripts/lib_reported_summary.py STEPS); the I-130's is in the family summary only. */
const REPORTED_STEP: Record<GreenCardStep, string> = { i485: "i485-gc", ead: "i485-ead", ap: "i485-ap", i130: "i130" };

/** How many receipt months to send: enough for a case filed two years ago to find its own. */
const MONTHS_SENT = 24;

/**
 * A TPS road's posted times, every country's (TpsStepFigures), from USCIS's newest posting while it's current. Each row
 * is found by what USCIS calls it, the country by its name as the Federal Register prints it (convex/lib/tps.ts): the
 * I-821's "El Salvador Initial" and "El Salvador Re-registration" (a first application's time when both are posted),
 * the work permit's "Based on TPS for El Salvador [(c)(19), (a)(12)]", and "All other applications for employment
 * authorization" at the same office as "other". USCIS's page prints each row's lower figure, the `posted` one.
 */
export function tpsPostedTimes(posted: UscisPosted | null, today: string): TpsStepFigures | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const codeOf = (name: string) => DESIGNATIONS.find((d) => d.name.toLowerCase() === name.trim().toLowerCase())?.country ?? null;
  const time = (months: number, where: string): OfficialTime => ({ min: months, max: months, postedOn: posted.published, where });
  const i821: TpsStepFigures["i821"] = {};
  const firsts = new Set<string>();
  const ead: TpsStepFigures["ead"] = {};
  let tpsOffice: string | null = null;
  for (const r of posted.newest) {
    if (r.posted === null) continue;
    const where = r.officeLabel ?? r.office;
    const label = (r.label ?? "").trim();
    if (r.form === "I-821") {
      const m = /^(.+?)\s+(Initial|Re-registration)$/i.exec(label);
      const code = m ? codeOf(m[1]!) : null;
      if (!code) continue;
      const first = /^initial$/i.test(m![2]!);
      // A first application's time wins: it's the road's I-821 for most people.
      if (first || !firsts.has(code)) i821[code] = time(r.posted, where);
      if (first) firsts.add(code);
    }
    if (r.form === "I-765") {
      const m = /^Based on TPS for (.+?)\s*\[/i.exec(label);
      const code = m ? codeOf(m[1]!) : null;
      if (code) {
        ead[code] = time(r.posted, where);
        tpsOffice = r.office;
      }
    }
  }
  // USCIS's catch-all category, at the office it posts TPS work permits under.
  const other = posted.newest.find(
    (r) => r.form === "I-765" && r.posted !== null && /^all other applications for employment authorization$/i.test((r.label ?? "").trim()) && (tpsOffice === null || r.office === tpsOffice),
  );
  if (other && other.posted !== null) ead.other = time(other.posted, other.officeLabel ?? other.office);
  return Object.keys(i821).length > 0 || Object.keys(ead).length > 0 ? { i821, ead } : null;
}

/**
 * A DACA road's posted times (DacaStepFigures), from USCIS's newest posting while it's current, each row found by what
 * USCIS calls it: the I-821D's "Renewal" and "Request for Deferred Action" (a first request), and the work permit
 * "Based on an approved, concurrently filed, I-821D [(c)(33)]". In its December 9 2026 posting USCIS printed 3.5 months
 * for a renewal at Service Center Operations, and for a first request and the (c)(33) work permit a note and no time:
 * "Consistent with the July 16, 2021, order from the Southern District of Texas that prohibits DHS from granting
 * initial DACA requests, we are not calculating processing times for initial DACA requests." A row with no figure is
 * null, never filled from another.
 */
export function dacaPostedTimes(posted: UscisPosted | null, today: string): DacaStepFigures | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const label = (r: PostedRow) => (r.label ?? "").trim();
  const at = (r: PostedRow | undefined): OfficialTime | null =>
    r && r.posted !== null ? { min: r.posted, max: r.posted, postedOn: posted.published, where: r.officeLabel ?? r.office } : null;
  const i821d = posted.newest.filter((r) => r.form === "I-821D");
  return {
    i821d: {
      initial: at(i821d.find((r) => /^request for deferred action$/i.test(label(r)))),
      renewal: at(i821d.find((r) => /^renewal$/i.test(label(r)))),
    },
    ead: at(posted.newest.find((r) => r.form === "I-765" && /\(c\)\(33\)/.test(label(r)))),
  };
}

/**
 * USCIS's posted N-400 time at one field office, from its newest posting while it's current: the row USCIS calls
 * "Application for Naturalization" (subtype 160A) at that office's code, the same three letters as the office list
 * (src/lib/uscisOffices.json; in the December 9 2026 posting, 90 field offices, Atlanta's 15.5 months). The military
 * N-400 is its own row and never read. Null with no row there, or a row with a note and no time.
 */
export function n400PostedTime(posted: UscisPosted | null, today: string, office: { code: string; name: string } | null): StepFiguresPayload["n400"] {
  if (!posted || !office || !isCurrent(posted, today)) return null;
  const row = posted.newest.find((r) => r.form === "N-400" && r.office === office.code && /^application for naturalization$/i.test((r.label ?? "").trim()));
  if (!row || row.posted === null) return null;
  return { office: office.code, time: { min: row.posted, max: row.posted, postedOn: posted.published, where: `${office.name} field office` } };
}

/**
 * USCIS's posted time for O petitions on Form I-129 (O-1 and O-2 together, the row src/lib/o1Posted.ts O_POSTED names,
 * the one the O-1 processing time page reads), from its newest posting while it's current: in the December 9 2026
 * posting, 16 months at Service Center Operations. Null with no row, or a row with a note and no time.
 */
export function o1PostedTime(posted: UscisPosted | null, today: string): OfficialTime | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const row = posted.newest.find((r) => r.form === O_POSTED.form && r.subtype === O_POSTED.subtype);
  return row && row.posted !== null ? { min: row.posted, max: row.posted, postedOn: posted.published, where: row.officeLabel ?? row.office } : null;
}

/**
 * USCIS's posted times for a work visa's I-129, from its newest posting while it's current, by the row's own label: the
 * H-1B's (abroad, a change of status, an extension) and the H-2A's (named and unnamed workers) as their shortest and
 * longest, the H-2B's one. The CW-1's is on its own form, the I-129CW. A row with a note and no time is left out.
 */
export function visaPetitionTimes(posted: UscisPosted | null, today: string): NonNullable<StepFiguresPayload["petitionVisas"]> {
  if (!posted || !isCurrent(posted, today)) return {};
  const time = (visa: RegExp, form = "I-129"): OfficialTime | null => {
    const rows = posted.newest.filter((r) => r.form === form && r.posted !== null && visa.test(r.label ?? ""));
    const months = rows.map((r) => r.posted!);
    return rows.length > 0 ? { min: Math.min(...months), max: Math.max(...months), postedOn: posted.published, where: rows[0]!.officeLabel ?? rows[0]!.office } : null;
  };
  const all = { h1b: time(/^H-1B - /), h2a: time(/^H-2A - /), h2b: time(/^H-2B - /), cw1: time(/^CW-1 - /, "I-129CW") };
  return Object.fromEntries(Object.entries(all).filter(([, t]) => t !== null)) as NonNullable<StepFiguresPayload["petitionVisas"]>;
}

/**
 * USCIS's posted time for an F-1 student's work permit, from its newest posting while it's current: the I-765 row USCIS
 * calls "Based on a request by a qualified F-1 academic student [(c)(3)]", one row for every (c)(3) category, (B) and
 * (C) included (6 months at Service Center Operations in the December 9 2026 posting). Found by the category in its
 * brackets, never DACA's (c)(33). Null with no row, or a row with a note and no time.
 */
export function optPostedTime(posted: UscisPosted | null, today: string): OfficialTime | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const row = posted.newest.find((r) => r.form === "I-765" && /\[\(c\)\(3\)\]/.test(r.label ?? ""));
  return row && row.posted !== null ? { min: row.posted, max: row.posted, postedOn: posted.published, where: row.officeLabel ?? row.office } : null;
}

/**
 * USCIS's posted times for an H-4 spouse's work permit, from its newest posting while it's current: the shorter and the
 * longer of its two rows, filed with the H-4 extension (I-539) and on its own (src/lib/uscisPosted.ts h4EadTimes).
 */
export function h4PostedTime(posted: UscisPosted | null, today: string): OfficialTime | null {
  const times = h4EadTimes(posted, today);
  if (!times) return null;
  const months = times.rows.map((r) => r.months);
  return { min: Math.min(...months), max: Math.max(...months), postedOn: times.published, where: "filed on its own or with the H-4 extension" };
}

/**
 * USCIS's posted times for an I-539 to H-4 status, from its newest posting while it's current: the shortest and longest
 * figure across its four H-4 rows (extending or changing, filed with a work permit or not) and the offices it posts them
 * under. A case holds neither which of the four it is nor its office, so the span is what can be said of it.
 */
export function h4StayPostedTime(posted: UscisPosted | null, today: string): OfficialTime | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const rows = postedByCategory(posted, "I-539").filter((r) => H4_STAY_SUBTYPES.has(r.subtype));
  const min = rows.flatMap((r) => (r.min === null ? [] : [r.min]));
  const max = rows.flatMap((r) => (r.max === null ? [] : [r.max]));
  if (min.length === 0 || max.length === 0) return null;
  return { min: Math.min(...min), max: Math.max(...max), postedOn: posted.published, where: "extending or changing to H-4, at every office" };
}

/**
 * USCIS's posted time for a K-1's petition, from its newest posting while it's current: the I-129F has one category
 * (src/lib/uscisPosted.ts postedByCategory), its shortest and longest figure across the offices USCIS posts it under.
 * Null with no figure, or if USCIS ever posts more than one category, which a case can't tell apart.
 */
export function k1PostedTime(posted: UscisPosted | null, today: string): OfficialTime | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const categories = postedByCategory(posted, "I-129F");
  const only = categories.length === 1 ? categories[0]! : null;
  if (!only || only.min === null || only.max === null) return null;
  const rows = posted.newest.filter((r) => r.form === "I-129F" && r.posted !== null);
  const places = [...new Set(rows.map((r) => (/^all field offices$/i.test(r.officeLabel ?? "") ? "field offices" : r.officeLabel ?? r.office)))];
  return { min: only.min, max: only.max, postedOn: posted.published, where: places.join(" and the ") };
}

/**
 * USCIS's posted time for another form, from its newest posting while it's current: the rows of the case's own kind
 * (otherPostedSubtypes). The case's own field office where its form is posted by office (otherFormAsksOffice) and USCIS
 * posts one there; else shortest to longest across the offices. Null where no row is its.
 */
export function otherPostedTime(
  posted: UscisPosted | null,
  today: string,
  other: { id: string; form: string; visa: string | null },
  office: { code: string; name: string } | null = null,
  officeOpen?: boolean,
): OfficialTime | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const subtypes = otherPostedSubtypes(other.id, other.visa);
  const rows = posted.newest.flatMap((r) => (r.form === other.form && subtypes.includes(r.subtype) && r.posted !== null ? [{ ...r, posted: r.posted }] : []));
  if (rows.length === 0) return null;
  const own = office && otherFormAsksOffice(other.id, officeOpen) ? rows.find((r) => r.office === office.code) : undefined;
  if (own) return { min: own.posted, max: own.posted, postedOn: posted.published, where: `${office!.name} field office` };
  const months = rows.map((r) => r.posted);
  const places = [...new Set(rows.map((r) => (/^all field offices$/i.test(r.officeLabel ?? "") ? "field offices" : (r.officeLabel ?? r.office))))];
  return { min: Math.min(...months), max: Math.max(...months), postedOn: posted.published, where: places.length > 2 ? "offices that decide it" : places.join(" and the ") };
}

/** The reported step for another form's approval: its class's own, or the figure the form already had. */
function otherReportedStep(id: string, visa: string | null): string {
  const form = otherForms.forms.find((f) => f.id === id);
  if (form && "approvedStep" in form) return form.approvedStep as string;
  return form && "classes" in form && visa ? `own-${id}-${visa}` : `own-${id}`;
}

/** The I-751's row in USCIS's posted times: one subtype, posted for every field office together. */
export const I751_POSTED = { form: "I-751", subtype: "148A" } as const;

/**
 * USCIS's posted time for the I-751, from its newest posting while it's current: the row USCIS calls "Removal of lawful
 * permanent resident conditions (spouses of U.S. citizens and lawful permanent residents)", subtype 148A, posted under
 * All Field Offices (35 months in the December 9 2026 posting). Null with no row, or a row with a note and no time.
 */
export function i751PostedTime(posted: UscisPosted | null, today: string): OfficialTime | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const row = posted.newest.find((r) => r.form === I751_POSTED.form && r.subtype === I751_POSTED.subtype);
  if (!row || row.posted === null) return null;
  // "All Field Offices" reads "its field offices" in a sentence, as the petitions' rows do.
  const where = /^all field offices$/i.test(row.officeLabel ?? "") ? "field offices" : row.officeLabel ?? row.office;
  return { min: row.posted, max: row.posted, postedOn: posted.published, where };
}

/** The petition forms whose posted times `petitions` carries, every category of each. */
const PETITION_FORMS = ["I-130", "I-140", "I-526", "I-526E", "I-360"] as const;
/** The kinds of H-1B petition it carries beside them: the I-129's only rows a case can name (convex/lib/petitionKind.ts). */
const H1B_ROWS: ReadonlySet<string> = new Set(PETITION_KINDS.flatMap((k) => (k.form === "I-129" ? [k.subtype] : [])));

/**
 * USCIS's posted times for the petitions (StepFiguresPayload `petitions`), from its newest posting while it's current:
 * each form and category's shortest and longest figure across the offices USCIS posts it under, the way its form page
 * prints the category (postedByCategory). In the December 9 2026 posting the I-130 was posted at two offices for each
 * category (an immediate relative: 29.5 months at field offices, 51.5 at the National Benefits Center), and each I-140
 * kind and the investor petitions at one (an EB-1A: 36 months at Service Center Operations). A row with a note and no
 * figure is left out.
 */
export function petitionPostedTimes(posted: UscisPosted | null, today: string): Record<string, OfficialTime> | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const out: Record<string, OfficialTime> = {};
  for (const form of [...PETITION_FORMS, "I-129"]) {
    for (const cat of postedByCategory(posted, form)) {
      if (form === "I-129" && !H1B_ROWS.has(cat.subtype)) continue;
      if (cat.min === null || cat.max === null) continue;
      const offices = posted.newest.filter((r) => r.form === form && r.subtype === cat.subtype && r.posted !== null);
      // "field offices" alone reads "its field offices"; any other set of offices reads after "the".
      const places = [...new Set(offices.map((r) => (/^all field offices$/i.test(r.officeLabel ?? "") ? "field offices" : r.officeLabel ?? r.office)))];
      out[petitionPostedKey({ form, category: cat.subtype })] = { min: cat.min, max: cat.max, postedOn: posted.published, where: places.join(" and the ") };
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Where USCIS posts a row: "field offices" for all of them together or any one of them, else the office's own name. */
const postedPlace = (r: PostedRow): string =>
  /^all field offices$/i.test(r.officeLabel ?? "") || officeByCode(r.office)?.state ? "field offices" : r.officeLabel ?? r.office;

/**
 * USCIS's posted times for the I-485 (StepFiguresPayload `i485Posted`), from its newest posting while it's current:
 * each category across every office it's posted under, and at each office apart where a case can name one (all field
 * offices together, the service centers, and the field office asked for). In the December 15 2026 posting an
 * employment-based I-485 read 11 months at field offices and 47.5 at the service centers, one based on asylum 36.5,
 * and a family-based one 10 to 35.5 by field office. A row with a note and no figure is left out.
 */
export function i485PostedTimes(posted: UscisPosted | null, today: string, office: string | null): Record<string, OfficialTime> | null {
  if (!posted || !isCurrent(posted, today)) return null;
  const rows = posted.newest.filter((r) => r.form === "I-485" && r.posted !== null);
  const out: Record<string, OfficialTime> = {};
  for (const cat of postedByCategory(posted, "I-485")) {
    if (cat.min === null || cat.max === null) continue;
    const here = rows.filter((r) => r.subtype === cat.subtype);
    out[cat.subtype] = { min: cat.min, max: cat.max, postedOn: posted.published, where: [...new Set(here.map(postedPlace))].join(" and ") };
    for (const r of here) {
      const field = officeByCode(r.office);
      if (field?.state && r.office !== office) continue;
      const where = field?.state ? `${field.name} field office` : postedPlace(r);
      out[i485PostedKey({ category: cat.subtype, office: r.office })] = { min: r.posted!, max: r.posted!, postedOn: posted.published, where };
    }
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** USCIS's newest quarter of form figures, the parts read here (src/lib/db/uscisQuarterly.ts UscisFormQuarter). */
export interface FormQuarterRows {
  fy: number;
  quarter: number;
  forms: readonly { form: string; title: string; medianMonths: number | null }[];
}

/**
 * The I-821D's median months in USCIS's newest quarter (one row, "Consideration of Deferred Action for Childhood
 * Arrivals": first requests and renewals together; 4.1 months in FY2026 Q3, April to June 2026). Null with no row or
 * no median printed.
 */
export function dacaQuarterOf(q: FormQuarterRows | null): StepFiguresPayload["dacaQuarter"] {
  const row = q ? pickFormRow(q.forms, { form: "I-821D" }) : null;
  return q && row && row.medianMonths !== null ? { fy: q.fy, quarter: q.quarter, medianMonths: row.medianMonths } : null;
}

/** The same for DACA's own work permit, which USCIS counts on a line of its own among the I-765s. */
export function dacaEadQuarterOf(q: FormQuarterRows | null): StepFiguresPayload["dacaEadQuarter"] {
  const row = q ? pickFormRow(q.forms, { form: "I-765", equals: "Application for Employment Authorization (DACA)" }) : null;
  return q && row && row.medianMonths !== null ? { fy: q.fy, quarter: q.quarter, medianMonths: row.medianMonths } : null;
}

/** The I-130's two medians, for a citizen's immediate relatives and for every other relative. */
export function i130QuarterOf(q: FormQuarterRows | null): StepFiguresPayload["i130Quarter"] {
  if (!q) return null;
  const printed = (title: string) => pickFormRow(q.forms, { form: "I-130", equals: `Petition for Alien Relative (${title})` })?.medianMonths ?? null;
  const [immediate, other] = [printed("Immediate Relative"), printed("All Other Relative")];
  return immediate === null && other === null ? null : { fy: q.fy, quarter: q.quarter, immediate, other };
}

function official(step: GreenCardStep, posted: UscisPosted | null, today: string, basis: "family" | "employment" | null): StepFigureSet["official"] {
  // The I-130's time differs by category, so it comes by the case's own one (`petitions`), never one for all.
  if (step === "i130" || !posted || !isCurrent(posted, today)) return null;
  if (step === "ead") {
    const ead = waitPapers(posted)?.ead;
    return ead ? { min: ead.months, max: ead.months, postedOn: posted.published, where: ead.office } : null;
  }
  if (step === "ap") {
    const ap = waitPapers(posted)?.ap;
    return ap ? { min: ap.months, max: ap.months, postedOn: posted.published, where: ap.office } : null;
  }
  // The group's one, for a page opened before the times came by category; a case reads its own from `i485Posted`.
  return basis ? i485PostedTimes(posted, today, null)?.[basis === "family" ? "131A-FAM" : "131A"] ?? null : null;
}

function measured(form: string | undefined, sample: SampleMonthsDoc | null): StepFigureSet["measured"] {
  if (!sample || !form) return null;
  // The month the sample is dated in is still filling: its share reads low, so it's left out, as on the form pages.
  const filling = sample.as_of.slice(0, 7);
  const open = new Map(monthProgress(sample, form, MONTHS_SENT).map((m) => [m.month, m.open]));
  const months = monthRows(sample, form)
    .filter((r) => r.month < filling && r.counted > 0)
    .slice(0, MONTHS_SENT)
    .map((r) => ({ month: r.month, counted: r.counted, share: r.approved.share, low: r.approved.low, high: r.approved.high, open: open.get(r.month) }));
  return months.length ? { asOf: sample.as_of, months } : null;
}

/** The I-485's sample months and months ahead for each kind, from that kind's cases alone. */
function i485ByKind(odds: OpenOddsDoc, sample: SampleMonthsDoc): NonNullable<StepFiguresPayload["i485ByKind"]> {
  return Object.fromEntries(FILED_WITH.map((kind) => [kind, { measured: measured(SAMPLE_FORM.i485, sampleOfKind(sample, kind)), ahead: estimateMonthsAhead(odds, sample, SAMPLE_FORM.i485, kind) }]));
}

/** A stored step's figures in the figures' shape, its buckets with them. */
function reportedStep(s: { median: number | null; p25: number | null; p75: number | null; n: number; windowDays: number | null; mean?: number | null; p90?: number | null; bins?: ReportedBins | null; within?: ReportedStep["within"]; open?: number | null; openLonger?: number | null }): ReportedStep {
  return { median: s.median, p25: s.p25, p75: s.p75, n: s.n, windowDays: s.windowDays, ...(typeof s.mean === "number" ? { mean: s.mean, p90: s.p90 ?? null } : {}), ...(s.bins ? { bins: s.bins } : {}), ...(s.within ? { within: s.within } : {}), ...(s.open ? { open: s.open, openLonger: s.openLonger ?? null } : {}) };
}

function community(step: GreenCardStep, summary: ReportedSummary | null): StepFigureSet["community"] {
  const s = summary?.steps.find((x) => x.id === REPORTED_STEP[step]);
  return s ? reportedStep(s) : null;
}

/** One of people's reported side figures (an RFE's answer to approval), in the figures' shape; null when absent. */
/** One of the main reported steps, null without a median (too few people). */
function mainStep(summary: ReportedSummary | null, id: string): ReportedStep | null {
  const s = summary?.steps.find((x) => x.id === id);
  return s && s.median !== null ? reportedStep(s) : null;
}

/** The I-485's biometrics step with the day the reports were counted, null with too few people. */
function biometricsStep(summary: ReportedSummary | null): StepFiguresPayload["biometrics"] {
  const s = mainStep(summary, "i485-bio");
  return s && summary ? { ...s, asOf: summary.today } : null;
}

function sideStep(summary: ReportedSummary | null, id: string): ReportedStep | null {
  const s = summary?.side?.find((x) => x.id === id);
  return s ? reportedStep(s) : null;
}

/** People's reported I-140s, lane by lane (scripts/lib_reported_summary.py STEPS); null when nothing could be read. */
function i140Lanes(summary: ReportedSummary | null): I140Lanes | null {
  if (!summary) return null;
  const lane = (id: string) => {
    const s = summary.steps.find((x) => x.id === id);
    return s ? reportedStep(s) : null;
  };
  return { premium: lane("i140-premium"), regular: lane("i140-regular"), premiumNiw: lane("i140-premium-niw"), regularNiw: lane("i140-regular-niw") };
}

/** A field office's reported step (its PlaceSummary from getOfficeSummary) in the figures' shape. */
function officeStep(summary: PlaceSummary | null, id: string): ReportedStep | null {
  const s = summary?.steps.find((x) => x.id === id);
  return s ? reportedStep(s) : null;
}

const OWN_REPORTED: Partial<Record<EstimateStep, string>> = { n400: "n400-approved", i751: "i751", k1: "i129f" };

export function buildStepFigures(input: {
  posted: UscisPosted | null;
  sample: SampleMonthsDoc | null;
  summary: ReportedSummary | null;
  today: string;
  /** The group whose reports the figures came from; null for a basis with none (asylum). Employment when left out. */
  basis?: "family" | "employment" | null;
  unreadable?: StepFiguresPayload["unreadable"];
  /** The case's field office and its own reported figures, when the page asked for one. */
  office?: { code: string; name: string; summary: PlaceSummary | null } | null;
  /** A naturalization road's field office in USCIS's quarterly N-400 file (the route reads it; the email doesn't). */
  n400Quarter?: StepFiguresPayload["n400Quarter"];
  /** A naturalization road's field office's counts for the line. */
  n400Line?: StepFiguresPayload["n400Line"];
  /** The nightly counts of who was approved out of those waiting (getOpenOdds), for the outlook; the route reads them. */
  openOdds?: OpenOddsDoc | null;
  /** USCIS's newest quarter of form figures (getUscisFormQuarter), read for a DACA road. */
  formQuarter?: FormQuarterRows | null;
  /** What people reported, for a road whose basis has no group of its own (OWN_REPORTED). */
  ownReports?: ReportedSummary | null;
  /** A case on another form: the form, its visa class and what people reported of it. */
  other?: { id: string; form: string; visa: string | null; reports: ReportedSummary | null } | null;
}): StepFiguresPayload {
  const set = (step: GreenCardStep): StepFigureSet => ({
    official: official(step, input.posted, input.today, input.basis === undefined ? "employment" : input.basis),
    measured: measured(SAMPLE_FORM[step], input.sample),
    community: community(step, input.summary),
  });
  // A TPS road's steps carry their posted times by country, in `tps`, a DACA road's in `daca`, a naturalization road's
  // N-400 its field office's in `n400`, an O-1 road's I-129 USCIS's O row in `o1`, an OPT road's I-765 the (c)(3) row
  // in `opt`, and an I-751 road's petition its row in `i751`; nobody's reports date them, and our sample gives each form
  // its share by receipt month.
  // Their figure sets hold only our sample's share by receipt month, read like the green card steps'.
  const sampled = (step: Exclude<EstimateStep, "other">): StepFigureSet => {
    const id = OWN_REPORTED[step];
    return { official: null, measured: measured(SAMPLE_FORM[step], input.sample), community: null, ...(id ? { reports: sideStep(input.ownReports ?? null, id) } : {}) };
  };
  const office = input.office?.summary
    ? { code: input.office.code, name: input.office.name, i485: officeStep(input.office.summary, "i485-gc"), interview: officeStep(input.office.summary, "interview-gc"), transfer: officeStep(input.office.summary, "office-gc") }
    : null;
  return {
    // The I-140's figures are its reported lanes (I140Lanes); its posted time, and the I-130's, by category in `petitions`.
    steps: {
      i485: set("i485"),
      ead: set("ead"),
      ap: set("ap"),
      i130: set("i130"),
      i821: sampled("i821"),
      tpsEad: sampled("tpsEad"),
      i140: sampled("i140"),
      i821d: sampled("i821d"),
      dacaEad: sampled("dacaEad"),
      n400: sampled("n400"),
      o1: sampled("o1"),
      opt: sampled("opt"),
      i751: sampled("i751"),
      h4: sampled("h4"),
      h4Stay: sampled("h4Stay"),
      k1: sampled("k1"),
      other: { official: null, measured: measured(input.other?.form, input.sample), community: input.other ? sideStep(input.other.reports, otherReportedStep(input.other.id, input.other.visa)) : null },
    },
    ...(input.other ? { other: otherPostedTime(input.posted, input.today, input.other, input.office ?? null) } : {}),
    i140: i140Lanes(input.summary),
    rfeDecision: sideStep(input.summary, "rfe-decision"),
    i485RfeDecision: sideStep(input.summary, "i485-rfe-decision"),
    cardMail: mainStep(input.summary, "gc-card"),
    biometrics: biometricsStep(input.summary),
    h1b: input.summary ? { premium: mainStep(input.summary, "h1b-premium"), regular: mainStep(input.summary, "h1b-regular") } : null,
    tps: tpsPostedTimes(input.posted, input.today),
    daca: dacaPostedTimes(input.posted, input.today),
    n400: n400PostedTime(input.posted, input.today, input.office ?? null),
    o1: o1PostedTime(input.posted, input.today),
    opt: optPostedTime(input.posted, input.today),
    petitionVisas: visaPetitionTimes(input.posted, input.today),
    i751: i751PostedTime(input.posted, input.today),
    h4: h4PostedTime(input.posted, input.today),
    h4Stay: h4StayPostedTime(input.posted, input.today),
    k1: k1PostedTime(input.posted, input.today),
    petitions: petitionPostedTimes(input.posted, input.today),
    i485Posted: i485PostedTimes(input.posted, input.today, input.office?.code ?? null),
    ...(input.n400Quarter ? { n400Quarter: input.n400Quarter } : {}),
    ...(input.n400Line ? { n400Line: input.n400Line } : {}),
    ...(input.sample?.kinds && input.openOdds?.kinds ? { i485ByKind: i485ByKind(input.openOdds, input.sample) } : {}),
    ...(input.openOdds
      ? { ahead: { i485: estimateMonthsAhead(input.openOdds, input.sample, SAMPLE_FORM.i485), ead: estimateMonthsAhead(input.openOdds, input.sample, SAMPLE_FORM.ead) } }
      : {}),
    ...(input.formQuarter
      ? input.basis === "family"
        ? { i130Quarter: i130QuarterOf(input.formQuarter) }
        : { dacaQuarter: dacaQuarterOf(input.formQuarter), dacaEadQuarter: dacaEadQuarterOf(input.formQuarter) }
      : {}),
    unreadable: input.unreadable ?? [],
    ...(office ? { office } : {}),
  };
}
