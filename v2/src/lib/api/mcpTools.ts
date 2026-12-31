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
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";

import { CASE_BATCH_MAX } from "./caseBatchShape";
import { QUARTERLY_FAMILIES } from "./quarterlyFamilies";
import { receiptLookupOpen } from "./receiptLookupOpen";
import { READ_WORDS as W } from "./readWords";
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
  /** Set on a tool that answers an account alone: its words while an app can sign in to one (src/lib/connector). */
  signInDescription?: string;
}

const KINDS = { employer: "Employer", law_firm: "LawFirm", occupation: "Occupation" } as const;
/** Kinds that have no page of their own for one company: DOL's PERM decisions grouped by one field of the form. */
const GROUP_KINDS = ["city", "industry", "country", "state"] as const;
const isGroupKind = (kind: unknown) => (GROUP_KINDS as readonly string[]).includes(String(kind));
const kindOf = (a: ToolArgs): (typeof KINDS)[keyof typeof KINDS] => KINDS[String(a.kind) as keyof typeof KINDS] ?? "Employer";
const PERM_KIND = { name: "kind", required: true, description: "What the name belongs to.", enum: [...Object.keys(KINDS), ...GROUP_KINDS] } as const;

/** What get_uscis_figures answers, by its `about`. */
const USCIS_ABOUT = {
  processing_times: "getUscisProcessingTimes",
  step_times: "getUscisStepTimes",
  filing_charts: "getUscisFilingCharts",
  n400: "getCitizenshipWaits",
  i130: "getUscisRelatives",
  asylum: "getUscisAsylum",
  i140: "getUscisPetitions",
  i485: "getUscisAdjustments",
  month_so_far: "getUscisMonthSoFar",
  decisions: "getUscisDecisions",
  premium: "getUscisPremium",
  rfe_rates: "getUscisRfeRates",
  quarterly: "getUscisQuarterlyFigures",
  h1b_limit: "getSixYearLimit",
  next_codes: "getAccountNextCodes",
  account_updates: "getAccountUpdates",
} as const;

const LOOK_UP = { employer: "lookupEmployer", soc_code: "lookupSoc", answer: "lookupAnswer", uscis_form: "lookupUscisForm" } as const;

/** An op map from a selector's values: `{ i140: "getUscisPetitions" }` to `{ getUscisPetitions: { about: "i140" } }`. */
const byValue = (selector: string, values: Readonly<Record<string, string>>) =>
  Object.fromEntries(Object.entries(values).map(([value, id]) => [id, { [selector]: value }]));

const RECEIPTS = receiptLookupOpen();

const receiptWords = (needs: string) =>
  `The last status we saw for one USCIS receipt number, and the day. ${needs} Only for the person's own case, or one whose owner asked: one number, no ranges. USCIS's page is the authority. checked: false means we haven't looked at that number yet.`;

/** One receipt number's last status, for a caller with a key. Offered only while the lookup is open. */
const RECEIPT_STATUS: AssistantTool = {
  name: "get_receipt_status",
  title: "Get one receipt number's last status",
  description:
    receiptWords("Needs a free API key."),
  signInDescription: receiptWords("Needs a PERM Tracker sign-in or a free API key."),
  ops: { getReceiptStatus: {} },
  words: { receipt: "Three letters and ten digits." },
  example: { receipt: EXAMPLE_RECEIPT },
};

/** What the record lists cover, each shelf once. Their keys stay in the catalogue: the tool list has a size limit, and the lists grow with each dataset. */
const LISTS_COVER = [...new Set(RECORD_SETS.map((s) => s.shelf))].join("; ");

