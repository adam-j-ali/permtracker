/**
 * The API's description: ONE REGISTRY, read by everything that describes or
 * serves the API.
 *
 *   /v1/openapi.json   the OpenAPI 3.1 document, built from it
 *   /mcp               one assistant tool per read operation, same name and inputs
 *   /developers        the endpoint list, the error list and the examples
 *   /v1                the index
 *   the SDKs' tests    one method per operation
 *
 * A test holds every path here to a route file under src/app/v1 and every
 * route file to a path here, every example to its schema, and every tool to
 * its operation. Add an endpoint by adding it here first.
 *
 * Pure: no server-only import. Answers' shapes live in ./schemas.ts and the
 * error codes in ./errors.ts.
 */
import { catalogueMeta, recordCatalogue } from "./recordCatalogue";
import { QUARTERLY_FAMILIES } from "./quarterlyFamilies";
import { z } from "zod";

import { COUNTED_CASES } from "@/lib/uscisMonthPace";
import { API_PLANS } from "@convex/lib/apiPlans";
import { USCIS_GROUPS } from "@convex/lib/uscisWatch";
import {
  BLOCK_NEWS_KINDS,
  WEBHOOK_EVENT_LABELS,
  WEBHOOK_EVENTS,
  WEBHOOK_PAYLOAD_VERSION,
  WEBHOOK_PING_MESSAGE,
  WEBHOOK_PING_TYPE,
  type WebhookEvent,
} from "@convex/lib/webhookSign";
import { FLAG_PROGRAMS } from "@/lib/flagCaseNumber";
import { FINDER_PROGRAMS } from "@/lib/caseFinder";
import { FINDER_SORTS } from "@/lib/finderQuery";

import { API_BASE, DEVELOPERS_URL, MCP_URL } from "./addresses";
import { CASE_BATCH_MAX, CaseBatchBody, CaseBatchSchema, batchEntries } from "./caseBatchShape";
import { HEARINGS_MAX_LENGTH } from "./checkCalculations";
import { DATE_CALCULATIONS, DATE_CALCULATION_NAMES, TRIPS_MAX_LENGTH } from "./dateCalculations";
import type { PersonalCalculation } from "./personalDates";
import { STEP_MAX } from "./formReads";
import { API_CHANGES } from "./changes";
import { errorAnchor, errorsWithStatus } from "./errors";
import {
  AccuracySchema,
  ConsulateSchema,
  ConsulatesSchema,
  CourtSchema,
  CourtsSchema,
  JudgeSchema,
  JudgesSchema,
  ReceiptBlockSchema,
  ReceiptBlocksSchema,
  ReceiptMonthsSchema,
  ReceiptStatusSchema,
  StepTimesSchema,
  RecordListsSchema,
  RecordSearchSchema,
  TimelinesSchema,
  UscisFilingChartsSchema,
  BorderWaitsSchema,
  AirportWaitsSchema,
  NextCodesSchema,
  AccountUpdatesSchema,
  ImmigrationProgramsSchema,
  N400OfficesSchema,
  UscisAsylumSchema,
  UscisI130Schema,
  UscisI140Schema,
  UscisI485Schema,
  UscisDecisionsSchema,
  UscisMonthSoFarSchema,
  H1bLimitSchema,
  DateAnswerSchema,
  GroupSchema,
  GroupSearchSchema,
  UscisPremiumSchema,
  UscisProcessingTimesSchema,
  LcaWagesSchema,
  WageLevelsSchema,
  UscisRfeRatesSchema,
  UscisQuarterlyFiguresSchema,
} from "./figureSchemas";
import { receiptLookupOpen } from "./receiptLookupOpen";
import { SAMPLE_RECEIPT_META, SAMPLE_RECEIPT_STATUS } from "./receiptStatusWords";
import { SANDBOX_SOURCE, sandboxAnswer, sandboxDates, sandboxCase } from "./sandbox";
import { EXAMPLE_RECEIPT } from "@/lib/uscis/exampleReceipts";
import {
  CaseSchema,
  CaseSearchSchema,
  DoneSchema,
  EmployerLookupSchema,
  EntitySchema,
  EntitySearchSchema,
  AnswerLookupSchema,
  UscisFormStepSchema,
  EstimateSchema,
  ExportSchema,
  HealthSchema,
  MeSchema,
  MetaSchema,
  ProblemSchema,
  QueueSchema,
  SocLookupSchema,
  VisaBulletinSchema,
  WebhookCreatedSchema,
  WebhookDeliveriesSchema,
  WebhookListSchema,
  WebhookQueuedSchema,
  WebhookRotatedSchema,
} from "./schemas";
import { SAMPLE_DELIVERIES, SAMPLE_ENDPOINT_ID, SAMPLE_QUEUED, SAMPLE_ROTATED } from "./webhookSamples";
import { DELIVERIES_PER_PAGE } from "@convex/lib/webhookSign";
import { ASSISTANT_TOOLS, toolFor } from "./mcpTools";

/** The description's own version: the change log's newest. Additions raise the middle number; nothing is removed inside version 1. */
export const API_VERSION = API_CHANGES[0]!.version;

export { API_BASE, DEVELOPERS_URL, MCP_URL };

const USCIS_TAG =
  "USCIS's own I-140 and I-485 figures, and PERM Tracker's sample of USCIS receipt numbers: the share approved by receipt block and by month, each with its margin, every case checked in a block (IOE or service center numbers) by status, and how long each step takes. Counts and shares only: no receipt number is ever sent.";
const RECEIPT_TAG = "One receipt number can be looked up on its own, sent in the request's body and never repeated in the answer.";

/** The groups the endpoints are listed under, in the order the docs show them. */
export const TAGS = [
  { name: "Cases", description: "One DOL case by its number, or cases found from what you know about them. PERM, prevailing wage, H-1B LCA, H-2A, H-2B and CW-1." },
  { name: "Timing", description: "DOL's processing times, the pending PERM queue by filing month, and an estimate of when a pending PERM case is likely to be decided." },
  { name: "Visa bulletin", description: "The State Department's monthly visa bulletin charts, as printed, back to June 2005." },
  { name: "Employers, law firms and occupations", description: "Each one's PERM record from DOL's published files, and its cases pending at DOL now. Search by name, then get one by its slug." },
  { name: "USCIS", description: receiptLookupOpen() ? `${USCIS_TAG} ${RECEIPT_TAG}` : USCIS_TAG },
  { name: "Consulates", description: "Each consulate's immigrant visa interview line, from the State Department's IV Scheduling Status Tool, and the immigrant visas it issued each month." },
  { name: "Immigration courts", description: "Each immigration court's and judge's figures from the Justice Department's EOIR case file: cases waiting, decisions and how they ended. Counts and shares only, never a case." },
  { name: "Reported timelines", description: "How long each step took for people who reported their own cases, merged across sources and counted once each. Also who's still waiting. Self-reported, and counts only." },
  { name: "Records", description: "Every list of records the site's search holds, as rows or as counts grouped by up to four fields: the same lists, fields and orders as the search page." },
  { name: "Accuracy", description: "How close PERM Tracker's own estimates land, graded against what DOL and the State Department actually did." },
  { name: "Lookups", description: "Two lookups that need no key, under shared limits: a printed employer name to its page, and a job title to its SOC codes." },
  { name: "Exports", description: "A search's whole answer, past one page, as CSV or JSON. Needs the export scope." },
  { name: "Webhooks", description: "Signed deliveries when a watched case changes status, DOL moves an employer's cases, a visa bulletin is published or the queue moves. The watches list also carries your USCIS receipt alerts and receipt block follows, which go by email to your account's own address once you confirm, and to your endpoints that ask for receipt.status_changed or receipt_block.updated. Needs the webhooks scope." },
  { name: "Account", description: "Your key's plan and usage, and whether the API is up." },
] as const;

export type TagName = (typeof TAGS)[number]["name"];

export interface ParamDoc {
  name: string;
  /** body: a field of a POST's JSON, listed so an assistant tool can take it. The document describes it as the body. */
  in: "path" | "query" | "body";
  required: boolean;
  description: string;
  /** A value that works, shown in the docs and sent as the OpenAPI example. */
  example: string | number;
  /** string unless said. */
  type?: "string" | "integer";
  /** The only values it takes. */
  enum?: readonly string[];
  /** date: YYYY-MM-DD. month: YYYY-MM. */
  format?: "date" | "month";
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  default?: string | number;
  /** Not offered on the assistant tool (it needs a scope a tool call can't hold). */
  apiOnly?: boolean;
}

export interface EndpointDoc {
  /** The operationId: camelCase, unique, and never renamed. The assistant tool and the SDK methods take their names from it. */
  id: string;
  tag: TagName;
  path: string;
  /** GET unless said; one path can carry several methods, each its own entry. */
  method?: "GET" | "POST" | "DELETE";
  /** What it does, in a few words. */
  summary: string;
  /** Everything a caller needs to know to use it. */
  description: string;
  /** One example call, path and query only. */
  example: string;
  params?: ParamDoc[];
  /** Whether the call counts against the plan's allowance. */
  counted: boolean;
  /** Answered without a key, under shared limits (the browser extension's lookup). */
  keyless?: boolean;
  /** At /mcp too, only with a key: every other tool also answers without one. */
  keyOnly?: boolean;
  /** The scope a key needs beyond reading public records. */
  scope?: "export" | "live_lookup" | "webhooks";
  /** Its route gives a sandbox key its own answer rather than the shared samples. */
  sandboxOwn?: boolean;
  /** How the call is counted, when it isn't "one call". */
  countedAs?: string;
  /** A POST's JSON body. */
  body?: { description: string; schema: z.ZodType; example: Record<string, unknown> };
  /** The answer's `data`: its schema, and an example that the tests hold to the schema. */
  response: { schema: z.ZodType; schemaName: string; example: unknown; meta?: { source: string; asOf: string | null; url: string } };
  /** Offered at /mcp as an assistant tool, under this title. Reads of public records only. */
  tool?: { title: string };
}

