/**
 * The assistant's tools at permtracker.app/mcp: which read operations each one answers.
 *
 * FEW TOOLS, EACH SHORT. An assistant reads the whole tool list before a question is asked, so its size is paid for in
 * every conversation. Operations that answer the same kind of question share one tool and an argument picks between
 * them; each keeps its own endpoint and SDK method. The answer's full shape is in the OpenAPI document, by name.
 *
 * EVERY READ OPERATION IS IN EXACTLY ONE TOOL (openapi.test.ts), and every name a tool ever had is still answered
 * (`currentToolCall`), so an assistant or a script that learned an older list keeps working.
 */
import { RECORD_SETS } from "@/lib/search/recordSets";

import { QUARTERLY_FAMILIES } from "./quarterlyFamilies";
import type { EndpointDoc, ParamDoc } from "./openapi";

export type ToolArgs = Record<string, string | number | undefined>;

export interface AssistantTool {
  name: string;
  title: string;
  description: string;
  /** The operations it answers, by id, each with the arguments that pick it. */
  ops: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** The operation a call asks for, when the tool answers several. */
  pick?: (args: ToolArgs) => string;
  /** The argument that picks, with its values. */
  selector?: Pick<ParamDoc, "name" | "description" | "enum" | "required">;
  /** Shorter words for a parameter than its endpoint's. */
  words?: Readonly<Record<string, string>>;
  /** One call that works. */
  example: Readonly<Record<string, string>>;
}

const KINDS = { employer: "Employer", law_firm: "LawFirm", occupation: "Occupation" } as const;
const kindOf = (a: ToolArgs): (typeof KINDS)[keyof typeof KINDS] => KINDS[String(a.kind) as keyof typeof KINDS] ?? "Employer";
const PERM_KIND = { name: "kind", required: true, description: "What the name belongs to.", enum: Object.keys(KINDS) } as const;

/** What get_uscis_figures answers, by its `about`. */
const USCIS_ABOUT = {
  processing_times: "getUscisProcessingTimes",
  step_times: "getUscisStepTimes",
  filing_charts: "getUscisFilingCharts",
  i130: "getUscisRelatives",
  i140: "getUscisPetitions",
  i485: "getUscisAdjustments",
  month_so_far: "getUscisMonthSoFar",
  decisions: "getUscisDecisions",
  premium: "getUscisPremium",
  rfe_rates: "getUscisRfeRates",
  quarterly: "getUscisQuarterlyFigures",
} as const;

const LOOK_UP = { employer: "lookupEmployer", soc_code: "lookupSoc", answer: "lookupAnswer" } as const;

/** An op map from a selector's values: `{ i140: "getUscisPetitions" }` to `{ getUscisPetitions: { about: "i140" } }`. */
const byValue = (selector: string, values: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(values).map(([value, id]) => [id, { [selector]: value }]));

