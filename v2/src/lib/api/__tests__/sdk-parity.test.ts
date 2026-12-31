/**
 * Both SDKs wrap every operation the API has.
 *
 * The SDKs are their own packages and can't import the registry, so this holds them to it from outside: an
 * operation added to the registry needs a method in each SDK and a line here, or this fails.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ALL_ENDPOINTS, API_VERSION } from "../openapi";
import { WEBHOOK_EVENTS } from "@convex/lib/webhookSign";

const ROOT = join(__dirname, "..", "..", "..", "..");
const JS = readFileSync(join(ROOT, "sdk", "src", "index.ts"), "utf8");
const PY = readFileSync(join(ROOT, "sdk-python", "permtracker", "__init__.py"), "utf8");

/** Each operation's method in the JavaScript SDK and in the Python one. */
const METHODS: Record<string, { js: string; py: string }> = {
  getCase: { js: "case", py: "case" },
  findCases: { js: "findCases", py: "find_cases" },
  estimateDecision: { js: "estimate", py: "estimate" },
  getQueue: { js: "queue", py: "queue" },
  getVisaBulletin: { js: "visaBulletin", py: "visa_bulletin" },
  getUscisFilingCharts: { js: "uscisCharts", py: "uscis_charts" },
  getCitizenshipWaits: { js: "n400Offices", py: "n400_offices" },
  getAirportWaits: { js: "airportWaits", py: "airport_waits" },
  getImmigrationPrograms: { js: "programs", py: "programs" },
  getAccountNextCodes: { js: "accountNextCodes", py: "account_next_codes" },
  getAccountUpdates: { js: "accountUpdates", py: "account_updates" },
  getBorderWaits: { js: "borderWaits", py: "border_waits" },
  searchEmployers: { js: "employers", py: "employers" },
  getEmployer: { js: "employer", py: "employer" },
  searchLawFirms: { js: "lawFirms", py: "law_firms" },
  getLawFirm: { js: "lawFirm", py: "law_firm" },
  searchOccupations: { js: "occupations", py: "occupations" },
  getOccupation: { js: "occupation", py: "occupation" },
  lookupEmployer: { js: "lookupEmployer", py: "lookup_employer" },
  lookupSoc: { js: "lookupSoc", py: "lookup_soc" },
  lookupAnswer: { js: "lookupAnswer", py: "lookup_answer" },
  lookupUscisForm: { js: "uscisForm", py: "uscis_form" },
  getReceiptBlocks: { js: "receiptBlocks", py: "receipt_blocks" },
  getReceiptBlock: { js: "receiptBlock", py: "receipt_block" },
  getCases: { js: "cases", py: "cases" },
  getReceiptStatus: { js: "receiptStatus", py: "receipt_status" },
  getReceiptMonths: { js: "receiptMonths", py: "receipt_months" },
  getUscisPetitions: { js: "i140Figures", py: "i140_figures" },
  getUscisAdjustments: { js: "i485Figures", py: "i485_figures" },
  listConsulates: { js: "consulates", py: "consulates" },
  getConsulate: { js: "consulate", py: "consulate" },
  listCourts: { js: "courts", py: "courts" },
  getCourt: { js: "court", py: "court" },
  listJudges: { js: "judges", py: "judges" },
  getJudge: { js: "judge", py: "judge" },
  listRecordLists: { js: "recordLists", py: "record_lists" },
  searchRecords: { js: "records", py: "records" },
  getTimelines: { js: "timelines", py: "timelines" },
  getUscisStepTimes: { js: "stepTimes", py: "step_times" },
  getUscisProcessingTimes: { js: "processingTimes", py: "processing_times" },
  getLcaWages: { js: "lcaWages", py: "lca_wages" },
  getWageLevels: { js: "wageLevels", py: "wage_levels" },
  getUscisAsylum: { js: "asylumFigures", py: "asylum_figures" },
  getUscisRelatives: { js: "i130Figures", py: "i130_figures" },
  getUscisDecisions: { js: "decisions", py: "decisions" },
  getUscisMonthSoFar: { js: "monthSoFar", py: "month_so_far" },
  getUscisPremium: { js: "premium", py: "premium" },
  calculateDate: { js: "calculateDate", py: "calculate_date" },
  calculateCspaAge: { js: "calculateDate", py: "calculate_date" },
  calculateAsylumClock: { js: "calculateDate", py: "calculate_date" },
  calculateUnlawfulPresence: { js: "calculateDate", py: "calculate_date" },
  calculateJobChange: { js: "calculateDate", py: "calculate_date" },
  searchGroups: { js: "groups", py: "groups" },
  getGroup: { js: "group", py: "group" },
  getSixYearLimit: { js: "h1bLimit", py: "h1b_limit" },
  getUscisRfeRates: { js: "rfeRates", py: "rfe_rates" },
  getUscisQuarterlyFigures: { js: "quarterlyFigures", py: "quarterly_figures" },
  getAccuracy: { js: "accuracy", py: "accuracy" },
  exportRecords: { js: "export", py: "export" },
  listWebhooks: { js: "webhooks", py: "webhooks" },
  createWebhook: { js: "createWebhook", py: "create_webhook" },
  deleteWebhook: { js: "deleteWebhook", py: "delete_webhook" },
  listWebhookDeliveries: { js: "webhookDeliveries", py: "webhook_deliveries" },
  resendWebhookDelivery: { js: "resendDelivery", py: "resend_delivery" },
  testWebhook: { js: "testWebhook", py: "test_webhook" },
  rotateWebhookSecret: { js: "rotateWebhookSecret", py: "rotate_webhook_secret" },
  listWatches: { js: "watches", py: "watches" },
  createWatch: { js: "watch", py: "watch" },
  deleteWatch: { js: "unwatch", py: "unwatch" },
  getMe: { js: "me", py: "me" },
  getHealth: { js: "health", py: "health" },
};