/** `getCase` to `get_case`: an operation's name in the snake case assistants and logs use. */
export function toolName(id: string): string {
  return id.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

/** How an assistant asks for an operation: "the get_wages tool", with the argument that picks it when several share it. */
export function toolCallWords(id: string): string {
  const t = toolFor(id)!;
  const picked = Object.entries(t.pickedBy).map(([k, v]) => `${k}: ${v}`).join(", ");
  return `the ${t.name} tool${picked ? ` (${picked})` : ""}`;
}

/** A sandbox key's answer for a path, as the docs' example of that endpoint's answer. */
function sample(pathAndQuery: string, params: Record<string, string> = {}): { example: unknown; meta: { source: string; asOf: string | null; url: string } } {
  const r = sandboxAnswer(new URL(`https://permtracker.app/v1${pathAndQuery}`), params);
  if (!r.ok) throw new Error(`openapi: the sandbox has no sample for ${pathAndQuery}`);
  return { example: r.data, meta: r.meta };
}

const CSPA_SAMPLE = { birthDate: "2006-03-10", category: "EB2", country: "india", priorityDate: "2014-05-01", petitionFiled: "2015-02-01", petitionApproved: "2015-08-01", childFiled: "no" };
const ASYLUM_SAMPLE = { filed: "2026-06-01" };
const PRESENCE_SAMPLE = { cameIn: "dated", from: "2025-03-02", left: "no", noneOfThese: "yes" };
const JOB_SAMPLE = { stage: "i140-approved", i140Approved: "180-plus", withdrawn: "no", i485: "none", status: "h1b", reason: "laid-off", newJob: "none-yet" };

/** A POST calculation's body and the sandbox's answer to its sample. */
function personal(calculation: PersonalCalculation, sample: Record<string, string>, description: string) {
  const r = sandboxDates(calculation, (name) => sample[name] ?? "");
  if (!r.ok) throw new Error(`openapi: the sandbox has no sample for ${calculation}`);
  const schema = z.object(Object.fromEntries(DATE_CALCULATIONS[calculation].takes.map((name) => [name, z.string().optional()])));
  return {
    tag: "Timing" as const,
    path: `/dates/${calculation}`,
    method: "POST" as const,
    example: `/dates/${calculation}`,
    counted: true,
    sandboxOwn: true,
    body: { description, schema, example: sample },
    response: { schema: DateAnswerSchema, schemaName: "DateAnswer", example: r.data, meta: r.meta },
  };
}

/** The batch's example: a pending case, the same number again, and a number the sandbox doesn't hold. */
const BATCH_SAMPLE = ["G-100-26000-000101", "G-100-26000-000101", "G-100-26000-000999"];
const batchSample = {
  cases: batchEntries(
    BATCH_SAMPLE.map((n) => ({ asked: n, ref: { caseNumber: n, program: "perm" as const }, refusal: null })),
    new Map(BATCH_SAMPLE.map((n) => [n, sandboxCase(n)])),
  ),
  counted: 0,
};

const NAME_Q: ParamDoc = { name: "q", in: "query", required: true, description: "2 to 120 characters of the name.", example: "acme", minLength: 2, maxLength: 120 };
const LIMIT: ParamDoc = { name: "limit", in: "query", required: false, description: "Results to return, 1 to 100.", example: 25, type: "integer", minimum: 1, maximum: 100, default: 25 };
const SLUG = (example: string): ParamDoc => ({ name: "slug", in: "path", required: true, description: "The name in its page's address, as search returns it.", example, maxLength: 120 });

const TIME: ParamDoc = {
  name: "time",
  in: "query",
  required: false,
  description: "Adds period: the figures for those months, counted by whole months. 1, 2, 3, 6 or 12 for the last so many months held, a month (2026-11), two days (2026-07-01..2026-09-30) or all.",
  example: "3",
  maxLength: 30,
};

const FORM: ParamDoc = { name: "form", in: "query", required: false, description: "A USCIS form, like I-485, I-765 or I-130. I-485 when left out.", example: "I-485", minLength: 4, maxLength: 12 };

const ENDPOINT_ID: ParamDoc = { name: "id", in: "path", required: true, description: "The endpoint's id, from the list of webhooks.", example: SAMPLE_ENDPOINT_ID, maxLength: 64 };
const SENDS_AN_HOUR = "An account may ask for 20 test events, resends and new secrets an hour, from Settings and the API together.";

/** The watches list as the API answers it (convex/webhooks.ts apiList), a receipt number USCIS hasn't issued. */
const WATCH_LIST_EXAMPLE = {
  endpoints: [
    {
      id: "jd7abc123def456ghi789",
      url: "https://example.com/hooks/perm",
      events: ["case.status_changed"],
      secretHint: "9f2c",
      previousSecretUntil: null,
      createdAt: 1764000000000,
      pausedAt: null,
      pauseReason: null,
      lastDeliveryAt: null,
      lastStatusCode: null,
    },
  ],
  watches: [{ id: "jh7abc123def456ghi789", kind: "case", target: "G-100-26045-123456", createdAt: 1764000000000, lastSeenStatus: "Analyst Review" }],
  events: [...WEBHOOK_EVENTS],
  receipts: [{ id: "k57abc123def456ghi789", receipt: EXAMPLE_RECEIPT, state: "on", status: "Case Was Received", checkedAt: 1764000000000, notFound: false }],
  blocks: [{ id: "k97abc123def456ghi789", block: "IOE00001", form: "I-485", state: "pending" }],
};

/* ------------------------------------------------------------------ */
/* What each webhook event delivers                                    */
/* ------------------------------------------------------------------ */

const PAGE = z.string().describe("The page on permtracker.app that shows it.");
const OBSERVED_ON = z.string().describe("The Eastern day we saw it, YYYY-MM-DD.");
const BLOCK_COUNTS = z
  .object({
    total: z.number().int().describe("Cases checked."),
    approved: z.number().int().describe("Of them, approved."),
    denied: z.number().int().describe("Of them, denied."),
    rfe: z.number().int().describe("Of them, with an evidence request open."),
    waiting: z.number().int().describe("Of them, still waiting."),
  })
  .describe("The block's cases now: the followed form's, or every form's.");

/**
 * Each event's `data`, with an example, for the document's webhooks section (convex/webhookSweeps.ts and
 * convex/lib/alertWebhooks.ts build them). Keyed by every event, so a new one can't go undescribed.
 */
const WEBHOOK_DATA: Record<WebhookEvent, { description: string; schema: z.ZodType; example: Record<string, unknown> }> = {
  "case.status_changed": {
    description: "DOL's status changed for a case number one of your watches names (POST /watches with caseNumber).",
    schema: z.object({
      caseNumber: z.string().describe("The case number as DOL prints it."),
      program: z.string().describe(`The DOL program it belongs to: ${FLAG_PROGRAMS.join(", ")}.`),
      from: z.string().describe("The status before, in DOL's words."),
      to: z.string().describe("The status now, in DOL's words."),
      isFinal: z.boolean().describe("True when the new status ends the case."),
      observedOn: OBSERVED_ON,
      url: PAGE,
    }),
    example: {
      caseNumber: "G-100-26045-123456",
      program: "perm",
      from: "ANALYST REVIEW",
      to: "CERTIFIED",
      isFinal: true,
      observedOn: "2026-10-09",
      url: "https://permtracker.app/perm-case-status?case=G-100-26045-123456",
    },
  },
  "employer.moved": {
    description: "DOL moved a watched employer's cases as a group, on hold, off hold or decided (POST /watches with employer).",
    schema: z.object({
      employer: z.object({ slug: z.string(), name: z.string(), url: PAGE }).describe("The employer, as its page names it."),
      date: z.string().describe("The day the move was recorded, YYYY-MM-DD."),
      kind: z.string().nullable().describe("hold-on, hold-off or decided."),
      to: z.string().nullable().describe("The status the cases moved to, in DOL's words."),
      cases: z.number().int().describe("How many of its cases moved."),
      sentence: z.string().describe("The move in one plain sentence."),
    }),
    example: {
      employer: { slug: "acme-corp", name: "ACME CORP", url: "https://permtracker.app/perm-employers/acme-corp" },
      date: "2026-10-09",
      kind: "decided",
      to: "CERTIFIED",
      cases: 41,
      sentence: "DOL certified 41 of its cases",
    },
  },
  "bulletin.published": {
    description: "The State Department published a new month's visa bulletin. No watch needed.",
    schema: z.object({ month: z.string().describe("The bulletin's month, YYYY-MM."), url: PAGE }),
    example: { month: "2026-12", url: "https://permtracker.app/visa-bulletin/2026-12" },
  },
  "queue.moved": {
    description: "DOL's PERM analyst review reached a new filing month. No watch needed.",
    schema: z.object({
      queue: z.string().describe("Which queue moved."),
      from: z.string().describe("The month it was working on, YYYY-MM."),
      to: z.string().describe("The month it's working on now, YYYY-MM."),
      asOf: z.string().describe("The day DOL's processing times are as of, YYYY-MM-DD."),
      url: PAGE,
    }),
    example: { queue: "PERM analyst review", from: "2025-12", to: "2026-01", asOf: "2026-10-08", url: "https://permtracker.app/perm-queue" },
  },
  "processing_times.updated": {
    description: "DOL republished its processing times. No watch needed.",
    schema: z.object({
      permAsOf: z.string().describe("The day DOL's PERM times are as of, YYYY-MM-DD."),
      pwdAsOf: z.string().nullable().describe("The day its prevailing wage times are as of, when given."),
      analystReviewMonth: z.string().nullable().describe("The filing month PERM analyst review is working on, YYYY-MM, when given."),
      url: PAGE,
    }),
    example: { permAsOf: "2026-10-08", pwdAsOf: "2026-10-08", analystReviewMonth: "2026-01", url: "https://permtracker.app/perm-queue#wait" },
  },
  "receipt.status_changed": {
    description:
      "USCIS changed the status of a receipt your account gets alerts for: a receipt alert (POST /watches with receipt) confirmed from the email we sent your account's address. Every move after the first status we find, the email's alert or not. The body carries the receipt and USCIS's words, never an email address.",
    schema: z.object({
      receipt: z.string().describe("The receipt number."),
      form: z.string().nullable().describe("The form USCIS names for it, like I-485, when it names one."),
      from: z.string().describe("The status before, in USCIS's words."),
      to: z.string().describe("The status now, in USCIS's words."),
      group: z.enum(USCIS_GROUPS.filter((g) => g !== "none") as [string, ...string[]]).describe("What the new status amounts to."),
      isFinal: z.boolean().describe("True when the new status ends the filing."),
      observedOn: OBSERVED_ON,
      url: PAGE,
    }),
    example: {
      receipt: EXAMPLE_RECEIPT,
      form: "I-485",
      from: "Case Was Received",
      to: "Case Was Approved",
      group: "approved",
      isFinal: true,
      observedOn: "2026-11-26",
      url: `https://permtracker.app/uscis-case-status?receipt=${EXAMPLE_RECEIPT}`,
    },
  },
  "receipt_block.updated": {
    description:
      "A receipt block your account follows has news: a block follow (POST /watches with block) confirmed from the email we sent your account's address. Each piece of news once, the same the email tells. The body carries the block and the news in words, never an email address.",
    schema: z.object({
      block: z.string().describe("The receipt block."),
      form: z.string().nullable().describe("The form followed, or null for every form's cases."),
      news: z
        .array(z.enum(BLOCK_NEWS_KINDS))
        .describe("What's new: every_checked (the block's last number has been checked), approved_past_25, _50 or _75 (the approved share passed it), weekly_summary (a Monday's sum of the week)."),
      headline: z.string().describe("The news in a few words, the email's subject."),
      lines: z.array(z.string()).describe("The news in plain sentences."),
      counts: BLOCK_COUNTS.nullable(),
      observedOn: OBSERVED_ON,
      url: PAGE,
    }),
    example: {
      block: "IOE00000",
      form: "I-765",
      news: ["approved_past_50"],
      headline: "IOE00000 passed 50% approved",
      lines: ["55% of the block's I-765 cases are approved now (55 of 100), past 50%."],
      counts: { total: 100, approved: 55, denied: 0, rfe: 0, waiting: 45 },
      observedOn: "2026-11-26",
      url: "https://permtracker.app/uscis-receipt-blocks/IOE00000#form=I-765",
    },
  },
};

/** "receipt.status_changed" to "receiptStatusChangedEvent": an event's operation id. */
const eventOperationId = (type: string) => `${type.replace(/[._]([a-z])/g, (_, c: string) => c.toUpperCase())}Event`;

const SIGNATURE_HEADERS = [
  { name: "webhook-id", description: "msg_ and the event's id: the same on every retry, so a delivery handled once can be skipped.", example: "msg_jd7abc123" },
  { name: "webhook-timestamp", description: "When this attempt was sent, in seconds since 1970. Refuse one more than five minutes off.", example: "1791561600" },
  {
    name: "webhook-signature",
    description: "v1, and the base64 HMAC-SHA256 of id.timestamp.body keyed by your secret without its whsec_ prefix (base64-decoded): Standard Webhooks. For 24 hours after a rotation it holds two of these, space-separated: the new secret's and the old one's.",
    example: "v1,K5oZfzN95Z9UVu1EsfQmfVNQhnkZ2pj9o9NDN/H/pI4=",
  },
];

/** The test Settings sends to one endpoint (convex/webhooks.ts sendTest): no endpoint asks for it, and any can get it. */
const WEBHOOK_PING = {
  summary: "A test event you asked for",
  description:
    "A test from the Send test button in Settings or POST /webhooks/{id}/test, to that one endpoint. No endpoint asks for it and any endpoint can get it, so a handler that reads type should answer it with a 2xx.",
  schema: z.object({ message: z.string().describe("A line saying it's a test.") }),
  example: { message: WEBHOOK_PING_MESSAGE },
};

/**
 * The document's webhooks section: what we POST to an endpoint for each event it asks for, then the test event any
 * endpoint can get.
 */
function webhookOperations(): Record<string, unknown> {
  const events = [
    ...WEBHOOK_EVENTS.map((type) => ({
      type,
      summary: WEBHOOK_EVENT_LABELS[type],
      ...WEBHOOK_DATA[type],
      sentTo: `each of your endpoints that asks for ${type}`,
    })),
    { type: WEBHOOK_PING_TYPE, ...WEBHOOK_PING, sentTo: "the endpoint you tested" },
  ];
  return Object.fromEntries(
    events.map((d) => {
      const type = d.type;
      const envelope = z.object({
        type: z.literal(type).describe("The event."),
        version: z.literal(WEBHOOK_PAYLOAD_VERSION).describe("The body's version. A change to an event's fields raises it."),
        timestamp: z.string().describe("When the event happened, as an ISO time."),
        data: d.schema,
      });
      const post = {
        operationId: eventOperationId(type),
        tags: ["Webhooks"],
        summary: d.summary,
        description: `${d.description}\n\nSent to ${d.sentTo}, as a signed POST.`,
        security: [],
        parameters: SIGNATURE_HEADERS.map((h) => ({ in: "header", required: true, schema: { type: "string" }, ...h })),
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: jsonSchema(envelope),
              example: { type, version: WEBHOOK_PAYLOAD_VERSION, timestamp: "2026-11-26T15:05:00.000Z", data: d.example },
            },
          },
        },
        responses: {
          "200": { description: "Any 2xx within 10 seconds: delivered." },
          "400": { description: "Any other answer, a redirect included, or none in 10 seconds: retried for 24 hours, then the endpoint pauses." },
        },
      };
      return [type, { post }];
    }),
  );
}

const SAMPLE_ENTITY_SEARCH = (segment: string, q: string) => sample(`/${segment}?q=${q}`);
const SAMPLE_ENTITY = (segment: string, slug: string) => sample(`/${segment}/${slug}`, { slug });