export const ASSISTANT_TOOLS: readonly AssistantTool[] = [
  {
    name: "get_case",
    title: "Get a case by its number",
    description:
      "One DOL case by its number: status, filing date, employer and, once decided, DOL's record. PERM, prevailing wage, H-1B LCA, H-2A, H-2B and CW-1. A pending PERM case adds its place in the queue. Not for USCIS receipt numbers.",
    ops: { getCase: {} },
    example: { caseNumber: "G-100-26045-123456" },
  },
  {
    name: "find_cases",
    title: "Find cases without a case number",
    description:
      "DOL cases by any of employer, job title, law firm, place, wage, filing day or decision day. One is enough. Each comes with its number, status, job and filing day.",
    ops: { findCases: {} },
    words: {
      employer: "The employer's name. Inc, LLC and punctuation don't matter.",
      job: "Words of the job title.",
      firm: "The law firm's or agent's name. DOL names a firm only once it decides a case.",
      filed: "One filing day, YYYY-MM-DD. Not with from or to.",
      from: "First filing day, YYYY-MM-DD.",
      to: "Last filing day. Over three months needs an employer or a firm.",
      program: "perm when left out. seasonal is H-2A, H-2B and CW-1 together.",
      state: "The worksite's state, two letters.",
      city: "The worksite's city. Never alone.",
      decidedFrom: "First decision day, YYYY-MM-DD.",
      decidedTo: "Last decision day.",
      wageMin: "Lowest yearly wage, whole dollars.",
      wageMax: "Highest yearly wage, whole dollars.",
      sort: "Newest filing first when left out.",
    },
    example: { employer: "Acme", from: "2026-01-05", to: "2026-01-31" },
  },
  {
    name: "estimate_decision",
    title: "Estimate a decision date",
    description:
      "When a pending PERM case, PERM wage request or H-2A, H-2B or CW-1 application is likely to be decided, with the range and caveats. An estimate from DOL's measured pace, never a promise: show the caveats with the date. DOL cases only; for a USCIS form, get_timelines.",
    ops: { estimateDecision: {} },
    words: {
      case: "The case's number: G-100-, P-100-, H-300-, H-400- or C-500-.",
      filed: "A PERM filing date, YYYY-MM-DD, when there's no case number.",
    },
    example: { filed: "2026-02-15" },
  },
  {
    name: "get_queue",
    title: "Get DOL processing times and the pending queue",
    description:
      "DOL only (PERM, prevailing wage, H-2A, H-2B, CW-1): processing times, the PERM filing month it's deciding now (perm.decidingNow, from our daily check: DOL stopped printing one on Oct 31 2026), and cases still waiting by filing month. For a USCIS form, use get_uscis_figures.",
    ops: { getQueue: {} },
    example: {},
  },
  {
    name: "get_visa_bulletin",
    title: "Get a visa bulletin",
    description:
      "The State Department's visa bulletin: employment and family charts, final action dates and dates for filing. Which of the two USCIS accepts is get_uscis_figures with about: filing_charts.",
    ops: { getVisaBulletin: {} },
    words: { month: "YYYY-MM, back to 2005-06. The newest when left out." },
    example: { month: "2026-10" },
  },
  {
    name: "search_perm_records",
    title: "Search employers, law firms or occupations by name",
    description:
      "Finds employers, law firms or occupations whose name matches, best first, each with its PERM record and the slug get_perm_record takes. SOC codes: look_up.",
    ops: { searchEmployers: { kind: "employer" }, searchLawFirms: { kind: "law_firm" }, searchOccupations: { kind: "occupation" } },
    pick: (a) => `search${kindOf(a)}s`,
    selector: PERM_KIND,
    words: { q: "2 to 120 characters of the name or title." },
    example: { kind: "employer", q: "acme" },
  },
  {
    name: "get_perm_record",
    title: "Get one employer's, law firm's or occupation's PERM record",
    description:
      "One employer, law firm or occupation, by its slug from search_perm_records: certified and denied counts, median days to decision, filings in the last 12 months and cases pending at DOL now, by stage. An occupation adds its SOC code and median offered wage. To rank or filter many, use search_records.",
    ops: { getEmployer: { kind: "employer" }, getLawFirm: { kind: "law_firm" }, getOccupation: { kind: "occupation" } },
    pick: (a) => `get${kindOf(a)}`,
    selector: PERM_KIND,
    words: {
      slug: "From search_perm_records.",
      time: "Employers only, counted by whole months: 1, 2, 3, 6 or 12 months back, a month (2026-11), two days (2026-07-01..2026-09-30) or all.",
    },
    example: { kind: "employer", slug: "google-llc" },
  },
  {
    name: "get_wages",
    title: "Get H-1B wage offers or DOL's four wage levels",
    description:
      "For one occupation, in dollars a year. source lca: what employers offered in certified H-1B LCAs, with the median and spread (an offer, never what a person was paid). source levels: DOL's Level I to IV prevailing wages in each wage area of a state.",
    ops: { getLcaWages: { source: "lca" }, getWageLevels: { source: "levels" } },
    pick: (a) => (a.source === "levels" ? "getWageLevels" : "getLcaWages"),
    selector: { name: "source", required: true, description: "Which wages.", enum: ["lca", "levels"] },
    words: {
      soc: "The SOC code, from look_up.",
      state: "Two letters. Needed for levels.",
      fiscalYear: "One fiscal year, for lca.",
      area: "One wage area's code, for levels.",
    },
    example: { source: "lca", soc: "15-1252", state: "CA" },
  },
  {
    name: "get_receipt_sample",
    title: "Get approval shares from our USCIS receipt sample",
    description:
      "Shares approved among the receipt numbers PERM Tracker checks on USCIS's Case Status page: estimates with a 95% margin. For USCIS's own counts, use get_uscis_figures. by block: every online receipt block for a form, or one block's status counts when block is sent. by month: the same by the month USCIS received the cases, with evidence requests and cases still waiting. Never send a whole receipt number.",
    ops: { getReceiptBlocks: { by: "block" }, getReceiptBlock: { by: "block" }, getReceiptMonths: { by: "month" } },
    pick: (a) => (a.block ? "getReceiptBlock" : a.by === "month" ? "getReceiptMonths" : "getReceiptBlocks"),
    selector: { name: "by", required: false, description: "block when left out.", enum: ["block", "month"] },
    words: {
      form: "Like I-485, the default, or I-765.",
      near: "An online block (IOE09366): only the 10 either side.",
      block: "One block: IOE and five digits, or a center's letters with six digits (EAC359021) or a year and day (SRC25304).",
    },
    example: { form: "I-485" },
  },
  {
    name: "get_uscis_figures",
    title: "Get USCIS processing times and form figures",
    description:
      "USCIS only; DOL's PERM and wage times are get_queue. about picks the figures. processing_times: what USCIS posts by form and office, and whether it went up or down. step_times: how long each step took in our receipt sample (people's own reports: get_timelines). month_so_far: a form's approvals this month by day, its pace, this week against last, and which filing months are being approved. decisions: a form's approvals and denials over any time, our daily count and USCIS's own report kept apart. i130: where USCIS holds the waiting petitions, and each field office's pace. filing_charts: which visa bulletin chart USCIS accepts for an I-485. i140 and i485: receipts, approvals, denials and pending. premium: each filing's premium clock, fee and how often USCIS met it. rfe_rates: evidence requests on I-129 petitions. quarterly: DACA, TPS, U, T, VAWA, juvenile, waiver or EB-5 figures, by family. Each part carries its own date.",
    ops: byValue("about", USCIS_ABOUT),
    pick: (a) => USCIS_ABOUT[String(a.about) as keyof typeof USCIS_ABOUT] ?? "getUscisProcessingTimes",
    selector: { name: "about", required: true, description: "Which figures.", enum: Object.keys(USCIS_ABOUT) },
    words: {
      form: "A form like I-485, for processing_times, step_times, month_so_far, decisions or premium.",
      time: "For decisions, and for rfe_rates by whole months: 1, 2, 3, 6 or 12 months back, a month (2026-11), two days (2026-12-01..2026-12-15) or all.",
      office: "An office's code like NBC, for processing_times or step_times.",
      visa: "h1b, l1a, l1b, l1, l1_blanket, o, p, r1, tn, h2a or h2b, for rfe_rates.",
      family: `${QUARTERLY_FAMILIES.join(", ")}, for quarterly.`,
    },
    example: { about: "processing_times", form: "I-485", office: "NBC" },
  },
  {
    name: "get_consulates",
    title: "Get the consulates' interview lines",
    description:
      "Immigrant visa interview lines from the State Department: every consulate, or one with its history and the visas it issued each month (K-1 too) when slug is sent. interviewPause is the worldwide pause on immigrant visa interviews. The list also says how far behind the National Visa Center is (nationalVisaCenter).",
    ops: { listConsulates: {}, getConsulate: {} },
    pick: (a) => (a.slug ? "getConsulate" : "listConsulates"),
    words: { slug: "One consulate, by its slug in the list." },
    example: { slug: "mumbai" },
  },
  {
    name: "get_courts",
    title: "Get immigration courts and judges",
    description:
      "From EOIR's case file. kind court: cases waiting, decisions, median days and how they ended. kind judge: decisions and shares by year, shares only from 10 decisions; they follow the cases assigned and predict nothing. Without slug, the list.",
    ops: { listCourts: { kind: "court" }, getCourt: { kind: "court" }, listJudges: { kind: "judge" }, getJudge: { kind: "judge" } },
    pick: (a) => `${a.slug ? "get" : "list"}${a.kind === "judge" ? "Judge" : "Court"}${a.slug ? "" : "s"}`,
    selector: { name: "kind", required: true, description: "Courts or judges.", enum: ["court", "judge"] },
    words: { slug: "One court or judge, by its slug in the list.", court: "A court's slug, for that court's judges." },
    example: { kind: "court", slug: "miami-florida" },
  },
  {
    name: "search_records",
    title: "Search the records",
    description: `Rows or counts from any list the site's search holds, for filtering, ranking and comparing many records. For one current answer, use the tool for it. Without list, the lists and their fields: read that first. Lists: ${RECORD_SETS.map((s) => s.key).join(", ")}.`,
    ops: { listRecordLists: {}, searchRecords: {} },
    pick: (a) => (a.list ? "searchRecords" : "listRecordLists"),
    words: {
      list: "A list's key. Left out, the lists and their fields.",
      filters: "Field filters as a query string: state=CA&fy=2026.",
      by: "Count by these fields, comma-joined, four at most.",
      sort: "field-asc or field-desc.",
      q: "Words in the names.",
      page: "Page of results.",
    },
    example: { list: "reported-steps", by: "step" },
  },
  {
    name: "get_timelines",
    title: "Get the timelines people reported",
    description:
      "How long each green card step took for people who reported their own cases, each counted once: median and quartile days by month, and who's still waiting. Employment-based unless basis is family; the two are never mixed. view places: one step at every office, center and consulate, or every step at one of them. Self-reported: say so when quoting it. USCIS's own posted times are get_uscis_figures.",
    ops: { getTimelines: {} },
    words: {
      office: "A USCIS office's three-letter code.",
      consulate: "A consulate's slug, from get_consulates.",
      basis: "employment when left out. Not with consulate.",
      step: "One step's id, from steps, for its figure over any time frame.",
      time: "With step: 1, 2, 3, 6 or 12 months back, a month (2026-11), two days (2026-07-01..2026-09-30) or all.",
      countedBy: "With step: count cases by the day it finished or started.",
      view: "places: each place's count, middle wait and 9 in 10. Send step, office, center or consulate with it.",
      center: "With view places: a service center, NSC or TSC (Texas).",
    },
    example: { office: "SFV" },
  },
  {
    name: "get_accuracy",
    title: "Get the estimates' own record",
    description: "How close PERM Tracker's estimates land: each one's check, the nightly PERM backtest on real decisions and the daily graded sample. Quote a figure with its basis.",
    ops: { getAccuracy: {} },
    example: {},
  },
  {
    name: "look_up",
    title: "Look up an employer's page, a SOC code or an answer",
    description:
      "what employer: the one page a printed company name belongs to, marked exact or possible, with its PERM and H-1B counts. what soc_code: the SOC codes for a job title, or a code's own details. what answer: the page and section that answers a question in plain words. Leave out people's names, case numbers and receipt numbers.",
    ops: byValue("what", LOOK_UP),
    pick: (a) => LOOK_UP[String(a.what) as keyof typeof LOOK_UP] ?? "lookupAnswer",
    selector: { name: "what", required: true, description: "What q is.", enum: Object.keys(LOOK_UP) },
    words: { q: "The company name, the job title or SOC code, or the question." },
    example: { what: "soc_code", q: "data scientist" },
  },
];

