/**
 * Each lookup's answer as the popup shows it, as plain data, so the wording is tested without a page.
 *
 * Every answer says what it is, when it's from, and links to its page on permtracker.app. Words and colours come from
 * the site's own parts: DOL statuses by `prettyStatus` and `caseStatusTint` (the one status code: certified green,
 * denied red, waiting yellow, withdrawn purple), the step after a decision by `nextStepsFor` (what the alert emails
 * say), bulletin cells by `parseCutoff` and `cutoffLabel`, shares by `formatShare`.
 */
import { nextStepsFor, type NextStep } from "../../convex/lib/alertNextSteps";
import { LINE_CATEGORY_SHORT, LINE_COUNTRY_SHORT } from "../../convex/lib/bulletinLineNames";
import { formatInt, formatShare } from "../../convex/lib/format";
import { MONTH_NAMES, shortDate } from "../../convex/lib/months";
import { parseCutoff, type Cutoff } from "../../convex/lib/perm/calculators/priorityDate";
import { daysBetween } from "../../convex/lib/time";
import { canonicalStatus } from "../../src/lib/caseStatusVocabulary";
import { isProgramApproval, type FlagProgram } from "../../src/lib/flagCaseNumber";
import { caseStatusTint, prettyStatus, type CaseStatusTint } from "../../src/lib/statusTone";
import type { DecodedReceipt } from "../../src/lib/uscis/receipt";
import { isNum, isObj, isStr, ours, strOrNull, type Meta } from "./client";
import { API_ORIGIN } from "./api";

export type Tint = CaseStatusTint;

export interface Link {
  href: string;
  text: string;
}

export interface View {
  /** What kind of thing this is: "PERM case", "USCIS receipt". */
  kicker: string;
  title: string;
  status?: { text: string; tint: Tint };
  notice?: { text: string; tone: "plain" | "caution" };
  rows: { label: string; value: string; note?: string }[];
  next?: { title: string; body: string; link?: Link };
  links: Link[];
  /** When the answer is from, in words. */
  asOf?: string;
  /** What "Watch it" would watch, for a signed-in browser. */
  watch?: { kind: "case" | "receipt"; number: string };
}

/* ------------------------------------------------------------------ */
/* A DOL case                                                          */
/* ------------------------------------------------------------------ */

export interface CaseData {
  caseNumber: string;
  program: FlagProgram;
  programName: string;
  status: string | null;
  isFinal: boolean;
  filingDate: string | null;
  employer: string | null;
  jobTitle: string | null;
  statusCheckedOn: string | null;
  decisionDate: string | null;
}

const PROGRAMS: readonly FlagProgram[] = ["perm", "pwd", "lca", "seasonal"];

export function parseCase(d: unknown): CaseData | null {
  if (!isObj(d) || !isStr(d.caseNumber) || !isStr(d.programName) || typeof d.isFinal !== "boolean") return null;
  if (!PROGRAMS.includes(d.program as FlagProgram)) return null;
  const decision = isObj(d.decision) ? d.decision : null;
  return {
    caseNumber: d.caseNumber,
    program: d.program as FlagProgram,
    programName: d.programName,
    status: strOrNull(d.status),
    isFinal: d.isFinal,
    filingDate: strOrNull(d.filingDate),
    employer: strOrNull(d.employer),
    jobTitle: strOrNull(d.jobTitle),
    statusCheckedOn: strOrNull(d.statusCheckedOn),
    decisionDate: decision ? strOrNull(decision.decisionDate) : null,
  };
}

/** A step's link, kept only when it points at permtracker.app. */
function stepOf(step: NextStep | undefined): View["next"] {
  if (!step) return undefined;
  return { title: step.title, body: step.body, ...(step.link && ours(step.link.href) ? { link: step.link } : {}) };
}