/** Every endpoint with a route, one that isn't open yet included. */
export const ALL_ENDPOINTS: readonly EndpointDoc[] = [
  {
    id: "getCase",
    tag: "Cases",
    path: "/cases/{caseNumber}",
    summary: "Get one case by its number",
    description:
      "One case by number: its status, filing date, employer and, once decided, DOL's record. Covers PERM, prevailing wage, H-1B LCA and H-2A, H-2B and CW-1 (applications, job orders and wage requests). A seasonal case adds its workers, work period and worksite, and the job as DOL accepted it. A pending PERM case adds its filing month's place in the queue.",
    example: "/cases/G-100-26045-123456",
    params: [
      {
        name: "caseNumber",
        in: "path",
        required: true,
        description: "As DOL prints it: G-100-... for PERM, P-100-... for a prevailing wage request, I-200-... for an H-1B LCA, H-300-..., H-400-..., JO-A-300-... or C-500-... for the seasonal programs.",
        example: "G-100-26045-123456",
        maxLength: 40,
      },
      {
        name: "live",
        in: "query",
        required: false,
        description:
          "1 to ask DOL now when our records don't hold the number yet. Needs the live_lookup scope. Plus has 200 a day, and every account together 20,000.",
        example: "1",
        enum: ["1"],
        apiOnly: true,
      },
    ],
    counted: true,
    response: { schema: CaseSchema, schemaName: "Case", ...sample("/cases/G-100-26000-000101", { caseNumber: "G-100-26000-000101" }) },
    tool: { title: "Get a case by its number" },
  },
  {
    id: "getCases",
    tag: "Cases",
    path: "/cases/batch",
    method: "POST",
    summary: "Get up to 25 cases by their numbers",
    description:
      `Up to ${CASE_BATCH_MAX} DOL case numbers in one request, any mix of PERM, prevailing wage, H-1B LCA, H-2A, H-2B and CW-1. The answer has one entry for each number, in the order sent: the case exactly as GET /cases/{caseNumber} gives it, or that endpoint's own error for that number, so one bad number doesn't fail the rest. A number sent twice is answered once, and the second entry's repeatOf points to the first. A batch reads our records only and never asks DOL live: for a number we don't hold yet, use GET /cases/{caseNumber}?live=1.`,
    example: "/cases/batch",
    params: [
      { name: "caseNumbers", in: "body", required: true, description: `1 to ${CASE_BATCH_MAX} case numbers, as DOL prints them.`, example: `["G-100-26045-123456", "P-100-26045-123456"]`, maxLength: CASE_BATCH_MAX * 40 },
    ],
    counted: true,
    countedAs:
      "Each different case number counts as one call against the day and the month, and the request as one call against the minute, so 500 cases take 20 requests and 500 calls. With fewer calls left than numbers sent, the whole request is refused and nothing is counted. A number that isn't a case number, or that couldn't be read, isn't counted.",
    sandboxOwn: true,
    body: {
      description: `caseNumbers: 1 to ${CASE_BATCH_MAX} DOL case numbers, and nothing else.`,
      schema: CaseBatchBody,
      example: { caseNumbers: BATCH_SAMPLE },
    },
    response: { schema: CaseBatchSchema, schemaName: "CaseBatch", example: batchSample, meta: { source: SANDBOX_SOURCE, asOf: null, url: "https://permtracker.app/perm-case-status" } },
    tool: { title: "Get a case by its number" },
  },
  {
    id: "findCases",
    tag: "Cases",
    path: "/cases",
    summary: "Find cases without a case number",
    description:
      "Find a case from what you know about it: any of the employer's name, words of the job title and the law firm, with one filing day, a range of days or no date. One of them is enough. Each case comes with its number, status, job and filing day, and the answer says what DOL's record holds for the days read. With no employer fitting in a month or less, it returns the employers that did file in those days under a close spelling.",
    example: "/cases?employer=Acme&from=2026-01-05&to=2026-01-31",
    params: [
      { name: "employer", in: "query", required: false, description: "The employer's name, 2 to 120 characters. Inc, LLC and punctuation don't matter. With dates three months apart or less, any word of the name fits; with no dates or a longer range, the start of the name.", example: "Acme", minLength: 2, maxLength: 120 },
      { name: "job", in: "query", required: false, description: "Words of the job title, up to 80 characters. Alone, with no dates, it reads the newest three months.", example: "controls engineer", maxLength: 80 },
      { name: "firm", in: "query", required: false, description: "The law firm's or agent's name, 2 to 120 characters. DOL names a firm only once it decides a case, so the answer holds decided cases only.", example: "Fragomen", minLength: 2, maxLength: 120 },
      { name: "filed", in: "query", required: false, description: "One filing day, from 2019-10-01 to today. Not with from or to.", example: "2026-01-30", format: "date" },
      { name: "from", in: "query", required: false, description: "The first filing day of a range. Alone, it is that one day.", example: "2026-01-05", format: "date" },
      { name: "to", in: "query", required: false, description: "The last filing day of a range. A range longer than three months needs an employer or a firm.", example: "2026-01-31", format: "date" },
      { name: "program", in: "query", required: false, description: "Which program to search: perm, pwd, lca, seasonal (H-2A, H-2B and CW-1 together) or one seasonal program alone.", example: "perm", enum: [...FINDER_PROGRAMS], default: "perm" },
      { name: "state", in: "query", required: false, description: "The worksite's state, two letters. Enough alone.", example: "TX", maxLength: 2 },
      { name: "city", in: "query", required: false, description: "The worksite's city. It narrows another ask and is never read alone.", example: "Austin", maxLength: 60 },
      { name: "decidedFrom", in: "query", required: false, description: "The first day of a range DOL decided cases in. Alone, it is that one day.", example: "2026-11-02", format: "date" },
      { name: "decidedTo", in: "query", required: false, description: "The last day of a range DOL decided cases in.", example: "2026-11-30", format: "date" },
      { name: "wageMin", in: "query", required: false, description: "The lowest yearly wage, whole dollars.", example: 150000, type: "integer", minimum: 1 },
      { name: "wageMax", in: "query", required: false, description: "The highest yearly wage, whole dollars.", example: 250000, type: "integer", minimum: 1 },
      { name: "sort", in: "query", required: false, description: "The order of the list. Left out, the newest filing first; an ask by decision days alone defaults to the newest decision.", example: "wage-desc", enum: [...FINDER_SORTS] },
    ],
    counted: true,
    response: { schema: CaseSearchSchema, schemaName: "CaseSearch", ...sample("/cases?employer=Example&filed=2026-02-10") },
    tool: { title: "Find cases without a case number" },
  },
  {
    id: "estimateDecision",
    tag: "Timing",
    path: "/estimate",
    summary: "Estimate a decision date",
    description:
      "When a pending PERM case, PERM wage request, or H-2A, H-2B or CW-1 application is likely to be decided, with the range, how it was worked out and its caveats. Send a case number, or a filing date for a PERM case in analyst review. Where past decisions don't support a date, the answer says why in note. It's an estimate from DOL's measured pace and makes no promise: show the caveats with the date.",
    example: "/estimate?filed=2026-02-15",
    params: [
      { name: "case", in: "query", required: false, description: "A PERM case number, a PERM wage request's (P-100-...), or an H-2A, H-2B or CW-1 application's (H-300-, H-400-, C-500-...). Its own status and filing date are used.", example: "G-100-26045-123456", maxLength: 40 },
      { name: "filed", in: "query", required: false, description: "A filing date, for a case in analyst review, when there's no case number.", example: "2026-02-15", format: "date" },
    ],
    counted: true,
    response: { schema: EstimateSchema, schemaName: "Estimate", ...sample("/estimate?filed=2026-02-10") },
    tool: { title: "Estimate a decision date" },
  },
  {
    id: "getQueue",
    tag: "Timing",
    path: "/queue",
    summary: "Get DOL's processing times and the pending queue",
    description:
      "DOL's processing times (average days, and the month each queue is working on when DOL prints one), the filing month DOL is deciding by PERM Tracker's check of case statuses (perm.decidingNow: DOL stopped printing a PERM month on Oct 31 2026), the oldest month still open, the pending PERM cases by filing month, and the H-2A, H-2B and CW-1 applications waiting.",
    example: "/queue",
    counted: true,
    response: { schema: QueueSchema, schemaName: "Queue", ...sample("/queue") },
    tool: { title: "Get DOL processing times and the pending queue" },
  },
  {
    id: "getVisaBulletin",
    tag: "Visa bulletin",
    path: "/visa-bulletin",
    summary: "Get a visa bulletin's charts",
    description:
      "A visa bulletin's employment and family charts (final action dates and dates for filing), as the State Department printed them. The newest by default.",
    example: "/visa-bulletin?month=2026-10",
    params: [{ name: "month", in: "query", required: false, description: "The bulletin's month, back to 2005-06. Leave out for the newest.", example: "2026-10", format: "month" }],
    counted: true,
    response: { schema: VisaBulletinSchema, schemaName: "VisaBulletin", ...sample("/visa-bulletin") },
    tool: { title: "Get a visa bulletin" },
  },
  {
    id: "getBorderWaits",
    tag: "Consulates",
    path: "/border-waits",
    summary: "Get CBP's waits at the land border",
    description:
      "US Customs and Border Protection's wait at each land crossing with Canada and Mexico, with CBP's day and hour. Every crossing's car wait by default; with crossing, every lane there, the average wait by hour for today's weekday and the crossings nearby. A lane CBP hasn't updated has no minutes, never zero.",
    example: "/border-waits?crossing=peace-arch",
    params: [{ name: "crossing", in: "query", required: false, description: "A crossing's slug or name, like peace-arch or San Ysidro.", example: "peace-arch" }],
    counted: true,
    response: { schema: BorderWaitsSchema, schemaName: "BorderWaits", ...sample("/border-waits?crossing=peace-arch") },
    tool: { title: "Get CBP's waits at the land border" },
  },
  {
    id: "getAirportWaits",
    tag: "Consulates",
    path: "/airport-waits",
    summary: "Get CBP's passport control waits at US airports",
    description:
      "How long arriving passengers waited at passport control at US airports over the newest weeks CBP holds. Every airport by default; with airport, the usual wait by arrival hour (on one weekday if asked), the best and worst hours to land, terminals and airports nearby. A group with too few passengers has no minutes, never zero.",
    example: "/airport-waits?airport=JFK",
    params: [
      { name: "airport", in: "query", required: false, description: "An airport's code, like JFK, or its city.", example: "JFK", maxLength: 40 },
      { name: "weekday", in: "query", required: false, description: "A day of the week, like monday or 0 (Sunday). Needs airport.", example: "monday", maxLength: 10 },
    ],
    counted: true,
    response: { schema: AirportWaitsSchema, schemaName: "AirportWaits", ...sample("/airport-waits?airport=JFK") },
    tool: { title: "Get passport control waits at US airports" },
  },
  {
    id: "getImmigrationPrograms",
    tag: "Consulates",
    path: "/programs",
    summary: "Get where the visa lottery and refugee programs stand",
    description:
      "Where the diversity visa lottery, refugee admissions and humanitarian parole programs stand, each with the day it was read and the official pages. With program, the full answer: the page's questions, parole programs one by one, or refugee admissions by fiscal year against the ceiling. Without it, one line each.",
    example: "/programs?program=refugee-admissions",
    params: [{ name: "program", in: "query", required: false, description: "diversity-visa, refugee-admissions or humanitarian-parole.", example: "refugee-admissions", maxLength: 40 }],
    counted: true,
    response: { schema: ImmigrationProgramsSchema, schemaName: "ImmigrationPrograms", ...sample("/programs?program=refugee-admissions") },
    tool: { title: "Get where the diversity visa, refugee and parole programs stand" },
  },
  {
    id: "getAccountNextCodes",
    tag: "USCIS",
    path: "/uscis/next-codes",
    summary: "Get what usually comes after a USCIS account code",
    description:
      "After a code in a USCIS online account (FTA0 and the like), what usually came next in other people's accounts on the same form, how many people, and typical days between, counted from updates people shared. Only forms and codes with enough people have rows. For how often updates come, silent ones included, and what follows one, use /uscis/account-updates.",
    example: "/uscis/next-codes?form=I-485",
    params: [
      { name: "form", in: "query", required: false, description: "A USCIS form, like I-485, I-765 or I-140. Every form when left out.", example: "I-485", minLength: 4, maxLength: 12 },
      { name: "code", in: "query", required: false, description: "An account code, like FTA0.", example: "FTA0", maxLength: 8 },
    ],
    counted: true,
    response: { schema: NextCodesSchema, schemaName: "NextCodes", ...sample("/uscis/next-codes?form=I-485") },
    tool: { title: "Get what usually comes after an account code" },
  },
  {
    id: "getAccountUpdates",
    tag: "USCIS",
    path: "/uscis/account-updates",
    summary: "Get how often USCIS account updates come and what came next",
    description:
      "How often updates come in a USCIS online account, silent updates and codes: updates a person, days to the first and between two, what came next, updates before an approval, and the share an approval came after, counted from updates people shared, for everyone or one form, office, center, category, country or code. The one pair is office with category. A group under 5 people answers with figures null. It predicts no day for any case, and an update doesn't mean an approval is near. For which code usually follows a code, use /uscis/next-codes. The single updates, one row each, are the list reported-updates at /records/reported-updates (form, update_kind, code, day, office by its name, center, category, country, stage, next_step, to_approval).",
    example: "/uscis/account-updates?form=I-485",
    params: [
      { name: "form", in: "query", required: false, description: "A USCIS form, like I-485 or I-140.", example: "I-485", minLength: 4, maxLength: 12 },
      { name: "office", in: "query", required: false, description: "A USCIS office's three-letter code, like SFV. May be sent with category.", example: "SFV", maxLength: 60 },
      { name: "center", in: "query", required: false, description: "A service center, NSC or TSC (Texas).", example: "NSC", maxLength: 3 },
      { name: "category", in: "query", required: false, description: "A green card category, like eb2, eb2-niw, eb3 or family-f4.", example: "eb2", maxLength: 40 },
      { name: "country", in: "query", required: false, description: "A country of birth, like India.", example: "India", maxLength: 60 },
      { name: "code", in: "query", required: false, description: "silent for updates with no code, or an account code like FTA0.", example: "silent", maxLength: 8 },
    ],
    counted: true,
    response: { schema: AccountUpdatesSchema, schemaName: "AccountUpdates", ...sample("/uscis/account-updates?form=I-485") },
    tool: { title: "Get how often account updates come" },
  },
  {
    id: "getUscisFilingCharts",
    tag: "Visa bulletin",
    path: "/visa-bulletin/uscis-charts",
    summary: "Get the chart USCIS accepts I-485 filings by",
    description:
      "Which visa bulletin chart USCIS accepts for an adjustment of status (I-485) filing, final action dates or dates for filing, employment-based and family-sponsored apart, for every bulletin month since October 2026, and the next one once USCIS has posted it. From USCIS's page, newest first. The bulletin's own dates are at /visa-bulletin.",
    example: "/visa-bulletin/uscis-charts",
    counted: true,
    response: { schema: UscisFilingChartsSchema, schemaName: "UscisFilingCharts", ...sample("/visa-bulletin/uscis-charts") },
    tool: { title: "Get the chart USCIS accepts I-485 filings by" },
  },
  {
    id: "searchEmployers",
    tag: "Employers, law firms and occupations",
    path: "/employers",
    summary: "Search employers by name",
    description: "Employers whose name matches, best first. Each result carries its PERM record and the slug that the get endpoint takes.",
    example: "/employers?q=acme",
    params: [NAME_Q, LIMIT],
    counted: true,
    response: { schema: EntitySearchSchema, schemaName: "EntitySearch", ...SAMPLE_ENTITY_SEARCH("employers", "example") },
    tool: { title: "Search employers by name" },
  },
  {
    id: "getEmployer",
    tag: "Employers, law firms and occupations",
    path: "/employers/{slug}",
    summary: "Get one employer's PERM record",
    description:
      "One employer's PERM record: cases, certified and denied, median days to decision, the median wage offered, filings in the last 12 months, and how many of its cases are pending at DOL now, by stage. Send time for the cases filed, certified, denied and the median days in those months. Find the slug with the search first.",
    example: "/employers/google-llc",
    params: [SLUG("google-llc"), TIME],
    counted: true,
    response: { schema: EntitySchema, schemaName: "Entity", ...SAMPLE_ENTITY("employers", "example-robotics-llc") },
    tool: { title: "Get an employer's PERM record" },
  },
  {
    id: "searchLawFirms",
    tag: "Employers, law firms and occupations",
    path: "/law-firms",
    summary: "Search law firms by name",
    description: "Law firms and agents whose name matches, best first. Each result carries its PERM record and the slug that the get endpoint takes.",
    example: "/law-firms?q=fragomen",
    params: [{ ...NAME_Q, example: "fragomen" }, LIMIT],
    counted: true,
    response: { schema: EntitySearchSchema, schemaName: "EntitySearch", ...SAMPLE_ENTITY_SEARCH("law-firms", "sample") },
    tool: { title: "Search law firms by name" },
  },
  {
    id: "getLawFirm",
    tag: "Employers, law firms and occupations",
    path: "/law-firms/{slug}",
    summary: "Get one law firm's PERM record",
    description: "One law firm's PERM record from DOL's published files, and how many of its cases are pending at DOL now, by stage. DOL names a law firm only once a decided case is published, so its last 12 months counts decisions, not filings. Find the slug with the search first.",
    example: "/law-firms/fragomen-del-rey-bernsen-loewy-llp",
    params: [SLUG("fragomen-del-rey-bernsen-loewy-llp")],
    counted: true,
    response: { schema: EntitySchema, schemaName: "Entity", ...SAMPLE_ENTITY("law-firms", "sample-partners-llp") },
    tool: { title: "Get a law firm's PERM record" },
  },
  {
    id: "searchOccupations",
    tag: "Employers, law firms and occupations",
    path: "/occupations",
    summary: "Search occupations by title",
    description: "Occupations whose title matches, best first. Each result carries its SOC code, its PERM record and the slug that the get endpoint takes.",
    example: "/occupations?q=software",
    params: [{ ...NAME_Q, description: "2 to 120 characters of the title.", example: "software" }, LIMIT],
    counted: true,
    response: { schema: EntitySearchSchema, schemaName: "EntitySearch", ...SAMPLE_ENTITY_SEARCH("occupations", "software") },
    tool: { title: "Search occupations by title" },
  },
  {
    id: "getOccupation",
    tag: "Employers, law firms and occupations",
    path: "/occupations/{slug}",
    summary: "Get one occupation's PERM record",
    description: "One occupation's PERM record, with its SOC code and median offered wage, and its cases pending at DOL now. Find the slug with the search first.",
    example: "/occupations/software-developers",
    params: [SLUG("software-developers")],
    counted: true,
    response: { schema: EntitySchema, schemaName: "Entity", ...SAMPLE_ENTITY("occupations", "software-developers") },
    tool: { title: "Get an occupation's PERM record" },
  },
  {
    id: "getLcaWages",
    tag: "Employers, law firms and occupations",
    path: "/wages/lca",
    summary: "Get the H-1B wage spread for an occupation",
    description:
      "What employers offered in certified H-1B LCAs for one occupation: how many filings, the average, the median, the middle half and the 5th and 95th percentiles, in dollars a year. Send state for one worksite state and fiscalYear for one year. No figure comes from fewer than 30 filings. Send employer (the slug in an employer's page address) for what that employer offered for the job: the newest three fiscal years, or one with fiscalYear, the quarter, middle and three-quarter wage, from 5 filings. An LCA states an offer for a job, never what a person was paid.",
    example: "/wages/lca?soc=15-1252&state=CA",
    params: [
      { name: "soc", in: "query", required: true, description: "The occupation's SOC code. Find it with /lookup/soc.", example: "15-1252", minLength: 7, maxLength: 10 },
      { name: "state", in: "query", required: false, description: "The worksite's state, as two letters. The whole country when left out.", example: "CA", minLength: 2, maxLength: 2 },
      { name: "fiscalYear", in: "query", required: false, description: "One fiscal year. Every year held when left out (the newest three with employer).", example: "2026", minLength: 4, maxLength: 4 },
      { name: "employer", in: "query", required: false, description: "One employer, by the slug in its page address. Not with state.", example: "google-llc", maxLength: 120 },
    ],
    counted: true,
    response: { schema: LcaWagesSchema, schemaName: "LcaWages", ...sample("/wages/lca?soc=15-1252&state=CA") },
    tool: { title: "Get the H-1B wage spread for an occupation" },
  },
  {
    id: "getWageLevels",
    tag: "Employers, law firms and occupations",
    path: "/wages/levels",
    summary: "Get DOL's four prevailing wage levels",
    description:
      "The Level I to IV prevailing wages DOL publishes for one occupation in every wage area of a state, for the newest wage year, in dollars a year. Send area for one area. These are the all-industries wages; colleges and research organizations have their own. DOL's determination for a job sets its wage; this table is what it reads from. h1bLottery gives DHS's estimated chance of H-1B selection at each level.",
    example: "/wages/levels?soc=15-1252&state=TX",
    params: [
      { name: "soc", in: "query", required: true, description: "The occupation's SOC code. Find it with /lookup/soc.", example: "15-1252", minLength: 7, maxLength: 10 },
      { name: "state", in: "query", required: true, description: "The state, as two letters.", example: "TX", minLength: 2, maxLength: 2 },
      { name: "area", in: "query", required: false, description: "DOL's code for one wage area, from an answer for the whole state.", example: "12420", minLength: 2, maxLength: 7 },
    ],
    counted: true,
    response: { schema: WageLevelsSchema, schemaName: "WageLevels", ...sample("/wages/levels?soc=15-1252&state=TX") },
    tool: { title: "Get DOL's four prevailing wage levels" },
  },
  {
    id: "getReceiptBlocks",
    tag: "USCIS",
    path: "/uscis/receipt-blocks",
    summary: "Get the sample's approval shares by receipt block",
    description:
      "For one USCIS form (I-485 unless asked), the share of the sample's cases approved in every IOE receipt block (IOE and five digits, 100,000 numbers each), with a 95% margin, and the newest block where the sample saw an approval. Send near for the 10 blocks either side of one. An estimate from PERM Tracker's sample of USCIS receipts, never a receipt number. The estimate covers IOE numbers only, and an IOE number doesn't show how a case was filed. A service center block's cases checked so far, and one block's every status group, are in the block endpoint.",
    example: "/uscis/receipt-blocks?form=I-485&near=IOE09366",
    params: [
      FORM,
      { name: "near", in: "query", required: false, description: "An IOE block, IOE and five digits: only the 10 blocks either side of it that hold the form.", example: "IOE09366", minLength: 8, maxLength: 8 },
    ],
    counted: true,
    response: { schema: ReceiptBlocksSchema, schemaName: "ReceiptBlocks", ...sample("/uscis/receipt-blocks") },
    tool: { title: "Get approval shares by USCIS receipt block" },
  },
  {
    id: "getReceiptBlock",
    tag: "USCIS",
    path: "/uscis/receipt-blocks/{block}",
    summary: "Get one receipt block's figures",
    description:
      "One receipt block, of IOE or service center numbers. Where the sample's estimate covers it (IOE blocks, and a center's lockbox block once the sample covers it), each form's share in each status group with its 95% margin. For every block, every case the sample checked there by status: every form together, then each form with at least 30 cases, never summed. A service center block the draw hasn't reached has those counts and no estimate, and countsNote says so in words. IOE blocks with I-485s add the employment-based I-485s apart from the rest, inferred from the receipt numbers. Also the nearest blocks either side that hold cases, and the newest status changes the sample saw, as counts, and the approvals on each of the last 28 days. Send the block, never a whole receipt number.",
    example: "/uscis/receipt-blocks/IOE09366",
    params: [
      {
        name: "block",
        in: "path",
        required: true,
        description: "The start of a receipt number: IOE and five digits (IOE09366), a center's letters and six digits for its lockbox numbers (EAC359021), or a center's letters, the year and a day for its day numbers (SRC25304).",
        example: "IOE09366",
        minLength: 8,
        maxLength: 9,
      },
      { name: "form", in: "query", required: false, description: "A USCIS form for approvalsByDay, like I-485. Every form when left out.", example: "I-485", minLength: 4, maxLength: 12 },
    ],
    counted: true,
    response: { schema: ReceiptBlockSchema, schemaName: "ReceiptBlock", ...sample("/uscis/receipt-blocks/IOE00001", { block: "IOE00001" }) },
    tool: { title: "Get one USCIS receipt block" },
  },
  {
    id: "getUscisStepTimes",
    tag: "USCIS",
    path: "/uscis/step-times",
    summary: "Get how long each USCIS step takes",
    description:
      "How long each step of a USCIS case takes, from the receipts PERM Tracker's sample watched move: received to biometrics, to an interview, to a decision, an evidence request to its answer, and more. Each measure gives the cases watched, the median days with its 95% range, and the quarter and three-quarter days. Only cases the sample watched begin a step are timed, and a case decided without a step is counted apart. Send form for one form and office for one USCIS office. While the watching is under a year, note says why a long step reads short.",
    example: "/uscis/step-times?form=I-485",
    params: [
      { name: "form", in: "query", required: false, description: "A USCIS form, like I-485, I-765, I-131, I-140 or I-130. Every form when left out.", example: "I-485", minLength: 4, maxLength: 12 },
      { name: "office", in: "query", required: false, description: "A USCIS office's three-letter code, for that office's measures alone. Every office together when left out.", example: "NBC", minLength: 3, maxLength: 3 },
    ],
    counted: true,
    response: { schema: StepTimesSchema, schemaName: "StepTimes", ...sample("/uscis/step-times") },
    tool: { title: "Get how long each USCIS step takes" },
  },
  {
    id: "getUscisProcessingTimes",
    tag: "USCIS",
    path: "/uscis/processing-times",
    summary: "Get USCIS's posted processing times by form and office",
    description:
      "USCIS's processing times as its own page posts them: for each form, kind of filing and office, the time in months, the time as printed, the same time in the posting before (previousMonths, so you can say whether it went up or down), and the receipt date before which a case may ask USCIS about itself. Send form for one form and office for one office; with a form, decisions says how USCIS has been deciding it (approved and asked for evidence); visa keeps the rows of one visa class; with an office, each time carries every posting of it since March 2022. With a form and no office, filing gives its edition and filing fees. zip or state adds the field offices and asylum offices that serve it. USCIS's figures, never an estimate of ours.",
    example: "/uscis/processing-times?form=I-485&office=NBC",
    params: [
      { name: "form", in: "query", required: false, description: "A USCIS form, like I-485, I-765, I-130 or I-140. Every form when left out.", example: "I-485", minLength: 4, maxLength: 12 },
      { name: "office", in: "query", required: false, description: "The code USCIS posts an office's times under, like NBC, SCD or a field office's three letters. With it, each time's history comes too. Every office when left out.", example: "NBC", minLength: 2, maxLength: 6 },
      { name: "visa", in: "query", required: false, description: "A visa class: o1, l1, e2, tn, p1, r1, student, b2 or reentry. Its rows alone.", example: "l1", maxLength: 20 },
      { name: "zip", in: "query", required: false, description: "A five digit ZIP code: the field office and asylum office that serve it.", example: "02139", minLength: 5, maxLength: 10 },
      { name: "state", in: "query", required: false, description: "A state's two letters: the field offices that serve it, with their counties. Not with zip.", example: "TX", minLength: 2, maxLength: 2 },
    ],
    counted: true,
    response: { schema: UscisProcessingTimesSchema, schemaName: "UscisProcessingTimes", ...sample("/uscis/processing-times?form=I-485&office=NBC") },
    tool: { title: "Get USCIS's posted processing times" },
  },
  {
    id: "getCitizenshipWaits",
    tag: "USCIS",
    path: "/uscis/n400",
    summary: "Get when an N-400 is likely decided, by field office",
    description:
      "Civilian N-400s (applications for citizenship) at each USCIS field office: the time USCIS posts, who's waiting, how many come in and are decided a month, and when half of the people filing now are likely decided. With filed, when everyone who filed that month is likely decided, at speeds the office has really worked at; with no office, for the whole country. An estimate from USCIS's own counts for a month of filers, never one case's date.",
    example: "/uscis/n400?office=chicago&filed=2026-03",
    params: [
      { name: "office", in: "query", required: false, description: "One field office: its code or its name, like CHI, Chicago or Portland, Oregon. Every office when left out.", example: "chicago", maxLength: 80 },
      { name: "filed", in: "query", required: false, description: "The month the N-400 was filed. The newest counted month when left out with an office.", example: "2026-03", format: "month" },
    ],
    counted: true,
    response: { schema: N400OfficesSchema, schemaName: "N400Offices", ...sample("/uscis/n400?office=chicago&filed=2026-03") },
    tool: { title: "Get when an N-400 is likely decided" },
  },
  {
    id: "getReceiptMonths",
    tag: "USCIS",
    path: "/uscis/receipt-months",
    summary: "Get the sample's approval shares by receipt month",
    description:
      "For one USCIS form (I-485 unless asked), the sample's cases with IOE numbers by the month USCIS received them, newest first. Each month gives the share approved, the share sent an evidence request and the share still waiting, with a 95% margin. A month's newest cases are the least decided, so its share approved climbs as the month ages. It also says how many open cases have waited over a year, and, for forms where it holds, how many of each filing month are likely decided three, six and twelve months from now (monthsAhead).",
    example: "/uscis/receipt-months?form=I-485",
    params: [FORM],
    counted: true,
    response: { schema: ReceiptMonthsSchema, schemaName: "ReceiptMonths", ...sample("/uscis/receipt-months") },
    tool: { title: "Get approval shares by receipt month" },
  },
  {
    id: "getUscisMonthSoFar",
    tag: "USCIS",
    path: "/uscis/month-so-far",
    summary: "Get a form's approvals this month, by day",
    description:
      `For one of the busy forms (I-485 unless asked), how many cases USCIS has approved and denied this month among ${COUNTED_CASES}, by the date on its own notice, with the pace per working day, an estimate for the whole month, USCIS's own count for the newest month it has reported, the months the approved cases were filed in, and this week's approvals against last week's. Until a new month has five working days counted, this answers for the month before; month says which.`,
    example: "/uscis/month-so-far?form=I-485",
    params: [FORM],
    counted: true,
    response: { schema: UscisMonthSoFarSchema, schemaName: "UscisMonthSoFar", ...sample("/uscis/month-so-far") },
    tool: { title: "Get a form's approvals this month" },
  },
  {
    id: "getUscisDecisions",
    tag: "USCIS",
    path: "/uscis/decisions",
    summary: "Get a form's approvals over any time frame",
    description:
      `How many of a form's cases USCIS approved and denied over any time frame, from two counts that are never added together. dailyCount is ours, by the date on USCIS's own notice, among ${COUNTED_CASES}, from December 1, 2026. uscisReport is USCIS's own monthly report, paper cases included, for six forms (I-130, I-360, I-485, I-751, I-765, N-400) and the months before ours starts. A range counts each month it touches whole in uscisReport. Say which count a figure comes from when quoting it. paceNote is set while USCIS has stopped or slowed approving the form, or has just started again. For the few forms where our sample matches USCIS's own quarterly counts, approvalWaits gives the median days each week's approvals had waited. For the I-821D (DACA), filingWeeks gives what became of each week's filings and which filing months each week's approvals came from; it's a record, never a forecast. For the I-130 and the I-129F, filedMonths gives the same by filing month. dailyMoves gives every status change we saw on each finished day by kind, with paperwork apart from the steps in a case. byReceiptLetters gives the last 28 finished days' decisions by the letters on the receipt, which never say which office has a case.`,
    example: "/uscis/decisions?form=I-485&time=3",
    params: [
      { ...FORM, description: "A USCIS form, like I-485, I-765 or I-130, or all for every form together. I-485 when left out.", minLength: 3 },
      {
        name: "time",
        in: "query",
        required: false,
        description: "The time frame: 1, 2, 3, 6 or 12 for the last so many months, a month (2026-11), a first and last day (2026-12-01..2026-12-15), or all. The last 3 months when left out.",
        example: "3",
        maxLength: 22,
      },
    ],
    counted: true,
    response: { schema: UscisDecisionsSchema, schemaName: "UscisDecisions", ...sample("/uscis/decisions") },
    tool: { title: "Get a form's approvals over any time frame" },
  },
  {
    id: "getUscisRelatives",
    tag: "USCIS",
    path: "/uscis/i130",
    summary: "Get USCIS's I-130 counts by office",
    description:
      "USCIS's own I-130 counts. Where the waiting petitions were held at each of the last four quarter ends, service centers against field offices (USCIS moved nearly all of them to field offices in 2026), and each office's newest quarter: received, approved, denied, waiting, and how many it decided for every 100 waiting.",
    example: "/uscis/i130",
    counted: true,
    response: { schema: UscisI130Schema, schemaName: "UscisI130", ...sample("/uscis/i130") },
    tool: { title: "Get USCIS's I-130 counts by office" },
  },
  {
    id: "getUscisAsylum",
    tag: "USCIS",
    path: "/uscis/asylum",
    summary: "Get asylum office counts and reported waits",
    description:
      "Asylum at USCIS (Form I-589). byOffice is USCIS's own count at each asylum office: the cases waiting on each day it published, and what the office did in the last three months it published (October to December 2024, so it's history). reportedWaits is how long each step took in the cases people report: middle waits in weeks for everyone and for each office with five or more people, and how the reported cases ended, all offices together, from 20 decisions. Each count of people or decisions is rounded down to fives: read it as that many or more. It's null while there are too few. A case is never sent by itself.",
    example: "/uscis/asylum",
    counted: true,
    response: { schema: UscisAsylumSchema, schemaName: "UscisAsylum", ...sample("/uscis/asylum") },
    tool: { title: "Get asylum office counts and reported waits" },
  },
  {
    id: "getUscisPetitions",
    tag: "USCIS",
    path: "/uscis/i140",
    summary: "Get USCIS's I-140 figures",
    description:
      "USCIS's own I-140 figures. The newest quarter's receipts, approvals, denials and pending by subtype, and the last eight quarters by category. The median and posted processing times. Approved employment-based petitions waiting for a visa number, by country and category. Each part carries its own date.",
    example: "/uscis/i140",
    counted: true,
    response: { schema: UscisI140Schema, schemaName: "UscisI140", ...sample("/uscis/i140") },
    tool: { title: "Get USCIS's I-140 figures" },
  },
  {
    id: "getUscisAdjustments",
    tag: "USCIS",
    path: "/uscis/i485",
    summary: "Get USCIS's I-485 figures",
    description:
      "USCIS's own I-485 figures: the newest quarter's receipts, approvals, denials and pending at every field office and service center, employment-based beside family-based and every category together. It adds the pending employment-based inventory with its history, and the median and posted processing times. Each part carries its own date.",
    example: "/uscis/i485",
    counted: true,
    response: { schema: UscisI485Schema, schemaName: "UscisI485", ...sample("/uscis/i485") },
    tool: { title: "Get USCIS's I-485 figures" },
  },
  {
    id: "getSixYearLimit",
    tag: "USCIS",
    path: "/uscis/h1b-limit",
    summary: "Get the H-1B six-year limit from your dates",
    description:
      "The day six years of H-1B status end, and the last day a PERM can be filed and still allow one-year extensions past it (365 days before). Send start, the first day in H-1B status, or in L-1 status when that came first, since the two count together. Days spent outside the United States can be added back with daysOutside. Send permFiled to check a filing day against the 365 days. Worked out from the dates sent alone, and never saved to a case.",
    example: "/uscis/h1b-limit?start=2023-03-01&daysOutside=10&permFiled=2028-01-15",
    params: [
      { name: "start", in: "query", required: true, description: "The first day in H-1B status, or in L-1 status when that came first, as YYYY-MM-DD.", example: "2023-03-01", format: "date" },
      { name: "daysOutside", in: "query", required: false, description: "Whole days spent outside the United States in that status, 0 to 2,200.", example: 10, type: "integer", minimum: 0, maximum: 2200 },
      { name: "permFiled", in: "query", required: false, description: "The day the PERM was filed, or is planned for, as YYYY-MM-DD.", example: "2028-01-15", format: "date" },
    ],
    counted: true,
    response: { schema: H1bLimitSchema, schemaName: "H1bLimit", ...sample("/uscis/h1b-limit?start=2023-03-01&daysOutside=10&permFiled=2028-01-15") },
    tool: { title: "Get the H-1B six-year limit from your dates" },
  },
  {
    id: "calculateDate",
    tag: "Timing",
    path: "/dates/{calculation}",
    summary: "Work out a filing date or deadline from your dates",
    description:
      "A date worked out from the dates you send, by the same rule as the site's calculator: the PERM filing window (perm_filing), a wage determination's validity (pwd_validity), the answer to an audit letter (perm_audit) or a USCIS request for evidence (uscis_rfe), F-1 cap-gap (cap_gap), the I-751 window (i751_window), green card renewal (green_card_renewal), the earliest N-400 day (citizenship_early_filing), days in the US against the N-400's rules from trips abroad (citizenship_trips), a work permit's automatic extension (work_permit_extension), or the next annual asylum fee (annual_asylum_fee). Four more describe one person, so over the REST API each is a POST with a JSON body and never a query string: the asylum work permit clock (asylum_clock), unlawful presence and the 3 and 10-year bars (unlawful_presence), what changing jobs or a layoff does to a green card case (job_change) and a child's age under the Child Status Protection Act (cspa_age). Each answer names its rules and isn't legal advice. Nothing is saved. The H-1B six-year limit is /uscis/h1b-limit.",
    example: "/dates/pwd_validity?determined=2026-03-10",
    params: [
      { name: "calculation", in: "path", required: true, description: "Which date to work out.", enum: [...DATE_CALCULATION_NAMES], example: "pwd_validity" },
      { name: "determined", in: "query", required: false, apiOnly: true, description: "The day DOL issued the prevailing wage determination. For perm_filing and pwd_validity.", example: "2026-03-10", format: "date" },
      { name: "firstStep", in: "query", required: false, apiOnly: true, description: "The first recruitment step, for perm_filing.", example: "2026-04-01", format: "date" },
      { name: "lastStep", in: "query", required: false, apiOnly: true, description: "The last day of the job order, the newspaper ads and the notice, for perm_filing. An extra step counts from the day it began, and the last one to begin doesn't count.", example: "2026-05-15", format: "date" },
      { name: "noSundayPaper", in: "query", required: false, apiOnly: true, description: "yes when the job is in a rural area whose newspaper has no Sunday edition, for perm_filing.", example: "no", enum: ["yes", "no"] },
      { name: "letterDate", in: "query", required: false, apiOnly: true, description: "The date on the audit letter or request, not the day it arrived, for perm_audit.", example: "2026-06-02", format: "date" },
      { name: "noticeDate", in: "query", required: false, apiOnly: true, description: "The date on the USCIS notice, for uscis_rfe.", example: "2026-06-02", format: "date" },
      { name: "responseDays", in: "query", required: false, apiOnly: true, description: "The days the notice gives, 1 to 84, for uscis_rfe.", example: 84, type: "integer", minimum: 1, maximum: 84 },
      { name: "mailed", in: "query", required: false, apiOnly: true, description: "yes if USCIS mailed the notice, no if it posted it to the online account, for uscis_rfe.", example: "yes", enum: ["yes", "no"] },
      { name: "requestedStart", in: "query", required: false, apiOnly: true, description: "The H-1B start date the petition asks for, for cap_gap.", example: "2027-10-01", format: "date" },
      { name: "approvedStart", in: "query", required: false, apiOnly: true, description: "The approved petition's start date, for cap_gap.", example: "2027-10-01", format: "date" },
      { name: "filed", in: "query", required: false, apiOnly: true, description: "The day the H-1B petition was filed (cap_gap) or the day USCIS or the court received the I-589 (annual_asylum_fee).", example: "2027-04-15", format: "date" },
      { name: "optEnds", in: "query", required: false, apiOnly: true, description: "The last day of the OPT work authorization, for cap_gap.", example: "2027-06-30", format: "date" },
      { name: "cardExpires", in: "query", required: false, apiOnly: true, description: "The date printed on the card: the conditional green card (i751_window), green card (green_card_renewal) or work permit (work_permit_extension).", example: "2027-06-30", format: "date" },
      { name: "residentSince", in: "query", required: false, apiOnly: true, description: "The Resident since date on the green card, for citizenship_early_filing.", example: "2022-03-10", format: "date" },
      { name: "basis", in: "query", required: false, apiOnly: true, description: "five_years, or married_three_years, for citizenship_early_filing.", example: "five_years", enum: ["five_years", "married_three_years"] },
      { name: "marriedOn", in: "query", required: false, apiOnly: true, description: "The wedding day, for married_three_years.", example: "2022-01-05", format: "date" },
      { name: "filingOn", in: "query", required: false, apiOnly: true, description: "The day you'll file the N-400, for citizenship_trips.", example: "2027-03-10", format: "date" },
      { name: "trips", in: "query", required: false, apiOnly: true, description: "Each trip abroad as day left:day back, comma-separated, for citizenship_trips.", example: "2025-06-01:2025-06-20,2026-01-05:2026-01-12", maxLength: TRIPS_MAX_LENGTH },
      { name: "spouseCitizenSince", in: "query", required: false, apiOnly: true, description: "The day the spouse became a citizen, if after the wedding.", example: "2023-02-01", format: "date" },
      { name: "category", in: "query", required: false, apiOnly: true, description: "The code on the renewal receipt, like C09, for work_permit_extension.", example: "C09", maxLength: 8 },
      { name: "renewalReceived", in: "query", required: false, apiOnly: true, description: "The Received Date on the renewal receipt. Leave out when no renewal was filed.", example: "2025-09-10", format: "date" },
      { name: "sameCategory", in: "query", required: false, apiOnly: true, description: "no when the renewal is in a different category from the card.", example: "yes", enum: ["yes", "no"] },
      { name: "i94Until", in: "query", required: false, apiOnly: true, description: "The I-94's end date, for A17, A18 and C26.", example: "2026-08-31", format: "date" },
      { name: "values", in: "query", required: false, description: "The dates and answers as one query string, instead of the parameters above: determined=2026-03-10&firstStep=2026-04-01.", example: "determined=2026-03-10", maxLength: TRIPS_MAX_LENGTH + 100 },
    ],
    counted: true,
    response: { schema: DateAnswerSchema, schemaName: "DateAnswer", ...sample("/dates/pwd_validity?determined=2026-03-10", { calculation: "pwd_validity" }) },
    tool: { title: "Work out a filing date or deadline" },
  },
  {
    id: "calculateCspaAge",
    summary: "Work out whether a child still counts as under 21",
    description:
      "A child's age under the Child Status Protection Act for a parent's green card, from the dates on the family's notices and every visa bulletin held. It says which bulletin month it used, asks by name for anything the answer turns on, and isn't legal advice. A date of birth is among what it takes, so everything goes in a JSON body, never in the address. Nothing is saved.",
    params: [
      { name: "birthDate", in: "body", required: true, description: "The child's date of birth.", example: "2006-03-10", format: "date" },
      { name: "category", in: "body", required: true, description: "The green card line, like EB2 or F2A.", example: "EB2", maxLength: 8 },
      { name: "country", in: "body", required: true, description: "The country the line is charged to; worldwide is all others.", example: "india", enum: ["worldwide", "china", "india", "mexico", "philippines"] },
      { name: "priorityDate", in: "body", required: true, description: "The priority date.", example: "2014-05-01", format: "date" },
      { name: "petitionFiled", in: "body", required: true, description: "The receipt date of the petition the green card rests on (the parent's I-140, or the I-130).", example: "2015-02-01", format: "date" },
      { name: "petitionApproved", in: "body", required: true, description: "That petition's approval date, or pending.", example: "2015-08-01", maxLength: 10 },
      { name: "childFiled", in: "body", required: false, description: "The day the child filed the I-485 or DS-260 or paid the visa fee, or no. Needed once the petition is approved.", example: "no", maxLength: 10 },
      { name: "chart", in: "body", required: false, description: "Needed when the child filed before 2025-08-15: the chart USCIS named for filing that month.", example: "finalAction", enum: ["finalAction", "datesForFiling"] },
    ],
    ...personal("cspa_age", CSPA_SAMPLE, "The dates from the family's notices, and nothing else."),
  },
  {
    id: "calculateAsylumClock",
    summary: "Count the asylum work permit clock",
    description:
      "The 180-day clock on a pending asylum application (8 CFR 208.7): when the work permit application can be filed, when a card can be issued and what stops the count, by the same rule as /tools/asylum-clock. Send filed, then either daysSoFar, stoppedAt, or for an immigration court case the hearings with decided and remanded. It isn't legal advice. It describes one person's case, so everything goes in a JSON body, never in the address. Nothing is saved.",
    params: [
      { name: "filed", in: "body", required: true, description: "The day USCIS or the court received the complete Form I-589.", example: "2026-06-01", format: "date" },
      { name: "where", in: "body", required: false, description: "Where the I-589 was first filed. uscis when left out.", example: "uscis", enum: ["uscis", "court"] },
      { name: "daysSoFar", in: "body", required: false, description: "The days on the clock as USCIS or the court gives them while it runs.", example: 90 },
      { name: "stoppedAt", in: "body", required: false, description: "The days on the clock when it stopped.", example: 120 },
      { name: "recommendedApproval", in: "body", required: false, description: "yes when USCIS sent a notice of recommended approval.", example: "no", enum: ["yes", "no"] },
      { name: "hearings", in: "body", required: false, description: "Each court hearing as day:adjournment code, comma-separated, to count a court case from them.", example: "2025-06-01:02,2025-09-01:45", maxLength: HEARINGS_MAX_LENGTH },
      { name: "decided", in: "body", required: false, description: "The day the immigration judge decided the case.", example: "2026-02-01", format: "date" },
      { name: "remanded", in: "body", required: false, description: "The day a higher court sent the case back.", example: "2026-09-01", format: "date" },
      { name: "cardExpires", in: "body", required: false, description: "The date printed on the work permit, to say when to renew it.", example: "2027-06-30", format: "date" },
    ],
    ...personal("asylum_clock", ASYLUM_SAMPLE, "The days and answers about one asylum application, each a string."),
  },
  {
    id: "calculateUnlawfulPresence",
    summary: "Count unlawful presence against the 3 and 10-year bars",
    description:
      "Days of unlawful presence and the 3 and 10-year bars (INA 212(a)(9)), by the same rule as /tools/unlawful-presence. It isn't legal advice. It describes one person's stay, so everything goes in a JSON body, never in the address. Nothing is saved.",
    params: [
      { name: "cameIn", in: "body", required: true, description: "How they last came in: dated (an I-94 with an end date), ds (D/S or none) or uninspected.", example: "dated", enum: ["dated", "ds", "uninspected"] },
      { name: "from", in: "body", required: false, description: "The I-94's end date, or the day they came in without being inspected.", example: "2025-03-02", format: "date" },
      { name: "left", in: "body", required: false, description: "The day they left the US, or no while still here.", example: "no", maxLength: 10 },
      { name: "noneOfThese", in: "body", required: false, description: "yes when none of the facts that stop or move the count is true (the error message lists them), else no.", example: "yes", enum: ["yes", "no"] },
    ],
    ...personal("unlawful_presence", PRESENCE_SAMPLE, "How the person came in, the dates and the answers, each a string."),
  },
  {
    id: "calculateJobChange",
    summary: "Check what a job change or layoff does to a green card case",
    description:
      "What a layoff or a change of jobs does to an employment green card case (the priority date, the I-140, a pending I-485 and the grace period), by the same rules as /tools/job-change-check. It isn't legal advice. It describes one person's case, so everything goes in a JSON body, never in the address. Nothing is saved.",
    params: [
      { name: "stage", in: "body", required: true, description: "How far the green card case has gone with this employer.", example: "i140-approved", enum: ["none", "pwd", "perm-filed", "perm-certified", "i140-pending", "i140-approved", "i140-denied"] },
      { name: "i140Approved", in: "body", required: false, description: "The I-140's approval date, or under-180 or 180-plus days ago.", example: "180-plus", maxLength: 10 },
      { name: "withdrawn", in: "body", required: false, description: "Whether the employer withdrew the I-140.", example: "no", enum: ["no", "yes", "unsure"] },
      { name: "withdrawnLate", in: "body", required: false, description: "Whether by then it had been approved 180 days or the I-485 pending 180 days.", example: "unsure", enum: ["no", "yes", "unsure"] },
      { name: "i485", in: "body", required: false, description: "The I-485's state.", example: "none", enum: ["none", "pending", "denied"] },
      { name: "i485Filed", in: "body", required: false, description: "The day USCIS received the I-485, or under-180 or 180-plus days ago.", example: "under-180", maxLength: 10 },
      { name: "status", in: "body", required: true, description: "The status now: h1b, grace-other (L-1, O-1, TN, E or H-1B1), ead-only or other.", example: "h1b", enum: ["h1b", "grace-other", "ead-only", "other"] },
      { name: "reason", in: "body", required: true, description: "Why the job is ending.", example: "laid-off", enum: ["laid-off", "choice"] },
      { name: "lastDay", in: "body", required: false, description: "The last paid day of the job.", example: "2026-12-01", format: "date" },
      { name: "newJob", in: "body", required: true, description: "What the new job is.", example: "same-similar", enum: ["same-similar", "different", "none-yet"] },
    ],
    ...personal("job_change", JOB_SAMPLE, "The stage of the case and the facts of the job change, each a string."),
  },
  {
    id: "searchGroups",
    tag: "Employers, law firms and occupations",
    path: "/groups/{kind}",
    summary: "List PERM decisions by city, industry, country or state",
    description: "PERM decisions by worksite city, by industry, by country of citizenship or by worksite state, busiest first, narrowed by words in the name. Each comes with its counts, median offered wage and the slug the get endpoint takes. State figures are the ones on /perm-by-state, over the decision months they name.",
    example: "/groups/country?q=ind",
    params: [
      { name: "kind", in: "path", required: true, description: "city, industry, country or state.", enum: ["city", "industry", "country", "state"], example: "country" },
      { name: "q", in: "query", required: false, description: "Words in the name. Left out, the busiest.", example: "ind", maxLength: 120 },
      LIMIT,
    ],
    counted: true,
    response: { schema: GroupSearchSchema, schemaName: "GroupSearch", ...sample("/groups/country?q=ind", { kind: "country" }) },
    tool: { title: "List PERM decisions by city, industry, country or state" },
  },
  {
    id: "getGroup",
    tag: "Employers, law firms and occupations",
    path: "/groups/{kind}/{slug}",
    summary: "Get one city's, industry's, country's or state's PERM record",
    description: "One worksite city, industry or country of citizenship: decisions by fiscal year, the employers and occupations that filed most, and where and who. One worksite state (by name or two-letter code): counts, median days and wage, denial rate, and its biggest occupations and employers. From DOL's PERM files.",
    example: "/groups/country/india",
    params: [{ name: "kind", in: "path", required: true, description: "city, industry, country or state.", enum: ["city", "industry", "country", "state"], example: "country" }, SLUG("india")],
    counted: true,
    response: { schema: GroupSchema, schemaName: "Group", ...sample("/groups/country/india", { kind: "country", slug: "india" }) },
    tool: { title: "Get one city's, industry's, country's or state's PERM record" },
  },
  {
    id: "getUscisPremium",
    tag: "USCIS",
    path: "/uscis/premium",
    summary: "Get premium processing's clock, fee and record",
    description:
      "Every filing USCIS sells premium processing for (Form I-907): the business days USCIS has to act, the fee, and what starts the clock, with how often PERM Tracker's sample saw USCIS act by the last day and how long a decision took. A request for evidence stops the clock, and a new period starts with the answer. Past the last day with no action, USCIS refunds the premium fee. Send form for one form.",
    example: "/uscis/premium?form=I-140",
    params: [
      { name: "form", in: "query", required: false, description: "I-129, I-140, I-539 or I-765. Every one when left out.", example: "I-140", minLength: 3, maxLength: 8 },
    ],
    counted: true,
    response: { schema: UscisPremiumSchema, schemaName: "UscisPremium", ...sample("/uscis/premium?form=I-140") },
    tool: { title: "Get premium processing's clock, fee and record" },
  },
  {
    id: "getUscisRfeRates",
    tag: "USCIS",
    path: "/uscis/rfe-rates",
    summary: "Get how often USCIS sends a request for evidence",
    description:
      "How often USCIS sent a request for evidence (an RFE) before deciding a work visa petition (Form I-129), by visa and fiscal year since FY2015: the counts, the share decided after an RFE, and the share of those approved. Send visa for its months too, and time for the sums over the months you pick. USCIS prints these counts for the I-129 alone, so there's no such figure for an I-140 or an I-485 here.",
    example: "/uscis/rfe-rates?visa=h1b",
    params: [
      { name: "visa", in: "query", required: false, description: "One visa, by its key: h1b, l1a, l1b, l1, l1_blanket, o, p, r1, tn, h2a or h2b. Every visa when left out.", example: "h1b", minLength: 1, maxLength: 20 },
      TIME,
    ],
    counted: true,
    response: { schema: UscisRfeRatesSchema, schemaName: "UscisRfeRates", ...sample("/uscis/rfe-rates?visa=h1b") },
    tool: { title: "Get USCIS's request for evidence rates" },
  },
  {
    id: "getUscisQuarterlyFigures",
    tag: "USCIS",
    path: "/uscis/figures",
    summary: "Get USCIS's DACA, TPS, humanitarian, waiver and EB-5 figures",
    description:
      "USCIS's quarterly reports, one family a call: people with DACA (daca_active) and DACA requests (daca_requests), TPS applications (tps), U visa (u_visa), T visa (t_visa), VAWA (vawa) and juvenile (sij) petitions, how long juvenile ones have waited (sij_timing), waivers (waivers), and EB-5 petitions received (eb5_i526, eb5_i526e; countries by year only). USCIS withholds small counts: those have a null value and a mark, never zero. A petition count printed once says early.",
    example: "/uscis/figures?family=u_visa",
    params: [
      { name: "family", in: "query", required: true, description: `Which figures: ${QUARTERLY_FAMILIES.join(", ")}.`, example: "u_visa", minLength: 3, maxLength: 30 },
    ],
    counted: true,
    response: { schema: UscisQuarterlyFiguresSchema, schemaName: "UscisQuarterlyFigures", ...sample("/uscis/figures?family=u_visa") },
    tool: { title: "Get USCIS's quarterly DACA, TPS, humanitarian, waiver and EB-5 figures" },
  },
  {
    id: "listConsulates",
    tag: "Consulates",
    path: "/consulates",
    summary: "List the consulates' interview lines",
    description:
      "Every consulate that schedules or issues immigrant visas. For each category (employment, family preference and immediate relative), the month of documentarily complete cases it's scheduling and how many months behind that is. Also the visas it issued in the newest 12 published months. Each carries the slug the consulate endpoint takes. refusalsWorldwide is State's count of visa refusals by ground for its newest fiscal year, for every post together. interviewPause is the worldwide pause on immigrant visa interviews, with its sources and the day they were last read. entryProclamation lists the countries whose nationals the entry proclamation restricts. seventyFiveCountries is the immigrant visas issued each month to nationals of the 75 countries State refused from January 2026, beside everyone else. workVisaPosts lists the consulates with work, student and visitor visas alone, such as Hyderabad. administrativeProcessing is how long a 221(g) lasted as people reported it, null until enough have. nationalVisaCenter is the step before: the day NVC is working through for new cases, for documents and for questions, and how many days behind each is. visaStatuses is what each status on State's visa status page (CEAC) means and what to do next.",
    example: "/consulates",
    counted: true,
    response: { schema: ConsulatesSchema, schemaName: "Consulates", ...sample("/consulates") },
    tool: { title: "List the consulates' interview lines" },
  },
  {
    id: "getConsulate",
    tag: "Consulates",
    path: "/consulates/{slug}",
    summary: "Get one consulate's line and issuances",
    description:
      "One consulate: its immigrant visa interview line now and in every update State made that PERM Tracker holds, and the immigrant visas it issued each month by category over the newest 36 months. Also the K-1 fiancé(e) visas it issued each month, from State's monthly nonimmigrant tables; there's no interview wait estimate for a K-1. nextInterviews is State's wait for the next work, student and visitor visa interview, and administrativeProcessing how long a 221(g) lasted there as people reported it. A consulate that issues no immigrant visas answers with issuesImmigrantVisas false. interviewPause is the worldwide pause on immigrant visa interviews. The slug is in the list; a city or a country in its place works too, and a country with several consulates answers with each one's slug.",
    example: "/consulates/mumbai",
    params: [SLUG("mumbai")],
    counted: true,
    response: { schema: ConsulateSchema, schemaName: "Consulate", ...sample("/consulates/sample-city", { slug: "sample-city" }) },
    tool: { title: "Get one consulate's line and issuances" },
  },
  {
    id: "listCourts",
    tag: "Immigration courts",
    path: "/courts",
    summary: "List the immigration courts",
    description: "Every immigration court with cases, most waiting first: cases waiting, decisions in the newest full fiscal year and the median days to a decision, from EOIR's case file. Each carries the slug the court endpoint takes.",
    example: "/courts",
    counted: true,
    response: { schema: CourtsSchema, schemaName: "Courts", ...sample("/courts") },
    tool: { title: "List the immigration courts" },
  },
  {
    id: "getCourt",
    tag: "Immigration courts",
    path: "/courts/{slug}",
    summary: "Get one immigration court",
    description: "One court: cases waiting, received and decided each fiscal year, the median days, how its decisions ended, representation and asylum, beside every court's figures. Figures the court page leaves out for too few cases are null.",
    example: "/courts/miami-florida",
    params: [SLUG("miami-florida")],
    counted: true,
    response: { schema: CourtSchema, schemaName: "Court", ...sample("/courts/sample-city", { slug: "sample-city" }) },
    tool: { title: "Get one immigration court" },
  },
  {
    id: "listJudges",
    tag: "Immigration courts",
    path: "/judges",
    summary: "List the immigration judges",
    description: "Judges with a removal decision in the newest full fiscal year, most decisions first, with the court they sat in most. Shares only from 10 decisions. Send court for one court's judges.",
    example: "/judges?court=miami-florida",
    params: [{ name: "court", in: "query", required: false, description: "A court's slug, from the courts list, for that court's judges.", example: "miami-florida", maxLength: 120 }],
    counted: true,
    response: { schema: JudgesSchema, schemaName: "Judges", ...sample("/judges") },
    tool: { title: "List the immigration judges" },
  },
  {
    id: "getJudge",
    tag: "Immigration courts",
    path: "/judges/{slug}",
    summary: "Get one immigration judge",
    description: "One judge: the newest full fiscal year's decisions and how they ended, decisions and shares by year, beside every court's shares. Shares and outcomes only from 10 decisions. The figures follow the cases the court assigns and aren't a prediction.",
    example: "/judges/sample-judge",
    params: [SLUG("sample-judge")],
    counted: true,
    response: { schema: JudgeSchema, schemaName: "Judge", ...sample("/judges/sample-judge", { slug: "sample-judge" }) },
    tool: { title: "Get one immigration judge" },
  },
  {
    id: "listRecordLists",
    tag: "Records",
    path: "/records",
    summary: "List the lists of records",
    description:
      "Every list of records the site's search holds, each with its key, name, what a row is, where it comes from, and every field's key, label, kind, unit, choices and whether it groups. Read it before /records/{list}.",
    example: "/records",
    counted: true,
    response: {
      schema: RecordListsSchema,
      schemaName: "RecordLists",
      example: { lists: recordCatalogue().lists.filter((l) => l.list === "reported-steps") },
      meta: catalogueMeta(),
    },
    tool: { title: "Search the records" },
  },
  {
    id: "searchRecords",
    tag: "Records",
    path: "/records/{list}",
    summary: "Read one list of records, as rows or counts",
    description:
      "One list's rows, or counts grouped by up to four fields, read as the site's search reads it. Send any field from /records as its own argument to filter (or several in filters), a text value in double quotes to match the whole value and \"\" for the rows with none, by to count, sort, q for words in the names, page and per. What can't be read is left out and said in refused. The policy feed is policy-notices: filter it by source, agencies, type and published (a day, a month or a range like 2026-10..2026-12), newest first, each notice with its sourceUrl. 25 rows a page, 100 at most. An answer stops at its 1,000th row: filter it, or count it by a field, to reach the rest. The rows an account reads are counted by the hour and the day, 10,000 and 25,000.",
    example: "/records/reported-steps?by=step",
    params: [
      { name: "list", in: "path", required: true, description: "A list's key from /records.", example: "reported-steps", maxLength: 60 },
      { name: "filters", in: "query", required: false, description: "Field filters written as a query string (state=CA&fy=2026), for a caller that can't send each field as its own argument, as the API also takes them. A text value in double quotes matches the whole value, and \"\" the rows with none.", example: "step=i485-ead", maxLength: 2000 },
      { name: "by", in: "query", required: false, description: "Count by these fields, comma-joined, four at most.", example: "step", maxLength: 120 },
      { name: "sort", in: "query", required: false, description: "A field and asc or desc (n-desc is the most first in a grouped view). The list's own order when left out.", example: "n-desc", maxLength: 60 },
      { name: "q", in: "query", required: false, description: "Words to find in the list's name fields.", example: "software", maxLength: 80 },
      { name: "page", in: "query", required: false, description: "The page of results. One firm's or employer's own rows are filtered by {list}.page, its page's slug.", example: 1, type: "integer", minimum: 1, maximum: 1000 },
      { name: "per", in: "query", required: false, description: "Rows a page, 100 at most. 25 when left out.", example: 25, type: "integer", minimum: 1, maximum: 100, apiOnly: true },
    ],
    counted: true,
    response: { schema: RecordSearchSchema, schemaName: "RecordSearch", ...sample("/records/reported-steps?by=step", { list: "reported-steps" }) },
    tool: { title: "Search the records" },
  },
  {
    id: "getTimelines",
    tag: "Reported timelines",
    path: "/timelines",
    summary: "Get the timelines people reported",
    description:
      "How long each step took for people who reported their own cases, merged across sources and counted once each: the median, quarter and three-quarter days, month by month. Also who's still waiting, as counts, and reported I-140s by category and premium processing. Send office or consulate for one USCIS office or one consulate. An office's figures are its employment-based cases. Send basis=family with office for its family-based cases instead, kept apart and never mixed in. Without office, the figures are employment-based cases, except the consulate steps, which cover every visa category; send basis=family alone for every family-based case. Send step and time for one step's figure over any time frame: how many finished within 1, 2, 3, 6 and 12 months of starting it, among the cases in that time. Send view=places with step for that step at every office, service center and consulate, or with office, center or consulate for every step there: the count, the middle wait and the days nine in ten took or less, each null where fewer than five are reported. Asylum timelines are totals alone, in /uscis/asylum. Self-reported: say so when quoting it.",
    example: "/timelines?office=SFV",
    params: [
      { name: "office", in: "query", required: false, description: "A USCIS office's three-letter code, for that office's figures alone.", example: "SFV", minLength: 3, maxLength: 3 },
      { name: "consulate", in: "query", required: false, description: "A consulate's slug, from the consulates list, for that consulate's figures alone.", example: "mumbai", maxLength: 120 },
      {
        name: "basis",
        in: "query",
        required: false,
        description: "employment or family: an office's or everyone's employment-based or family-based cases, never mixed. Employment when left out. Not with consulate.",
        example: "family",
        enum: ["employment", "family"],
        default: "employment",
      },
      { name: "step", in: "query", required: false, description: "One step's id, from steps in this endpoint's answer, for its figure over any time frame. Not with office or consulate.", example: "i485-ap", maxLength: 30 },
      {
        name: "time",
        in: "query",
        required: false,
        description: "With step, the time frame: 1, 2, 3, 6 or 12 for the last so many months, a month (2026-11), a first and last day (2026-07-01..2026-09-30), or all. The last 6 months when left out.",
        example: "2026-07-01..2026-09-30",
        maxLength: 22,
      },
      {
        name: "countedBy",
        in: "query",
        required: false,
        description: "With step, which day puts a case in the time frame: the day the step finished, or the day it started. Finished when left out.",
        example: "started",
        enum: ["finished", "started"],
        default: "finished",
      },
      { name: "view", in: "query", required: false, description: "places: the figures by place, in places. Send one of step, office, center or consulate with it, and no time.", example: "places", enum: ["places"] },
      { name: "center", in: "query", required: false, description: "With view=places, a service center's code (NSC, or TSC for Texas): every step reported there.", example: "NSC", minLength: 3, maxLength: 3 },
    ],
    counted: true,
    response: { schema: TimelinesSchema, schemaName: "Timelines", ...sample("/timelines") },
    tool: { title: "Get the timelines people reported" },
  },
  {
    id: "getAccuracy",
    tag: "Accuracy",
    path: "/accuracy",
    summary: "Get how close PERM Tracker's estimates land",
    description:
      "PERM Tracker's own record: every estimate it gives with how its check came out, the PERM backtest on real decisions, and the daily sample of recorded dates graded as DOL decides them. Quote a figure with its basis.",
    example: "/accuracy",
    counted: true,
    response: { schema: AccuracySchema, schemaName: "Accuracy", ...sample("/accuracy") },
    tool: { title: "Get the estimates' own record" },
  },
  {
    id: "getReceiptStatus",
    tag: "USCIS",
    path: "/uscis/receipt-status",
    method: "POST",
    summary: "Get the last status we saw for one receipt number",
    description:
      `One USCIS receipt number's last status, as PERM Tracker last read it on USCIS's Case Status page: the form, the status in USCIS's words, its group, the day we checked, the day the status began when we have it, and the month USCIS received the case. USCIS's own page is the authority, and the answer links it. A number we haven't checked answers checked: false, which doesn't mean there's no such case. Send the number in the JSON body, one a request, and only for your own case or one whose owner asked you to check it. The answer doesn't repeat the number. It has its own daily count beside the plan's calls: ${API_PLANS.free.receiptLookupsPerDay} on Free, ${API_PLANS.plus.receiptLookupsPerDay} on Plus.`,
    example: "/uscis/receipt-status",
    params: [
      {
        name: "receipt",
        in: "body",
        required: true,
        description: "One USCIS receipt number, three letters and ten digits: the person's own, or one its owner asked about.",
        example: EXAMPLE_RECEIPT,
        maxLength: 40,
      },
    ],
    counted: true,
    keyOnly: true,
    sandboxOwn: true,
    body: {
      description: "receipt: one USCIS receipt number, and nothing else.",
      schema: z.strictObject({ receipt: z.string().describe("A USCIS receipt number: three letters and ten digits.") }),
      example: { receipt: EXAMPLE_RECEIPT },
    },
    response: { schema: ReceiptStatusSchema, schemaName: "ReceiptStatus", example: SAMPLE_RECEIPT_STATUS, meta: SAMPLE_RECEIPT_META },
    tool: { title: "Get one receipt number's last status" },
  },
  {
    id: "lookupEmployer",
    tag: "Lookups",
    path: "/lookup/employer",
    summary: "Match a printed employer name to its page",
    description:
      "The employer page a printed name belongs to: an exact match, a possible one with the matched name, or none. It comes with the employer's PERM decisions, certified share, pending cases, newest filing and H-1B LCAs. No key: it's what the browser extension calls, under shared limits of 60 calls a minute per address.",
    example: "/lookup/employer?name=Google",
    params: [{ name: "name", in: "query", required: true, description: "The employer's name as a job posting prints it, 2 to 120 characters.", example: "Google", minLength: 2, maxLength: 120 }],
    counted: false,
    keyless: true,
    response: {
      schema: EmployerLookupSchema,
      schemaName: "EmployerLookup",
      example: {
        query: "Example Robotics",
        shareFloor: 10,
        match: "exact",
        employer: {
          name: "Example Robotics LLC",
          slug: "example-robotics-llc",
          url: "https://permtracker.app/perm-employers/example-robotics-llc",
          page: "perm",
          perm: { published: 86, certified: 81, denied: 2, certifiedShare: 0.976, pending: 14, newestFiling: "2026-09-18", filingsLast12Months: 22 },
          h1bLcas: 240,
          wageRequests: 31,
        },
      },
      meta: { source: "U.S. Department of Labor, OFLC disclosure files and FLAG case status", asOf: "2026-10-01", url: "https://permtracker.app/perm-employers/example-robotics-llc" },
    },
    tool: { title: "Match an employer's name to its page" },
  },
  {
    id: "lookupSoc",
    tag: "Lookups",
    path: "/lookup/soc",
    summary: "Find the SOC codes for a job title",
    description:
      "The SOC codes employers filed a job title under in DOL's PERM, prevailing wage and LCA files, with each code's share of the title's filings. For a code: its title, O*NET's description and core tasks, the titles employers filed most under it, and its PERM approval rate and median offered wage (under the site's floors). For a 2010 code: the 2018 codes it became. No key, under the same shared limits as the employer lookup.",
    example: "/lookup/soc?q=data%20scientist",
    params: [{ name: "q", in: "query", required: true, description: "A job title or a SOC code (15-1252, 15-1252.00 or 151252), 2 to 80 characters.", example: "data scientist", minLength: 2, maxLength: 80 }],
    counted: false,
    keyless: true,
    response: {
      schema: SocLookupSchema,
      schemaName: "SocLookup",
      example: {
        query: "data scientist",
        code: null,
        titles: [
          {
            title: "Data Scientist",
            filings: 4120,
            codes: [
              { soc: "15-2051", title: "Data Scientists", filings: 3290, share: 0.8, onetLists: true, became: [] },
              { soc: "15-1252", title: "Software Developers", filings: 510, share: 0.12, onetLists: false, became: [] },
            ],
          },
        ],
        codes: [{ soc: "15-2051", title: "Data Scientists" }],
      },
      meta: {
        source: "U.S. Department of Labor, OFLC disclosure files (PERM, prevailing wage, LCA), and the O*NET 31.0 Database (USDOL/ETA, CC BY 4.0)",
        asOf: null,
        url: "https://permtracker.app/soc-codes?q=data%20scientist",
      },
    },
    tool: { title: "Find a job title's SOC codes" },
  },
  {
    id: "lookupAnswer",
    tag: "Lookups",
    path: "/lookup/answer",
    summary: "Find the page that answers a question",
    description:
      "The PERM Tracker page, and the section on it, that answers a question about PERM, the I-140, premium processing, the visa bulletin, the I-485, a work permit, a consulate, H-1B, family, asylum or naturalization, worded the way people ask it. Read the page for the answer, its figures and their dates. A question no page answers is a 404 with the list of every question answered. No key, under the same shared limits as the employer lookup.",
    example: "/lookup/answer?q=is%20the%20premium%20fee%20refunded%20after%2015%20business%20days",
    params: [{ name: "q", in: "query", required: true, description: "A question in plain words, 3 to 300 characters. Leave out names, case numbers and receipt numbers.", example: "is the premium fee refunded after 15 business days", minLength: 3, maxLength: 300 }],
    counted: false,
    keyless: true,
    response: {
      schema: AnswerLookupSchema,
      schemaName: "AnswerLookup",
      example: {
        query: "is the premium fee refunded after 15 business days",
        question: "Do you get the premium fee back if USCIS takes longer than 15 business days?",
        url: "https://permtracker.app/guides/i140-processing-times-and-premium#do-you-get-the-premium-fee-back-after-15-business-days",
        step: "The I-140 and premium processing",
        related: [{ question: "How long does premium processing take for an I-140?", url: "https://permtracker.app/uscis-processing-times/i-140#premium-sample" }],
      },
      meta: {
        source: "PERM Tracker; each page names its own sources and dates",
        asOf: null,
        url: "https://permtracker.app/guides/i140-processing-times-and-premium#do-you-get-the-premium-fee-back-after-15-business-days",
      },
    },
    tool: { title: "Find the page that answers a question" },
  },
  {
    id: "lookupUscisForm",
    tag: "Lookups",
    path: "/lookup/form",
    summary: "Find which USCIS form to file",
    description:
      "Which USCIS form to file for a green card, work permit, travel, status, citizenship, asylum, TPS, DACA or an appeal, one question at a time, as /tools/which-uscis-form asks them. Start with step=goal, then send the step of the option that's theirs until a result comes: the form, who files it, its fee and USCIS's own page. It can't tell whether they qualify. No key, under the same shared limits as the employer lookup.",
    example: "/lookup/form?step=goal",
    params: [{ name: "step", in: "query", required: false, description: "goal to start, then the step of an option.", example: "goal", maxLength: STEP_MAX }],
    counted: false,
    keyless: true,
    response: {
      schema: UscisFormStepSchema,
      schemaName: "UscisFormStep",
      example: {
        step: "work",
        question: "Is your green card application (I-485) pending?",
        options: [{ label: "Yes", step: "r-ead-485" }, { label: "No", step: "r-ead-other" }],
        result: null,
        limits: ["Whether you qualify. A form being the right one doesn't mean USCIS will approve it."],
        read: "2026-12-26",
      },
      meta: { source: "USCIS's page or instructions for each form, and its fee schedule", asOf: "2026-12-26", url: "https://permtracker.app/tools/which-uscis-form" },
    },
    tool: { title: "Find which USCIS form to file" },
  },
  {
    id: "exportRecords",
    tag: "Exports",
    path: "/exports/{kind}",
    summary: "Export a search's whole answer",
    description:
      "A search's whole answer, past one page, as CSV (format=csv) or JSON: cases (the case search's parameters, such as q, firm, state, occupation, outcome, and from and to for the filing date as a month, YYYY-MM, or one day, YYYY-MM-DD), employers, law-firms or occupations (q). Needs the export scope. Plus exports up to 1,000 rows a call and 20,000 rows a day. Counted as one call.",
    example: "/exports/employers?q=acme&format=csv",
    params: [
      { name: "kind", in: "path", required: true, description: "What to export.", example: "employers", enum: ["cases", "employers", "law-firms", "occupations"] },
      { name: "q", in: "query", required: false, description: "The name to search (an employer for cases).", example: "acme", maxLength: 120 },
      { name: "format", in: "query", required: false, description: "The answer's form.", example: "csv", enum: ["json", "csv"], default: "json" },
      { name: "limit", in: "query", required: false, description: "Rows to return, up to the plan's export cap.", example: 500, type: "integer", minimum: 1 },
    ],
    counted: true,
    scope: "export",
    sandboxOwn: true,
    response: {
      schema: ExportSchema,
      schemaName: "Export",
      example: {
        kind: "employers",
        rows: [{ kind: "employer", slug: "example-robotics-llc", name: "Example Robotics LLC", publishedCases: 86, certified: 81, denied: 2 }],
        count: 1,
        cap: 1000,
        truncated: false,
        note: null,
      },
    },
  },
  {
    id: "listWebhooks",
    tag: "Webhooks",
    path: "/webhooks",
    summary: "List webhook endpoints",
    description:
      "This account's webhook endpoints (url, events, whether paused, the secret's last four characters) and its watches, with every event an endpoint can ask for, and its receipt alerts and block follows. Needs the webhooks scope.",
    example: "/webhooks",
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    response: { schema: WebhookListSchema, schemaName: "WebhookList", example: WATCH_LIST_EXAMPLE },
  },
  {
    id: "createWebhook",
    tag: "Webhooks",
    path: "/webhooks",
    method: "POST",
    summary: "Add a webhook endpoint",
    description:
      "Add an endpoint: a public https address and the events it wants. The answer carries the signing secret, the only time it's shown; keep it to check each delivery's webhook-signature header. Sending the same request twice doesn't make a second one: the answer is a 200 with the endpoint's id and existing: true, without the secret. If you've lost it, POST /webhooks/{id}/rotate-secret makes a new one. Plus has 5 endpoints. Needs the webhooks scope.",
    example: "/webhooks",
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    body: {
      description: `url (public https) and events, any of: ${WEBHOOK_EVENTS.join(", ")}.`,
      schema: z.object({
        url: z.string().describe("A public https address that answers within 10 seconds."),
        events: z.array(z.enum(WEBHOOK_EVENTS)).min(1).describe("The events the endpoint wants."),
      }),
      example: { url: "https://example.com/hooks/perm", events: ["case.status_changed", "bulletin.published"] },
    },
    response: {
      schema: WebhookCreatedSchema,
      schemaName: "WebhookCreated",
      example: { id: "jd7abc123def456ghi789", url: "https://example.com/hooks/perm", events: ["case.status_changed", "bulletin.published"], secret: "whsec_shown_once", note: "This is the only time the secret is shown. Use it to check each delivery's webhook-signature header." },
    },
  },
  {
    id: "deleteWebhook",
    tag: "Webhooks",
    path: "/webhooks/{id}",
    method: "DELETE",
    summary: "Delete a webhook endpoint",
    description: "Delete an endpoint and its delivery log. Needs the webhooks scope.",
    example: "/webhooks/jd7abc123def456ghi789",
    params: [ENDPOINT_ID],
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    response: { schema: DoneSchema, schemaName: "Done", example: { deleted: true } },
  },
  {
    id: "listWebhookDeliveries",
    tag: "Webhooks",
    path: "/webhooks/{id}/deliveries",
    summary: "List an endpoint's deliveries",
    description:
      "One endpoint's deliveries over the last 30 days, newest first: the event, when it was queued, whether it was delivered, the code your server answered, how many tries it took and when the next one is due. An event's body is never listed. Send next as before for the page after. Needs the webhooks scope.",
    example: `/webhooks/${SAMPLE_ENDPOINT_ID}/deliveries`,
    params: [
      ENDPOINT_ID,
      { name: "limit", in: "query", required: false, description: `Deliveries to return, 1 to ${DELIVERIES_PER_PAGE}.`, example: 25, type: "integer", minimum: 1, maximum: DELIVERIES_PER_PAGE, default: 25 },
      { name: "before", in: "query", required: false, description: "The next of the page before.", example: "js7abc123def456ghi789", maxLength: 64 },
    ],
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    response: { schema: WebhookDeliveriesSchema, schemaName: "WebhookDeliveries", example: SAMPLE_DELIVERIES },
  },
  {
    id: "resendWebhookDelivery",
    tag: "Webhooks",
    path: "/webhooks/{id}/deliveries/{deliveryId}/resend",
    method: "POST",
    summary: "Send a delivery again",
    description:
      `Send one delivered or failed delivery's event to its endpoint again, as a new delivery with the same webhook-id. One still waiting to be sent is refused. ${SENDS_AN_HOUR} Needs the webhooks scope.`,
    example: `/webhooks/${SAMPLE_ENDPOINT_ID}/deliveries/js7abc123def456ghi789/resend`,
    params: [ENDPOINT_ID, { name: "deliveryId", in: "path", required: true, description: "The delivery's id, from the endpoint's deliveries.", example: "js7abc123def456ghi789", maxLength: 64 }],
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    response: { schema: WebhookQueuedSchema, schemaName: "WebhookQueued", example: SAMPLE_QUEUED },
  },
  {
    id: "testWebhook",
    tag: "Webhooks",
    path: "/webhooks/{id}/test",
    method: "POST",
    summary: "Send a test event",
    description: `Send one signed ping event to an endpoint, whatever events it asks for, to check that your server receives and verifies it. ${SENDS_AN_HOUR} Needs the webhooks scope.`,
    example: `/webhooks/${SAMPLE_ENDPOINT_ID}/test`,
    params: [ENDPOINT_ID],
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    response: { schema: WebhookQueuedSchema, schemaName: "WebhookQueued", example: SAMPLE_QUEUED },
  },
  {
    id: "rotateWebhookSecret",
    tag: "Webhooks",
    path: "/webhooks/{id}/rotate-secret",
    method: "POST",
    summary: "Replace an endpoint's signing secret",
    description: `Make a new signing secret for an endpoint. The answer is the only time it's shown. For 24 hours every delivery carries two signatures, the new secret's and the old one's, so your server accepts them before and after you change it. Then the old one is deleted. A second rotation inside those 24 hours is refused. ${SENDS_AN_HOUR} Needs the webhooks scope.`,
    example: `/webhooks/${SAMPLE_ENDPOINT_ID}/rotate-secret`,
    params: [ENDPOINT_ID],
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    response: { schema: WebhookRotatedSchema, schemaName: "WebhookRotated", example: SAMPLE_ROTATED },
  },
  {
    id: "listWatches",
    tag: "Webhooks",
    path: "/watches",
    summary: "List your watches, receipt alerts and block follows",
    description:
      "The case numbers and employers this account's webhooks watch, with its endpoints. Also its USCIS receipt alerts and receipt block follows, each on or waiting for the click in its confirmation email: those go by email to the account's own address and, once on, to its endpoints that ask for receipt.status_changed or receipt_block.updated. Needs the webhooks scope.",
    example: "/watches",
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    response: { schema: WebhookListSchema, schemaName: "WebhookList", example: WATCH_LIST_EXAMPLE },
  },
  {
    id: "createWatch",
    tag: "Webhooks",
    path: "/watches",
    method: "POST",
    summary: "Watch a case, an employer, a receipt or a receipt block",
    description:
      "Watch a case number (case.status_changed fires when DOL's status for it changes) or an employer's page (employer.moved fires when DOL moves its cases as a group). Plus watches 100. Sending the same request twice doesn't make a second one: something already watched answers a 200 with already: true. " +
      "Or ask for a USCIS receipt alert (receipt) or a receipt block follow (block, and form for one form's cases): the site's own email alerts, sent to your account's confirmed address and no other. We first email that address a confirmation link, and nothing is sent or watched until it's clicked, so the answer's state is pending. Once it's on, your endpoints that ask for receipt.status_changed or receipt_block.updated hear of it too. One address watches up to 25 receipts and follows up to 50 blocks, apart from the plan's watches. Asking again for one already on sends nothing. Needs the webhooks scope.",
    example: "/watches",
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    body: {
      description:
        "One of caseNumber (as DOL prints it), employer (its page's slug, from the employer search), receipt (a USCIS receipt number) or block (a receipt block, with form if you like).",
      schema: z.object({
        caseNumber: z.string().optional().describe("A case number as DOL prints it."),
        employer: z.string().optional().describe("An employer's slug, from the employer search."),
        receipt: z.string().optional().describe("A USCIS receipt number: three letters and ten digits. Emailed alerts, after you confirm."),
        block: z.string().optional().describe("A receipt block, like IOE09366 or EAC359021. Emailed news, after you confirm."),
        form: z.string().optional().describe("With block only: one form's cases, like I-485. Every form when left out."),
      }),
      example: { caseNumber: "G-100-26045-123456" },
    },
    response: { schema: DoneSchema, schemaName: "Done", example: { id: "jh7abc123def456ghi789", already: false } },
  },
  {
    id: "deleteWatch",
    tag: "Webhooks",
    path: "/watches/{target}",
    method: "DELETE",
    summary: "Stop a watch, a receipt alert or a block follow",
    description:
      "Stop watching a case number, or an employer with kind=employer. Stop a receipt alert with kind=receipt or a block follow with kind=block, confirmed or still waiting for its click. Name it by the id the list gives to keep a receipt number out of the address. Needs the webhooks scope.",
    example: "/watches/G-100-26045-123456",
    params: [
      {
        name: "target",
        in: "path",
        required: true,
        description: "The case number or the employer's slug. For a receipt alert or a block follow, its id from the list, or the receipt or block.",
        example: "G-100-26045-123456",
        maxLength: 120,
      },
      { name: "kind", in: "query", required: false, description: "What the target is.", example: "case", enum: ["case", "employer", "receipt", "block"], default: "case" },
    ],
    counted: true,
    scope: "webhooks",
    sandboxOwn: true,
    response: { schema: DoneSchema, schemaName: "Done", example: { removed: true } },
  },
  {
    id: "getMe",
    tag: "Account",
    path: "/me",
    summary: "Get your key's plan and usage",
    description: "Your key, the plan whose limits apply to it, and what you've used today and this month. Not counted, so it answers even when a day's allowance is spent.",
    example: "/me",
    counted: false,
    sandboxOwn: true,
    response: {
      schema: MeSchema,
      schemaName: "Me",
      example: {
        key: { id: "k_example", sandbox: false, scopes: ["read"], expiresAt: null },
        plan: { id: "plus", name: "Plus", perMinute: 30, perDay: 3000, perMonth: 30000, keys: 3, sandboxKeys: 2, exportRows: 1000, exportRowsPerDay: 20000, liveLookupsPerDay: 200, webhookEndpoints: 5, webhookWatches: 100 },
        accountPlan: { id: "free", name: "Free" },
        paywall: { enforced: false, note: "Every account gets the Plus plan's limits, free." },
        usage: { today: 12, thisMonth: 340, remainingToday: 2988, remainingThisMonth: 29660, liveLookupsToday: 0, liveLookupsRemainingToday: 200, exportRowsToday: 0, exportRowsRemainingToday: 20000, dayResetsInSeconds: 40210, monthResetsInSeconds: 1450000 },
      },
    },
  },
  {
    id: "getHealth",
    tag: "Account",
    path: "/health",
    summary: "Check the API is up",
    description: "Answers ok when the API is serving, with the description's version and where the docs are. No key, never counted, and it reads no records, so it says the API is up and nothing about any one dataset's freshness (each answer's meta.asOf says that). https://permtracker.app/status shows whether the site has been answering over time.",
    example: "/health",
    counted: false,
    keyless: true,
    sandboxOwn: true,
    response: {
      schema: HealthSchema,
      schemaName: "Health",
      example: { status: "ok", version: API_VERSION, docs: DEVELOPERS_URL, openapi: `${API_BASE}/openapi.json` },
    },
  },
];