/** An argument an operation calls by another name than its tool does. */
const RENAMED: Readonly<Record<string, Readonly<Record<string, string>>>> = { lookupEmployer: { q: "name" } };

const snake = (id: string) => id.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const TOOL_OF = new Map(ASSISTANT_TOOLS.flatMap((t) => Object.keys(t.ops).map((id) => [id, t] as const)));
/** An operation's own tool name before operations shared tools (`getCase` was get_case), by that name. */
const OP_BY_NAME = new Map([...TOOL_OF.keys()].map((id) => [snake(id), id]));

/** The tool that answers an operation, and the arguments that pick it there. */
export function toolFor(id: string): { name: string; pickedBy: Readonly<Record<string, string>> } | null {
  const t = TOOL_OF.get(id);
  return t ? { name: t.name, pickedBy: t.ops[id]! } : null;
}

/** The operation a tool call asks for, with its arguments under the operation's own names. */
export function operationOf(tool: AssistantTool, args: ToolArgs): { id: string; args: ToolArgs } {
  const id = tool.pick ? tool.pick(args) : Object.keys(tool.ops)[0]!;
  const renamed = RENAMED[id];
  return { id, args: renamed ? Object.fromEntries(Object.entries(args).map(([k, v]) => [renamed[k] ?? k, v])) : args };
}

