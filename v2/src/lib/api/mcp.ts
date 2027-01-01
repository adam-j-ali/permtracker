/**
 * The MCP server behind permtracker.app/mcp: the API's reads as tools an AI
 * assistant can call.
 *
 * THE TOOLS ARE BUILT FROM TWO LISTS: the API's own registry (./openapi.ts) for what each read takes, and
 * ./mcpTools.ts for which reads share a tool and the tool's words. Each call runs the same function as its /v1
 * endpoint, so an answer in an assistant and an answer from the API can't disagree. Every tool only reads.
 *
 * NO KEY NEEDED. Assistants connected by URL (Claude's custom connectors, for
 * one) can't send a header, and they arrive from their maker's own addresses,
 * so calls without a key share one pool per copy of the site. A key, in
 * clients that can send one (Claude Code, Cursor), gets its plan's own limits
 * and is counted like an API call.
 */
import "server-only";

import { McpServer, type AuthInfo, type StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { ApiCaller } from "./auth";
import type { CaseBatch } from "./caseBatchShape";
import { askedNumbers, caseNumbersIn, listRefusal, readCaseList } from "./caseList";
import { readDateCalculation } from "./dateReads";
import { lookupEmployer } from "./employerLookup";
import {
  readAccuracy,
  readConsulate,
  readConsulates,
  readCourt,
  readCourts,
  readJudge,
  readJudges,
  readReceiptBlock,
  readReceiptBlocks,
  readReceiptMonths,
  readStepTimes,
  readTimelines,
  readUscisFilingCharts,
  readBorderWaits,
  readAirportWaits,
  readImmigrationPrograms,
  readNextCodes,
  readAccountUpdates,
  readN400Offices,
  readUscisAsylum,
  readUscisI130,
  readUscisI140,
  readUscisI485,
  readUscisDecisions,
  readUscisMonthSoFar,
  readH1bLimit,
  readUscisPremium,
  readUscisProcessingTimes,
  readLcaWages,
  readWageLevels,
  readUscisRfeRates,
  readUscisQuarterlyFigures,
} from "./figureReads";
import { logShapeMiss } from "./mcpLog";
import { SITE_URL } from "@/lib/constants/site";
import { compact, shortenedWords } from "./compact";
import { ASSISTANT_TOOLS, operationOf, toolParams, type ToolArgs } from "./mcpTools";
import { API_VERSION, TOOL_ENDPOINTS, toolName, type EndpointDoc, type ParamDoc } from "./openapi";
import { findCases, findGroups, readBulletin, readCase, readEntity, readEstimate, readGroup, readQueue, searchEntities, type ReadResult } from "./reads";
import { lookUpReceipt } from "./receiptStatus";
import { readRecordLists, searchRecordList } from "./recordReads";
import { lookupSoc } from "./socLookup";
import { lookupAnswer } from "./answerLookup";
import { readUscisForm } from "./formReads";
import { countToolCall } from "./toolUsage";
import { SCOPE } from "@convex/lib/connectorRules";
import { ANONYMOUS_ACCOUNT, chargeCalls, checkAllowance, countCall, takeMinute } from "./usage";

/** Tool calls a minute from every caller without a key together, in one copy of the site. */
export const ANONYMOUS_PER_MINUTE = 300;

type ToolResult = { content: { type: "text"; text: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };

const text = (t: string, isError = false): ToolResult => ({ content: [{ type: "text", text: t }], ...(isError ? { isError } : {}) });

export function callerFromAuthInfo(authInfo: AuthInfo | undefined): ApiCaller {
  const c = authInfo?.extra?.caller as ApiCaller | undefined;
  return c && c.kind === "key" ? c : { kind: "anonymous" };
}

/**
 * A refusal message, or null when the call may go ahead. `numbers` is how many case numbers a many-case call asks for:
 * a key is charged for each one here, all or none, as /v1/cases/batch charges it, and the shared pool without a key
 * spends one of its minute for each.
 */
async function admit(caller: ApiCaller, numbers?: number): Promise<string | null> {
  if (caller.kind === "anonymous") {
    for (let i = 0; i < Math.max(1, numbers ?? 1); i++) {
      const m = takeMinute(`mcp:${ANONYMOUS_ACCOUNT}`, ANONYMOUS_PER_MINUTE);
      if (!m.ok) {
        return `PERM Tracker is answering many assistants at once. Try again in ${m.reset} seconds, or connect with a free API key for your own limit. Keys: https://permtracker.app/developers`;
      }
    }
    return null;
  }
  if (caller.sandbox) {
    return "Sandbox keys (pt_test_) answer the /v1 API's sample data only. Connect without a key, or with a live key, for real records.";
  }
  const plan = caller.plan;
  const m = takeMinute(caller.keyId, plan.perMinute);
  if (!m.ok) return `Your ${plan.label} plan allows ${plan.perMinute} calls a minute. Try again in ${m.reset} seconds.`;
  if (numbers === 0) return null;
  const a = numbers ? await chargeCalls(caller.account, caller.keyId, plan, numbers) : await checkAllowance(caller.account, plan);
  if (!a.ok) {
    return a.which === "day"
      ? `Your ${plan.label} plan's ${plan.perDay} calls today are used. They reset at midnight UTC.`
      : `Your ${plan.label} plan's ${plan.perMonth} calls this month are used. They reset on the first of the month, UTC.`;
  }
  return null;
}

/** What a tool that answers nobody without a key says. */
const NEEDS_KEY =
  "This needs a free key. Make one in Settings, under API keys, and connect with it in the Authorization header: https://permtracker.app/settings";

/** Run a read under the caller's limits and turn its answer into tool output. */
async function answer(caller: ApiCaller, tool: string, e: EndpointDoc, args: ToolArgs, read: () => Promise<ReadResult<unknown>>, numbers?: number): Promise<ToolResult> {
  if (e.keyOnly && caller.kind === "anonymous") return text(NEEDS_KEY, true);
  const refused = await admit(caller, numbers);
  if (refused) return text(refused, true);
  let r: ReadResult<unknown>;
  try {
    r = await read();
  } catch (err) {
    console.error("[mcp] read failed", err instanceof Error ? err.message : err);
    // A many-case call was charged before the read, so a read that failed gives it back.
    if (caller.kind === "key" && numbers) countCall(caller.account, caller.keyId, new Date(), -numbers);
    return text("Something went wrong reading PERM Tracker's records. Try again shortly.", true);
  }
  if (r.ok || r.status === 404) {
    if (numbers === undefined) {
      if (caller.kind === "key") countCall(caller.account, caller.keyId);
      else countCall(ANONYMOUS_ACCOUNT, "mcp");
    } else if (r.ok) {
      // A key was charged when the call was let in; a number our records couldn't be read for is given back.
      const { counted } = r.data as CaseBatch;
      if (caller.kind === "anonymous") countCall(ANONYMOUS_ACCOUNT, "mcp", new Date(), counted);
      else if (numbers > counted) countCall(caller.account, caller.keyId, new Date(), counted - numbers);
    }
    countToolCall("mcp", tool, !r.ok);
  }
  if (!r.ok) {
    // A many-case read that failed as a whole gives its numbers back.
    if (caller.kind === "key" && numbers && r.status !== 404) countCall(caller.account, caller.keyId, new Date(), -numbers);
    const said = r.url ? `${r.message} ${r.url}` : r.message;
    if (r.status !== 404) return text(said, true);
    // "No such record" is an answer, not a failure: the assistant should say so, not retry. It goes out in the
    // same shape as any answer, with `data.found` false, so a client reading typed output gets it too.
    return {
      content: [{ type: "text", text: said }],
      structuredContent: { source: "PERM Tracker", asOf: null, page: r.url ?? "https://permtracker.app/developers", data: { found: false, message: r.message } },
    };
  }
  // Source, date and page first, so an assistant has what it needs to cite. The same object goes out as text
  // (every client reads that) and as structured content (for clients that take typed output).
  const payload = { source: r.meta.source, asOf: r.meta.asOf, page: r.meta.url, data: (r.data ?? {}) as Record<string, unknown> };
  // The answer goes out whatever its shape. One that misses the shape we publish is our fault to hear about.
  const fits = e.response.schema.safeParse(r.data);
  if (!fits.success) {
    logShapeMiss(toolName(e.id), fits.error.issues.slice(0, 3).map((i) => i.path.join(".") || "(the answer itself)").join(", "));
  }
  const short = compact(e.id, payload.data);
  const sent = short.cuts.length || short.slimmed
    ? { ...payload, shortened: shortenedWords(short.cuts, wholeAt(e, args), short.slimmed), data: short.data }
    : { ...payload, data: short.data };
  return { content: [{ type: "text", text: JSON.stringify(sent) }], structuredContent: sent };
}

/** The same read at /v1, which answers it whole. */
function wholeAt(e: EndpointDoc, args: ToolArgs): string {
  const rest = new URLSearchParams();
  let path = e.path;
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined || v === "") continue;
    if (path.includes(`{${k}}`)) path = path.replace(`{${k}}`, encodeURIComponent(String(v)));
    else rest.set(k, String(v));
  }
  return `${SITE_URL}/v1${path}${rest.size ? `?${rest}` : ""}`;
}