export function caseView(c: CaseData, meta: Meta): View {
  const rows: View["rows"] = [{ label: "Case number", value: c.caseNumber }];
  if (c.employer) rows.push({ label: "Employer", value: c.employer });
  if (c.jobTitle) rows.push({ label: "Job", value: c.jobTitle });
  const filed = shortDate(c.filingDate);
  if (filed) rows.push({ label: "Filed", value: filed });
  const decided = shortDate(c.decisionDate);
  if (decided) rows.push({ label: "Decided", value: decided });

  let next: View["next"];
  if (c.status) {
    const status = canonicalStatus(c.status);
    const approved = isProgramApproval(c.program, status);
    const steps = nextStepsFor({
      program: c.program,
      caseNumber: c.caseNumber,
      status,
      isFinal: c.isFinal,
      approved,
      priorityDate: c.program === "perm" ? c.filingDate : null,
      certifiedOn: c.program === "perm" && approved ? c.decisionDate : null,
      deniedOn: c.program === "perm" && /^DENIED/.test(status) ? c.decisionDate : null,
      employerName: c.employer,
      jobTitle: c.jobTitle,
    });
    next = stepOf(steps?.steps[0]);
  }
  const checked = shortDate(c.statusCheckedOn);
  return {
    kicker: c.programName,
    title: c.employer ?? c.caseNumber,
    ...(c.status ? { status: { text: prettyStatus(c.status), tint: caseStatusTint(c.status) } } : {}),
    rows,
    ...(next ? { next } : {}),
    links: [{ href: meta.url, text: "See the case page" }],
    asOf: checked ? `DOL's status as of ${checked}` : asOfWords(meta.asOf, "From DOL's published files"),
    // An alert is for a case that can still change.
    ...(c.isFinal ? {} : { watch: { kind: "case" as const, number: c.caseNumber } }),
  };
}

function asOfWords(iso: string | null, lead: string): string {
  const d = shortDate(iso);
  return d ? `${lead}, as of ${d}` : lead;
}

/* ------------------------------------------------------------------ */
/* A receipt block                                                     */
/* ------------------------------------------------------------------ */

export interface BlockForm {
  form: string;
  counted: number;
  approved: number;
  waiting: number;
}

export interface BlockData {
  block: string;
  forms: BlockForm[];
}

export function parseBlock(d: unknown): BlockData | null {
  if (!isObj(d) || !isStr(d.block) || !Array.isArray(d.forms)) return null;
  const forms: BlockForm[] = [];
  for (const f of d.forms) {
    if (!isObj(f) || !isStr(f.form) || !isNum(f.counted) || !isObj(f.groups)) return null;
    const share = (g: unknown) => (isObj(g) && isNum(g.share) ? g.share : null);
    const approved = share(f.groups.approved);
    const waiting = share(f.groups.waiting);
    if (approved === null || waiting === null) return null;
    forms.push({ form: f.form, counted: f.counted, approved, waiting });
  }
  return { block: d.block, forms };
}

/** The forms a block's answer shows: the most counted first, three at most. */
export const BLOCK_FORMS_SHOWN = 3;

function blockRows(b: BlockData): View["rows"] {
  return [...b.forms]
    .sort((x, y) => y.counted - x.counted)
    .slice(0, BLOCK_FORMS_SHOWN)
    .map((f) => ({
      label: f.form,
      value: `${formatShare(f.approved)} approved`,
      note: `${formatShare(f.waiting)} waiting, of ${formatInt(f.counted)} checked`,
    }));
}

export function blockView(b: BlockData, meta: Meta): View {
  return {
    kicker: "USCIS receipt block",
    title: b.block,
    rows: blockRows(b),
    notice: { text: "Shares from our sample of the cases in this block, each with a margin on its page.", tone: "plain" },
    links: [{ href: meta.url, text: `See how block ${b.block} is moving` }],
    asOf: asOfWords(meta.asOf, "Our sample"),
  };
}

/* ------------------------------------------------------------------ */
/* A typed receipt                                                     */
/* ------------------------------------------------------------------ */

/**
 * A receipt typed into the box: what the number itself says, its block's figures when it has one, and the receipt
 * page, where its own last status from our sample is shown (that page alone answers it: see src/lib/extension/
 * server.ts on the site).
 */
export function receiptView(r: DecodedReceipt, block: { data: BlockData; meta: Meta } | null): View {
  const rows: View["rows"] = [{ label: "Receipt", value: r.receipt }];
  if (r.office) rows.push({ label: "Office", value: r.office.name });
  if (r.digits.series === "day") {
    rows.push({ label: "Received", value: `Fiscal year ${r.digits.fiscalYear}, day ${r.digits.day}` });
  } else if (r.digits.series === "lockbox") {
    rows.push({ label: "Fiscal year", value: String(r.digits.fiscalYear) });
  }
  const links: Link[] = [{ href: `${API_ORIGIN}/uscis-case-status?receipt=${encodeURIComponent(r.receipt)}`, text: "See its last status" }];
  if (block) {
    rows.push(...blockRows(block.data).map((row) => ({ ...row, label: `${row.label} in ${block.data.block}` })));
    links.push({ href: block.meta.url, text: `See how block ${block.data.block} is moving` });
  }
  return {
    kicker: "USCIS receipt",
    title: r.receipt,
    rows,
    notice: {
      text: block
        ? "The receipt page shows this number's last status in our sample. Below, how cases in its block are moving."
        : "The receipt page shows this number's last status in our sample.",
      tone: "plain",
    },
    links,
    ...(block ? { asOf: asOfWords(block.meta.asOf, "Our sample") } : {}),
    watch: { kind: "receipt", number: r.receipt },
  };
}