/** A tool's parameters: its operations' own, each once, in the tool's words, with the picking one first. */
export function toolParams(tool: AssistantTool, ops: readonly EndpointDoc[]): ParamDoc[] {
  const back = (e: EndpointDoc, name: string) => Object.entries(RENAMED[e.id] ?? {}).find(([, own]) => own === name)?.[0] ?? name;
  const out = new Map<string, ParamDoc>();
  for (const e of ops) {
    for (const p of (e.params ?? []).filter((x) => !x.apiOnly)) {
      const name = back(e, p.name);
      const seen = out.get(name);
      const everywhere = ops.every((o) => o.params?.some((x) => x.required && back(o, x.name) === name));
      out.set(name, {
        ...p,
        name,
        required: everywhere,
        description: tool.words?.[name] ?? p.description,
        minLength: seen ? Math.min(seen.minLength ?? 0, p.minLength ?? 0) || undefined : p.minLength,
        maxLength: seen?.maxLength !== undefined && p.maxLength !== undefined ? Math.max(seen.maxLength, p.maxLength) : p.maxLength,
      });
    }
  }
  const picker: ParamDoc[] = tool.selector ? [{ in: "query", example: tool.selector.enum![0]!, ...tool.selector }] : [];
  return [...picker, ...out.values()];
}