const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const str = (v: string | number | undefined): string | null => (v === undefined || v === "" ? null : String(v));

/**
 * What each tool runs: the same function its /v1 endpoint calls, keyed by the operation's id. A read operation
 * in the registry with no runner here fails `buildMcpServer`, and the tests with it.
 */
const RUNNERS: Record<string, (a: ToolArgs, caller: ApiCaller) => Promise<ReadResult<unknown>>> = {
  getCase: (a) => readCase(String(a.caseNumber ?? "")),
  getCases: (a) => readCaseList(a.caseNumbers),
  findCases: (a) =>
    findCases({
      employer: str(a.employer),
      job: str(a.job),
      firm: str(a.firm),
      filed: str(a.filed),
      from: str(a.from),
      to: str(a.to),
      program: str(a.program),
      state: str(a.state),
      city: str(a.city),
      decidedFrom: str(a.decidedFrom),
      decidedTo: str(a.decidedTo),
      wageMin: str(a.wageMin),
      wageMax: str(a.wageMax),
      sort: str(a.sort),
    }),
  estimateDecision: (a) => readEstimate({ caseNumber: str(a.case), filed: str(a.filed) }),
  getQueue: () => readQueue(),
  getVisaBulletin: (a) => readBulletin(str(a.month)),
  getUscisFilingCharts: () => readUscisFilingCharts(),
  getBorderWaits: (a) => readBorderWaits(str(a.crossing)),
  getAirportWaits: (a) => readAirportWaits(str(a.airport), str(a.weekday)),
  getImmigrationPrograms: (a) => readImmigrationPrograms(str(a.program)),
  getAccountNextCodes: (a) => readNextCodes(str(a.form), str(a.code)),
  getAccountUpdates: (a) => readAccountUpdates({ form: str(a.form), office: str(a.office), center: str(a.center), category: str(a.category), country: str(a.country), code: str(a.code) }),
  getCitizenshipWaits: (a) => readN400Offices({ office: str(a.office), filed: str(a.filed) }),
  searchEmployers: (a) => searchEntities("employer", String(a.q ?? ""), Number(a.limit ?? SEARCH_DEFAULT)),
  getEmployer: (a) => (a.time ? readEntity("employer", String(a.slug ?? ""), str(a.time)) : readEntity("employer", String(a.slug ?? ""))),
  searchLawFirms: (a) => searchEntities("attorney", String(a.q ?? ""), Number(a.limit ?? SEARCH_DEFAULT)),
  getLawFirm: (a) => readEntity("attorney", String(a.slug ?? "")),
  searchOccupations: (a) => searchEntities("occupation", String(a.q ?? ""), Number(a.limit ?? SEARCH_DEFAULT)),
  getOccupation: (a) => readEntity("occupation", String(a.slug ?? "")),
  lookupEmployer: (a) => lookupEmployer(String(a.name ?? "")),
  lookupSoc: (a) => lookupSoc(String(a.q ?? "")),
  lookupAnswer: (a) => lookupAnswer(String(a.q ?? "")),
  lookupUscisForm: (a) => readUscisForm(String(a.step ?? "")),
  getReceiptBlocks: (a) => readReceiptBlocks(str(a.form), str(a.near)),
  getReceiptBlock: (a) => readReceiptBlock(String(a.block ?? ""), str(a.form)),
  getReceiptMonths: (a) => readReceiptMonths(str(a.form)),
  getUscisPetitions: () => readUscisI140(),
  getUscisRelatives: () => readUscisI130(),
  getUscisAsylum: () => readUscisAsylum(),
  getUscisAdjustments: () => readUscisI485(),
  listConsulates: () => readConsulates(),
  getConsulate: (a) => readConsulate(String(a.slug ?? "")),
  listCourts: () => readCourts(),
  getCourt: (a) => readCourt(String(a.slug ?? "")),
  listJudges: (a) => readJudges(str(a.court)),
  getJudge: (a) => readJudge(String(a.slug ?? "")),
  getUscisStepTimes: (a) => readStepTimes({ form: str(a.form), office: str(a.office) }),
  getLcaWages: (a) => readLcaWages({ soc: str(a.soc), state: str(a.state), fiscalYear: str(a.fiscalYear), employer: str(a.employer) }),
  getWageLevels: (a) => readWageLevels({ soc: str(a.soc), state: str(a.state), area: str(a.area) }),
  getUscisMonthSoFar: (a) => readUscisMonthSoFar(str(a.form)),
  getUscisDecisions: (a) => readUscisDecisions(str(a.form), str(a.time)),
  getUscisPremium: (a) => readUscisPremium(str(a.form)),
  calculateDate: (a) => readDateCalculation(String(a.calculation ?? ""), (name) => str(a[name]) ?? ""),
  searchGroups: (a) => findGroups(String(a.kind ?? ""), String(a.q ?? ""), Number(a.limit ?? SEARCH_DEFAULT)),
  getGroup: (a) => readGroup(String(a.kind ?? ""), String(a.slug ?? "")),
  getSixYearLimit: (a) => readH1bLimit({ start: str(a.start), daysOutside: str(a.daysOutside), permFiled: str(a.permFiled) }),
  getUscisRfeRates: (a) => readUscisRfeRates(str(a.visa), str(a.time)),
  getUscisQuarterlyFigures: (a) => readUscisQuarterlyFigures(str(a.family)),
  getUscisProcessingTimes: (a) => readUscisProcessingTimes({ form: str(a.form), office: str(a.office), visa: str(a.visa), zip: str(a.zip), state: str(a.state) }),
  listRecordLists: () => readRecordLists(),
  searchRecords: (a, caller) =>
    searchRecordList(
      String(a.list ?? ""),
      new URLSearchParams(["filters", "by", "sort", "q", "page"].flatMap((k) => (str(a[k]) === null ? [] : [[k, str(a[k])!]]))),
      caller.kind === "key" ? caller.account : null,
    ),
  // `answer` has already refused a caller with no key, or a sandbox one.
  getReceiptStatus: async (a, caller) =>
    caller.kind === "key" ? lookUpReceipt(caller, a.receipt) : { ok: false, status: 403, code: "missing_scope", message: NEEDS_KEY },
  getTimelines: (a) => readTimelines({ office: str(a.office), consulate: str(a.consulate), center: str(a.center), view: str(a.view), basis: str(a.basis), step: str(a.step), time: str(a.time), countedBy: str(a.countedBy) }),
  getAccuracy: () => readAccuracy(),
};