export const ASSISTANT_TOOLS: readonly AssistantTool[] = [
  {
    name: "get_case",
    title: "Get a case by its number",
    description:
      `${W.getCase} caseNumber for one, caseNumbers for several. A pending PERM case adds its queue place. USCIS receipt numbers aren't DOL case numbers and aren't here.`,
    ops: { getCase: {}, getCases: {} },
    pick: (a) => (a.caseNumbers ? "getCases" : "getCase"),
    words: { caseNumbers: `Up to ${CASE_BATCH_MAX}, comma-separated. Each counts as a call.` },
    example: { caseNumber: "G-100-26045-123456" },
  },
  {
    name: "find_cases",
    title: "Find cases without a case number",
    description:
      W.findCases,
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
      city: "The worksite's city, only beside another filter.",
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
      `${W.estimateDecision} DOL cases only; USCIS forms aren't here.`,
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
      `${W.getQueue} USCIS forms aren't here.`,
    ops: { getQueue: {} },
    example: {},
  },
  {
    name: "get_visa_bulletin",
    title: "Get a visa bulletin",
    description:
      `${W.getVisaBulletin} Which of the two charts USCIS accepts isn't part of this answer.`,
    ops: { getVisaBulletin: {} },
    words: { month: "YYYY-MM, back to 2005-06. The newest when left out." },
    example: { month: "2026-10" },
  },
  {
    name: "search_perm_records",
    title: "Search employers, firms, occupations and places by name",
    description:
      `${W.searchNames} of that record. ${W.searchGroups} SOC codes for a job title aren't looked up here.`,
    ops: { searchEmployers: { kind: "employer" }, searchLawFirms: { kind: "law_firm" }, searchOccupations: { kind: "occupation" }, searchGroups: { kind: "country" } },
    pick: (a) => (isGroupKind(a.kind) ? "searchGroups" : `search${kindOf(a)}s`),
    selector: PERM_KIND,
    words: { q: "The name. 2+ characters; a place or industry without it gives the busiest." },
    example: { kind: "employer", q: "acme" },
  },
  {
    name: "get_perm_record",
    title: "Get one PERM record by its slug",
    description:
      `One record by its slug: ${W.permRecord} ${W.group} Ranking or filtering many records isn't part of it.`,
    ops: { getEmployer: { kind: "employer" }, getLawFirm: { kind: "law_firm" }, getOccupation: { kind: "occupation" }, getGroup: { kind: "country" } },
    pick: (a) => (isGroupKind(a.kind) ? "getGroup" : `get${kindOf(a)}`),
    selector: PERM_KIND,
    words: {
      slug: "The slug in a record's page address or in a name search's results.",
      time: "Employers only, counted by whole months: 1, 2, 3, 6 or 12 (months back), 2026-11, 2026-07-01..2026-09-30 or all.",
    },
    example: { kind: "employer", slug: "google-llc" },
  },
  {
    name: "get_wages",
    title: "Get H-1B wage offers or DOL's four wage levels",
    description:
      `For one occupation, in dollars a year. source lca: ${W.getLcaWages}. source levels: ${W.getWageLevels}.`,
    ops: { getLcaWages: { source: "lca" }, getWageLevels: { source: "levels" } },
    pick: (a) => (a.source === "levels" ? "getWageLevels" : "getLcaWages"),
    selector: { name: "source", required: true, description: "Which wages.", enum: ["lca", "levels"] },
    words: {
      soc: "The SOC code, like 15-1252.",
      state: "Two letters. Needed for levels.",
      fiscalYear: "One fiscal year, for lca.",
      employer: "One employer's slug, for lca.",
      area: "One wage area's code, for levels.",
    },
    example: { source: "lca", soc: "15-1252", state: "CA" },
  },
  {
    name: "get_receipt_sample",
    title: "Get approval shares from our USCIS receipt sample",
    description:
      `${W.receiptSample} USCIS's own counts aren't here. by block: every IOE receipt block for a form, or one block's status counts when block is sent. by month: the same by month received, with evidence requests, cases waiting and the share likely decided 3 to 12 months on. ${W.noWholeReceipt}`,
    ops: { getReceiptBlocks: { by: "block" }, getReceiptBlock: { by: "block" }, getReceiptMonths: { by: "month" } },
    pick: (a) => (a.block ? "getReceiptBlock" : a.by === "month" ? "getReceiptMonths" : "getReceiptBlocks"),
    selector: { name: "by", required: false, description: "block when left out.", enum: ["block", "month"] },
    words: {
      form: "Like I-485, the default, or I-765.",
      near: "An IOE block (IOE09366): only the 10 either side.",
      block: "One block: IOE and five digits, or a center's letters with six digits (EAC359021) or a year and day (SRC25304).",
    },
    example: { form: "I-485" },
  },
  ...(RECEIPTS ? [RECEIPT_STATUS] : []),
  {
    name: "get_uscis_figures",
    title: "Get USCIS processing times and form figures",
    description:
      `USCIS only; DOL's PERM and wage times aren't here. about picks the figures. processing_times: ${W.getUscisProcessingTimes}. step_times: ${W.getUscisStepTimes} (people's own reports aren't in it). month_so_far: ${W.getUscisMonthSoFar}. decisions: ${W.getUscisDecisions}. n400: ${W.getCitizenshipWaits}. i130: ${W.getUscisRelatives}. asylum: ${W.getUscisAsylum}. filing_charts: ${W.getUscisFilingCharts}. i140 and i485: ${W.uscisCounts}. premium: ${W.getUscisPremium}. rfe_rates: ${W.getUscisRfeRates}. quarterly: ${W.getUscisQuarterlyFigures}, by family. h1b_limit: ${W.getSixYearLimit}. next_codes: ${W.getAccountNextCodes} (form, code). account_updates: ${W.getAccountUpdates} (one of form, office, center, category, country, code; office may add category). Each part is dated.`,
    ops: byValue("about", USCIS_ABOUT),
    pick: (a) => USCIS_ABOUT[String(a.about) as keyof typeof USCIS_ABOUT] ?? "getUscisProcessingTimes",
    selector: { name: "about", required: true, description: "Which figures.", enum: Object.keys(USCIS_ABOUT) },
    words: {
      form: "A form like I-485, for processing_times, step_times, month_so_far, decisions or premium.",
      time: "For decisions and rfe_rates (whole months): 1, 2, 3, 6 or 12 months back, a month (2026-11), two days (2026-12-01..2026-12-15) or all.",
      office: "An office's code like NBC, for processing_times, step_times or account_updates; a city, for n400.",
      zip: "Five digits, for processing_times.",
      state: "Two letters, for processing_times.",
      filed: "YYYY-MM, for n400.",
      visa: "h1b, l1a, l1b, l1, l1_blanket, o, p, r1, tn, h2a or h2b, for rfe_rates; o1, l1, e2, tn, p1, r1, student, b2, reentry for processing_times.",
      code: "An account code, for next_codes; or silent, for account_updates.",
      center: "NSC or TSC, for account_updates.",
      category: "Like eb2, for account_updates.",
      country: "Like India, for account_updates.",
      family: `${QUARTERLY_FAMILIES.join(", ")}, for quarterly.`,
      start: "First day in H-1B or L-1, for h1b_limit.",
      daysOutside: "Days abroad, for h1b_limit.",
      permFiled: "For h1b_limit.",
    },
    example: { about: "processing_times", form: "I-485", office: "NBC" },
  },
  {
    name: "calculate_date",
    title: "Work out a filing date or deadline",
    description:
      `${W.calculateDate} The H-1B six-year limit and decision dates aren't worked out here.`,
    ops: { calculateDate: {} },
    words: { calculation: "Which date to work out.", values: "key=value pairs joined by &, dates as YYYY-MM-DD." },
    example: { calculation: "perm_filing", values: "determined=2026-03-10&firstStep=2026-04-01&lastStep=2026-05-15" },
  },
  {
    name: "get_consulates",
    title: "Get consulate lines, border and airport waits, program status",
    description: `${W.consulates} With crossing: CBP's land border wait. With airport: passport control wait by hour. With program: its status.`,
    ops: { listConsulates: {}, getConsulate: {}, getBorderWaits: {}, getAirportWaits: {}, getImmigrationPrograms: {} },
    pick: (a) => (a.program ? "getImmigrationPrograms" : a.airport ? "getAirportWaits" : a.crossing ? "getBorderWaits" : a.slug ? "getConsulate" : "listConsulates"),
    words: {
      slug: "One consulate, by its slug in the list.",
      crossing: "Like peace-arch, or all.",
      airport: "A code like JFK, or all.",
      weekday: "Like monday, with airport.",
      program: "diversity-visa, refugee-admissions, humanitarian-parole or all.",
    },
    example: { slug: "mumbai" },
  },
  {
    name: "get_courts",
    title: "Get immigration courts and judges",
    description:
      `From EOIR's case file. kind court: ${W.getCourt}. kind judge: ${W.getJudge}. Without slug, the list.`,
    ops: { listCourts: { kind: "court" }, getCourt: { kind: "court" }, listJudges: { kind: "judge" }, getJudge: { kind: "judge" } },
    pick: (a) => `${a.slug ? "get" : "list"}${a.kind === "judge" ? "Judge" : "Court"}${a.slug ? "" : "s"}`,
    selector: { name: "kind", required: true, description: "Courts or judges.", enum: ["court", "judge"] },
    words: { slug: "One court or judge, by its slug in the list.", court: "A court's slug, for that court's judges." },
    example: { kind: "court", slug: "miami-florida" },
  },
  {
    name: "search_records",
    title: "Search the records",
    description: `Rows or counts from ${RECORD_SETS.length} lists, to filter, rank and compare many. Without list, the answer is every list's key and fields. They cover: ${LISTS_COVER}.`,
    ops: { listRecordLists: {}, searchRecords: {} },
    pick: (a) => (a.list ? "searchRecords" : "listRecordLists"),
    words: {
      list: "A list's key. Left out, the lists and their fields.",
      filters: 'Field filters as a query string: state=CA&fy=2026. A "quoted" text value matches the whole value, "" the rows with none.',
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
      `${W.getTimelines} view places: by office, center and consulate. ${W.selfReported} USCIS's own posted times aren't here.`,
    ops: { getTimelines: {} },
    words: {
      office: "A USCIS office's three-letter code.",
      consulate: "A consulate's slug, as in its page's address.",
      basis: "employment when left out. Not with consulate.",
      step: "One step's id, from steps or beside, for its figure over any time frame.",
      time: "With step: 1, 2, 3, 6 or 12 (months back), 2026-11, 2026-07-01..2026-09-30 or all.",
      countedBy: "With step: count cases by the day it finished or started.",
      view: "places: each place's count, middle wait and 9 in 10. Needs step, office, center or consulate.",
      center: "With view places: a service center, NSC or TSC (Texas).",
    },
    example: { office: "SFV" },
  },
  {
    name: "get_accuracy",
    title: "Get the estimates' own record",
    description: W.getAccuracy,
    ops: { getAccuracy: {} },
    example: {},
  },
  {
    name: "look_up",
    title: "Look up an employer's page, a SOC code or an answer",
    description:
      `what employer: the one page a printed company name belongs to, marked exact or possible, with its PERM and H-1B counts. what soc_code: ${W.lookupSoc}. what answer: the page and section that answers a question in plain words. what uscis_form: which form to file, one question at a time; q is goal to start, then an option's step. q takes no people's names, case numbers or receipt numbers.`,
    ops: byValue("what", LOOK_UP),
    pick: (a) => LOOK_UP[String(a.what) as keyof typeof LOOK_UP] ?? "lookupAnswer",
    selector: { name: "what", required: true, description: "What q is.", enum: Object.keys(LOOK_UP) },
    words: { q: "The company name, the job title or SOC code, the question, or a form step." },
    example: { what: "soc_code", q: "data scientist" },
  },
];

/** An argument an operation calls by another name than its tool does. */
const RENAMED: Readonly<Record<string, Readonly<Record<string, string>>>> = { lookupEmployer: { q: "name" }, lookupUscisForm: { q: "step" } };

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
  // A kind that is also one of its operations' own parameters is the picker, once.
  if (tool.selector) out.delete(tool.selector.name);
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

/** Whether a tool by this name is offered and answers an account alone. */
export const needsAccount = (name: string): boolean => ASSISTANT_TOOLS.some((t) => t.name === name && t.signInDescription !== undefined);