/** The endpoints the API offers now. Everything that describes or serves the API reads this one. */
export const ENDPOINTS: readonly EndpointDoc[] = ALL_ENDPOINTS.filter((e) => e.id !== "getReceiptStatus" || receiptLookupOpen());

/** The operations offered at /mcp as assistant tools: every read of public records. */
export const TOOL_ENDPOINTS: readonly EndpointDoc[] = ENDPOINTS.filter((e) => e.tool);

/* ------------------------------------------------------------------ */
/* The OpenAPI document                                                */
/* ------------------------------------------------------------------ */

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });
const jsonSchema = (schema: z.ZodType) => {
  const { $schema: _drop, ...rest } = z.toJSONSchema(schema, { target: "draft-2020-12", unrepresentable: "any" }) as Record<string, unknown>;
  void _drop;
  return rest;
};

function paramSchema(p: ParamDoc): Record<string, unknown> {
  return {
    type: p.type ?? "string",
    ...(p.enum ? { enum: [...p.enum] } : {}),
    ...(p.format === "date" ? { format: "date", pattern: "^\\d{4}-\\d{2}-\\d{2}$" } : {}),
    ...(p.format === "month" ? { pattern: "^\\d{4}-\\d{2}$" } : {}),
    ...(p.minLength !== undefined ? { minLength: p.minLength } : {}),
    ...(p.maxLength !== undefined ? { maxLength: p.maxLength } : {}),
    ...(p.minimum !== undefined ? { minimum: p.minimum } : {}),
    ...(p.maximum !== undefined ? { maximum: p.maximum } : {}),
    ...(p.default !== undefined ? { default: p.default } : {}),
  };
}