/** Results a search tool returns when the assistant names no limit: enough to choose from, small enough to read. */
const SEARCH_DEFAULT = 10;

/** A tool's inputs: its operations' parameters, by the same names and limits. */
function inputSchema(params: readonly ParamDoc[]) {
  const shape: Record<string, z.ZodType> = {};
  for (const p of params) {
    let field: z.ZodType;
    if (p.enum) {
      field = z.enum(p.enum as [string, ...string[]]);
    } else if (p.type === "integer") {
      let n = z.number().int();
      if (p.minimum !== undefined) n = n.min(p.minimum);
      if (p.maximum !== undefined) n = n.max(p.maximum);
      field = n;
    } else {
      // Length only: a malformed date or number is answered by the read itself, in a sentence that says what
      // to send, which helps an assistant more than a pattern mismatch.
      let t = z.string().max(p.maxLength ?? (p.format === "date" ? 10 : p.format === "month" ? 7 : 120));
      if (p.minLength !== undefined) t = t.min(p.minLength);
      field = t;
    }
    field = field.describe(p.name === "limit" ? `Results to return. ${SEARCH_DEFAULT} when left out.` : p.description);
    shape[p.name] = p.required ? field : field.optional();
  }
  return z.object(shape);
}

/**
 * What a tool answers: where it came from first, so an assistant has what it needs to cite, then the data. The data's
 * own shape is named, by the schema the OpenAPI document publishes in full: written out here, 34 of them made the tool
 * list 160 KB. What the first three hold is said once, in the server's instructions. Every answer carries all four; a
 * `required` line saying so on each tool would take the list past its size limit with the sign-in and title lines on.
 *
 * IT DESCRIBES, IT NEVER REFUSES. The server checks a tool's output with this object's `validate`, and a schema
 * that refused would turn a real answer into a failed call the day a read gains a variant. So `validate` passes
 * everything, and `answer` logs any answer that misses its operation's schema (`logShapeMiss`).
 */