type Call = { name: string; arguments: Record<string, unknown> };

/** A call under a name version 1.0 used, as the operation's own name it became in 1.1. */
function fromFirstVersion(name: string, args: Record<string, unknown>): Call | null {
  const kind = String(args.kind ?? "");
  const family = kind === "law firm" ? "law_firm" : kind === "occupation" ? "occupation" : "employer";
  switch (name) {
    case "lookup_case":
      return { name: "get_case", arguments: { caseNumber: args.case_number } };
    case "find_case":
      return { name: "find_cases", arguments: args };
    case "estimate_decision":
      // The same name then and now; only its case argument was renamed.
      return "case_number" in args ? { name, arguments: { case: args.case_number, filed: args.filed } } : null;
    case "queue_status":
      return { name: "get_queue", arguments: {} };
    case "visa_bulletin":
      return { name: "get_visa_bulletin", arguments: { month: args.month } };
    case "search_sponsors":
      return { name: `search_${family}s`, arguments: { q: args.name } };
    case "employer_profile":
      return { name: `get_${family}`, arguments: { slug: args.slug } };
    case "find_soc_code":
      return { name: "lookup_soc", arguments: { q: args.query } };
    default:
      return null;
  }
}

/**
 * A call under any name a tool ever had, as the call it is now. Null for a current name. The route applies it before
 * the server sees the request, so what learned an older list keeps working while the list shows only the new names.
 */
export function currentToolCall(name: string, args: Record<string, unknown> = {}): Call | null {
  const first = fromFirstVersion(name, args);
  const call = first ?? { name, arguments: args };
  const id = OP_BY_NAME.get(call.name);
  const tool = id ? TOOL_OF.get(id)! : null;
  if (!id || !tool || tool.name === call.name) return first;
  const own = Object.fromEntries(Object.entries(RENAMED[id] ?? {}).map(([now, then]) => [then, now]));
  return {
    name: tool.name,
    arguments: { ...Object.fromEntries(Object.entries(call.arguments).map(([k, v]) => [own[k] ?? k, v])), ...tool.ops[id] },
  };
}

/** Every retired tool name and what answers it now, for the docs. */
export const RETIRED_TOOLS: Readonly<Record<string, string>> = {
  lookup_case: "get_case",
  find_case: "find_cases",
  queue_status: "get_queue",
  visa_bulletin: "get_visa_bulletin",
  search_sponsors: "search_perm_records",
  employer_profile: "get_perm_record",
  find_soc_code: "look_up",
  ...Object.fromEntries([...OP_BY_NAME].flatMap(([name, id]) => (TOOL_OF.get(id)!.name === name ? [] : [[name, TOOL_OF.get(id)!.name]]))),
};