const STATUS_RESPONSE: Record<number, { name: string; description: string }> = {
  400: { name: "BadRequest", description: "The request isn't valid. Not counted." },
  401: { name: "Unauthorized", description: "No key, or a key that's unknown, revoked or expired." },
  403: { name: "Forbidden", description: "The key lacks the scope, or the plan lacks the feature. Not counted." },
  404: { name: "NotFound", description: "No such record. Counted, like an answer." },
  429: { name: "TooManyRequests", description: "A minute, day or month limit. Retry-After says when it lifts. Not counted." },
  500: { name: "ServerError", description: "Something went wrong on our side. Nothing was counted." },
  503: { name: "Unavailable", description: "A part the call needs can't be reached right now. Retry-After says when to try again. Not counted." },
};

/** The GETs whose answer carries an ETag: the counted reads of public records. A test holds this to the routes. */
export const isTagged = (e: EndpointDoc): boolean => !e.method && e.counted && !e.keyless && !e.scope;

const ETAG_HEADER = {
  ETag: { description: "This answer's tag. Send it back in If-None-Match to hear whether the answer has changed.", schema: { type: "string" } },
};

const IF_NONE_MATCH = {
  name: "If-None-Match",
  in: "header",
  required: false,
  description: "The ETag of the answer you hold. If nothing in it has changed you get a 304 with no body, which isn't counted against the day or the month.",
  schema: { type: "string" },
  example: 'W/"Zk3vXq0b8c1TnR5yLw2sHd7uEaM"',
};