function outputSchema(ops: readonly EndpointDoc[]): StandardSchemaWithJSON {
  const shapes = [...new Set(ops.map((e) => e.response.schemaName))].join(", ");
  const json = {
    type: "object",
    properties: {
      source: { type: "string" },
      asOf: { type: ["string", "null"] },
      page: { type: "string" },
      data: { type: "object", description: `${shapes} in /v1/openapi.json, or found: false.` },
    },
  };
  return {
    "~standard": {
      version: 1,
      vendor: "permtracker",
      validate: (value: unknown) => ({ value }),
      jsonSchema: { input: () => json, output: () => json },
    },
  };
}

/** What each tool says of signing in, while an app can: an account alone, or anyone and an account too. */
const SIGNED_IN = { type: "oauth2", scopes: [SCOPE] };
const securitySchemes = (accountOnly: boolean) => (accountOnly ? [SIGNED_IN] : [{ type: "noauth" }, SIGNED_IN]);

/**
 * A tool's input schema without its `$schema` line, which says the draft a schema is read as anyway. Said on every
 * tool, it would take the list past its size limit once each also says what it needs of a sign-in.
 */
function unlabelled(schema: ReturnType<typeof inputSchema>): StandardSchemaWithJSON {
  const standard = schema["~standard"];
  const input: typeof standard.jsonSchema.input = (options) => {
    const json = standard.jsonSchema.input(options);
    delete json.$schema;
    return json;
  };
  return { "~standard": { ...standard, jsonSchema: { ...standard.jsonSchema, input } } };
}