/* ------------------------------------------------------------------ */
/* A visa bulletin line                                                */
/* ------------------------------------------------------------------ */

export interface BulletinData {
  category: string;
  country: string;
  name: string;
  month: string;
  finalAction: string | null;
  datesForFiling: string | null;
  previous: { month: string; finalAction: string | null; datesForFiling: string | null } | null;
}

export function parseBulletin(d: unknown): BulletinData | null {
  if (!isObj(d) || !isStr(d.category) || !isStr(d.country) || !isStr(d.name) || !isStr(d.month)) return null;
  const prev = isObj(d.previous) && isStr(d.previous.month)
    ? { month: d.previous.month, finalAction: strOrNull(d.previous.finalAction), datesForFiling: strOrNull(d.previous.datesForFiling) }
    : null;
  return {
    category: d.category,
    country: d.country,
    name: d.name,
    month: d.month,
    finalAction: strOrNull(d.finalAction),
    datesForFiling: strOrNull(d.datesForFiling),
    previous: prev,
  };
}

/**
 * A cutoff as a reader says it: "Jun 1, 2013", "Current", "Unavailable". The bulletin pages' own `cutoffLabel`
 * (src/lib/bulletinNext.ts) says it the same way, and src/lib/__tests__/extension-cutoff-words.test.ts holds the two equal; that module reads
 * the whole PERM library, which an extension bundle has no use for.
 */
export function cutoffLabel(c: Cutoff | null): string {
  if (!c) return "not listed";
  if (c.kind === "current") return "Current";
  if (c.kind === "unavailable") return "Unavailable";
  return shortDate(c.iso) ?? c.iso;
}

/** "2026-12" as "December 2026". */
export function monthWords(ym: string): string {
  const n = Number(ym.slice(5, 7));
  return `${MONTH_NAMES[n - 1] ?? ym} ${ym.slice(0, 4)}`;
}

/** How a cell moved from last month: "moved ahead 17 days", "no change", or null when it can't be said. */
export function moved(now: string | null, before: string | null): string | null {
  const a = parseCutoff(now ?? undefined);
  const b = parseCutoff(before ?? undefined);
  if (!a || !b) return null;
  if (a.kind !== "date" || b.kind !== "date") return a.kind === b.kind ? "no change" : `was ${cutoffLabel(b)}`;
  const days = daysBetween(b.iso, a.iso);
  if (days === 0) return "no change";
  return days > 0 ? `moved ahead ${formatInt(days)} days` : `moved back ${formatInt(-days)} days`;
}

export function bulletinView(b: BulletinData, meta: Meta): View {
  const cell = (c: string | null) => cutoffLabel(parseCutoff(c ?? undefined));
  const fa = moved(b.finalAction, b.previous?.finalAction ?? null);
  const df = moved(b.datesForFiling, b.previous?.datesForFiling ?? null);
  return {
    kicker: "Visa bulletin",
    title: b.name,
    rows: [
      { label: "Final action date", value: cell(b.finalAction), ...(fa ? { note: fa } : {}) },
      { label: "Dates for filing", value: cell(b.datesForFiling), ...(df ? { note: df } : {}) },
    ],
    notice: {
      text: "A priority date before the final action date can be approved; before the date for filing, the I-485 can usually be filed. USCIS says each month which chart it accepts.",
      tone: "plain",
    },
    links: [{ href: meta.url, text: `See the ${b.name} line's history` }],
    asOf: `The ${monthWords(b.month)} bulletin`,
  };
}

/** The bulletin lines the popup offers, in the site's own names and order. */
export const BULLETIN_CATEGORIES = ["EB1", "EB2", "EB3", "EW3", "EB4", "EB5"] as const;
export const BULLETIN_COUNTRIES = ["india", "china", "philippines", "mexico", "worldwide"] as const;
export const categoryName = (c: string) => LINE_CATEGORY_SHORT[c] ?? c;
export const countryName = (c: string) => LINE_COUNTRY_SHORT[c as keyof typeof LINE_COUNTRY_SHORT] ?? c;