const RATE_HEADERS = {
  "RateLimit-Limit": { description: "The plan's calls a minute.", schema: { type: "integer" } },
  "RateLimit-Remaining": { description: "Calls left in this minute.", schema: { type: "integer" } },
  "RateLimit-Reset": { description: "Seconds until the minute turns.", schema: { type: "integer" } },
};

function problemExample(status: number): Record<string, unknown> {
  const e = errorsWithStatus(status)[0]!;
  const requestId = "5f1c2e9a-0b7d-4c43-9a1e-6d2f8b4a7c10";
  return {
    type: `${DEVELOPERS_URL}#${errorAnchor(e.code)}`,
    title: e.title,
    status,
    detail: e.meaning,
    code: e.code,
    requestId,
    ...(status === 429 ? { retryAfter: 42 } : {}),
    error: { code: e.code, message: e.meaning, ...(status === 429 ? { retryAfter: 42 } : {}), docs: DEVELOPERS_URL, requestId },
  };
}

function errorStatuses(e: EndpointDoc): number[] {
  // It reads nothing and checks no key, so the only refusal is the front door's, for an address asking too fast.
  if (e.id === "getHealth") return [429];
  return [
    400,
    ...(e.keyless ? [] : [401]),
    ...(e.scope || e.method || e.params?.some((p) => p.apiOnly) ? [403] : []),
    404,
    429,
    500,
    503,
  ];
}