/** `signIn`: apps may sign in (src/lib/connector/open.ts), so the tools say which of them need it. */
export function buildMcpServer(caller: ApiCaller, signIn = false): McpServer {
  const server = new McpServer(
    { name: "permtracker", title: "PERM Tracker", version: API_VERSION, websiteUrl: "https://permtracker.app/developers" },
    {
      instructions:
        "Federal records on U.S. immigration, most of them employment-based: PERM labor certification, prevailing " +
        "wage requests, H-1B LCAs, DOL processing times, the State Department visa bulletin and consulates' " +
        "interview lines, and USCIS's I-140 and I-485 figures. Also PERM Tracker's own figures: the approval shares " +
        "in its sample of USCIS receipt numbers (estimates with a margin) and the step times it watched, the " +
        "timelines people reported (self-reported, family-based ones apart), and how close its estimates land. " +
        "Also dates and deadlines worked out from a person's own dates (not legal advice). " +
        "Every answer names its source, the day it's true for (asOf) and the page that shows it. Estimates are labelled as estimates and make no " +
        "promise. One employer's, law firm's or occupation's record is held by a slug, which a search by name returns.",
      // Every tool takes a few short strings, so a call's arguments never hold
      // more than a handful of keys. Without a cap a 256 KB body of one big
      // array can exhaust memory during validation (GHSA-46jr-4wx8-v453).
      maxToolInputElements: 100,
    },
  );

  for (const tool of ASSISTANT_TOOLS) {
    const ops = Object.keys(tool.ops).map((id) => {
      const e = TOOL_ENDPOINTS.find((x) => x.id === id);
      if (!e || !RUNNERS[id]) throw new Error(`mcp: the read operation ${id} has no ${e ? "runner" : "endpoint"}`);
      return e;
    });
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: `${(signIn && tool.signInDescription) || tool.description} Example: ${JSON.stringify(tool.example)}.`,
        inputSchema: signIn ? unlabelled(inputSchema(toolParams(tool, ops))) : inputSchema(toolParams(tool, ops)),
        outputSchema: outputSchema(ops),
        // The title twice: the protocol's own field, and the hint the app directories read.
        annotations: { ...readOnly, title: tool.title },
        ...(signIn ? { _meta: { securitySchemes: securitySchemes(tool.signInDescription !== undefined) } } : {}),
      },
      async (given) => {
        const { id, args } = operationOf(tool, given as ToolArgs);
        const e = ops.find((x) => x.id === id)!;
        // A tool that answers several operations can't mark what only one of them needs, so the call is told.
        const missing = (e.params ?? []).filter((p) => p.required && !p.apiOnly && !str(args[p.name])).map((p) => p.name);
        // A case is asked for one number or several, so a call with neither is told both names.
        if (missing.includes("caseNumber")) return text("Send caseNumber for one case, or caseNumbers for several.", true);
        if (missing.length > 0) return text(`This call needs ${missing.join(" and ")} too.`, true);
        const sent = id === "getCases" ? caseNumbersIn(args.caseNumbers) : null;
        // A list past the cap is turned away here, so it never touches the caller's quota.
        const refusal = sent && listRefusal(sent);
        if (refusal) return text(refusal, true);
        const numbers = sent ? askedNumbers(sent).refs.length : undefined;
        return answer(caller, tool.name, e, args, () => RUNNERS[id]!(args, caller), numbers);
      },
    );
  }

  return server;
}