describe("the SDKs cover the API", () => {
  it("has a line here for every operation in the registry, and no line for one that's gone", () => {
    expect(Object.keys(METHODS).sort()).toEqual(ALL_ENDPOINTS.map((e) => e.id).sort());
  });

  it("has each operation's method in the JavaScript SDK, calling its path", () => {
    for (const e of ALL_ENDPOINTS) {
      const name = METHODS[e.id]!.js;
      expect(new RegExp(`^  (?:async )?${name}\\(`, "m").test(JS), `${e.id}: sdk/src/index.ts has no ${name}()`).toBe(true);
      const stem = e.path.split("{")[0]!.replace(/\/$/, "");
      expect(JS.includes(`"${stem}`) || JS.includes(`\`${stem}`), `${e.id}: no call to ${stem}`).toBe(true);
    }
  });

  it("has each operation's method in the Python SDK, calling its path", () => {
    for (const e of ALL_ENDPOINTS) {
      const name = METHODS[e.id]!.py;
      expect(new RegExp(`^    def ${name}\\(`, "m").test(PY), `${e.id}: sdk-python has no ${name}()`).toBe(true);
      const stem = e.path.split("{")[0]!.replace(/\/$/, "");
      expect(PY.includes(`"${stem}`), `${e.id}: no call to ${stem}`).toBe(true);
    }
  });

  it("keeps the two SDKs on one version", () => {
    const js = /export const VERSION = "([\d.]+)"/.exec(JS)?.[1];
    const py = /__version__ = "([\d.]+)"/.exec(PY)?.[1];
    expect(js).toBeTruthy();
    expect(py).toBe(js);
    expect(readFileSync(join(ROOT, "sdk", "package.json"), "utf8")).toContain(`"version": "${js}"`);
    expect(readFileSync(join(ROOT, "sdk-python", "pyproject.toml"), "utf8")).toContain(`version = "${js}"`);
    // The API's own version is a different number, and says so in the registry.
    expect(API_VERSION).toMatch(/^1\./);
  });

  it("lists every webhook event an endpoint can ask for, in the API's order, in both SDKs", () => {
    const js = /export const WEBHOOK_EVENTS = \[([^\]]*)\]/.exec(JS)?.[1] ?? "";
    const py = /^WEBHOOK_EVENTS = \(([^)]*)\)/m.exec(PY)?.[1] ?? "";
    const names = (text: string) => [...text.matchAll(/"([a-z_.]+)"/g)].map((m) => m[1]);
    expect(names(js)).toEqual([...WEBHOOK_EVENTS]);
    expect(names(py)).toEqual([...WEBHOOK_EVENTS]);
  });
});