export function openApiDocument(): Record<string, unknown> {
  const schemas: Record<string, unknown> = { Meta: jsonSchema(MetaSchema), Problem: jsonSchema(ProblemSchema) };
  const paths: Record<string, unknown> = {};

  for (const e of ENDPOINTS) {
    schemas[e.response.schemaName] ??= jsonSchema(e.response.schema);
    const method = (e.method ?? "GET").toLowerCase();
    const isHealth = e.id === "getHealth";
    const notes = [
      e.keyless ? "No key needed." : e.scope ? `Needs a key with the ${e.scope} scope.` : "Needs a key.",
      e.counted ? (e.countedAs ?? "Counted as one call.") : "Not counted against the plan's allowance.",
      e.tool ? `Also offered to AI assistants as ${toolCallWords(e.id)} at ${MCP_URL}.` : "",
    ].filter(Boolean);
    const op = {
      operationId: e.id,
      tags: [e.tag],
      summary: e.summary,
      description: `${e.description}\n\n${notes.join(" ")}`,
      ...(e.keyless ? { security: [] } : {}),
      parameters: [...(e.params ?? []).filter((p) => p.in !== "body").map((p) => ({
        name: p.name,
        in: p.in,
        required: p.required,
        description: p.description,
        schema: paramSchema(p),
        example: p.example,
      })), ...(isTagged(e) ? [IF_NONE_MATCH] : [])],
      ...(e.body
        ? {
            requestBody: {
              required: true,
              description: e.body.description,
              content: { "application/json": { schema: jsonSchema(e.body.schema), example: e.body.example } },
            },
          }
        : {}),
      responses: {
        "200": {
          description: isHealth
            ? "The API is up."
            : "The answer in `data`, and in `meta` the source, the date the data is true for and the page that shows it.",
          ...(isHealth || e.keyless ? {} : { headers: isTagged(e) ? { ...RATE_HEADERS, ...ETAG_HEADER } : RATE_HEADERS }),
          content: {
            "application/json": {
              schema: isHealth
                ? ref(e.response.schemaName)
                : { type: "object", required: ["data", "meta"], properties: { data: ref(e.response.schemaName), meta: ref("Meta") } },
              example: isHealth ? e.response.example : { data: e.response.example, meta: e.response.meta ?? SAMPLE_META },
            },
          },
        },
        ...(isTagged(e)
          ? { "304": { description: "The answer you hold is still the current one. No body. Counted against the minute, not the day or the month.", headers: { ...RATE_HEADERS, ...ETAG_HEADER } } }
          : {}),
        ...Object.fromEntries(errorStatuses(e).map((status) => [String(status), { $ref: `#/components/responses/${STATUS_RESPONSE[status]!.name}` }])),
      },
    };
    paths[e.path] = { ...((paths[e.path] as Record<string, unknown> | undefined) ?? {}), [method]: op };
  }

  const responses = Object.fromEntries(
    Object.entries(STATUS_RESPONSE).map(([status, r]) => {
      const codes = errorsWithStatus(Number(status)).map((x) => x.code);
      return [
        r.name,
        {
          description: `${r.description} Codes: ${codes.join(", ")}.`,
          ...(status === "429" || status === "503"
            ? { headers: { "Retry-After": { description: "Seconds until it's worth trying again.", schema: { type: "integer" } } } }
            : {}),
          content: { "application/problem+json": { schema: ref("Problem"), example: problemExample(Number(status)) } },
        },
      ];
    }),
  );

  return {
    openapi: "3.1.0",
    info: {
      title: "PERM Tracker: US immigration data API",
      summary: "Federal PERM, prevailing wage, H-1B, USCIS, consulate and visa bulletin records, as JSON.",
      version: API_VERSION,
      description:
        "US immigration data from the Department of Labor, USCIS, the State Department and the immigration courts as JSON: PERM, prevailing wage, H-1B LCA, consulate, court and visa bulletin records. " +
        `Every answer names its source and the date it's true for, and AI assistants get the same reads as tools at ${MCP_URL} with no key.`,
      termsOfService: "https://permtracker.app/api-terms",
      contact: { name: "PERM Tracker", email: "support@permtracker.app", url: DEVELOPERS_URL },
      license: { name: "API terms; the data is CC BY 4.0", url: "https://permtracker.app/api-terms" },
    },
    externalDocs: { description: "The developer page: quick start, limits, errors, webhooks, SDKs and the MCP server.", url: DEVELOPERS_URL },
    servers: [{ url: API_BASE, description: "Production" }],
    tags: TAGS.map((t) => ({ name: t.name, description: t.description })),
    security: [{ bearer: [] }, { apiKeyHeader: [] }],
    components: {
      securitySchemes: {
        bearer: { type: "http", scheme: "bearer", description: "Your key, pt_live_... (or pt_test_... for the sandbox), from Settings > API keys, as Authorization: Bearer <key>." },
        apiKeyHeader: { type: "apiKey", in: "header", name: "X-API-Key", description: "The same key in an X-API-Key header, for clients that can't set Authorization." },
      },
      schemas,
      responses,
    },
    paths,
    webhooks: webhookOperations(),
  };
}

const SAMPLE_META = { source: "PERM Tracker", asOf: null, url: DEVELOPERS_URL };

/** The assistant tools at /mcp, for the docs. A test holds this list to the tools the server registers. */
export const MCP_TOOLS: { name: string; title: string; summary: string }[] = ASSISTANT_TOOLS.map((t) => ({
  name: t.name,
  title: t.title,
  summary: t.description.split(/[.:] /)[0]!.replace(/\.$/, "") + ".",
}));
