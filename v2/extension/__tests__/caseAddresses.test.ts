import { describe, expect, it, vi } from "vitest";

import { captureBody } from "../src/uscis/capture";
import { USCIS_ESTIMATE_READING, USCIS_NOTICE_READING } from "../src/uscis/flags";
import { readsFromCapture } from "../../src/lib/extension/uscisRequest";
import { KEEP_CONSENT_VERSION, tick, type KeepOps } from "../src/uscis/keepReading";
import { USCIS_READING_PRIVACY_LINE } from "../src/uscis/policy";
import { DAY, HOUR, OFF, STATE_KEY, onCapture, refresh, save, type ReadingState } from "../src/uscis/reading";

// Each case's documents (its notices) and receipt details (its office), read for the cases the account itself lists.
// Made-up account data: every person and value is invented, and the receipts are from the IOE00000000xx family.
const R1 = "IOE0000000001";
const R2 = "IOE0000000002";
const ONE = `/account/case-service/api/cases/${R1}`;
const DOCS = (r: string) => `/account/case-service/api/cases/${r}/documents`;
const INFO = (r: string) => `/secure-messaging/api/case-service/receipt_info/${r}`;
const TIMES = (r: string, form = "I-485") => `/account/case-service/api/cases/${form}/processing_times/${r}`;
/** What a build reads past the page's own requests. */
const NOTICES = { notices: true, estimates: false };
const ALL = { notices: true, estimates: true };
const NONE = { notices: false, estimates: false };

const CASE = {
  data: {
    receiptNumber: R1,
    formType: "I-485",
    applicantName: "EXAMPLE, JANE",
    concurrentCases: [{ receiptNumber: R2 }],
    // A number under any other label is never read past the page.
    typedLookup: "IOE0000000099",
    events: [{ receiptNumber: R1, eventCode: "IAF", eventDateTime: "2026-03-04" }],
  },
};
const DOCUMENTS = {
  data: [
    { fileName: "Appointment Scheduled.pdf", contentId: "aB3dE5gH7jK9mN1pQ3sT5vX7zA9cE1gI3kM5oQ7sU9w", type: "Appointment Scheduled", createDate: "2026-06-19T23:44:40.100+0000", sourceType: "USCIS Generated" },
  ],
};
const TIMES_ANSWER = {
  data: {
    display_text: "Interview scheduled", milestone: 24, milestone_days_remaining: 6, ordered_display_text: ["Interview scheduled", "Case decision"],
    overall: 93, overall_days_remaining: 75, start_date: "2026-02-11", time_until_case_decision: "3 Months", applicant: "EXAMPLE, JANE", outside_normal_processing_time: false,
  },
};
const INFO_ANSWER = (r: string) => ({ data: { receipt_details: { receipt_number: r, form: "I-485", location: "NBC" } } });

const T0 = Date.UTC(2026, 11, 13, 15);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const saved = () => json({ data: { ok: true, message: "Saved." } });

function memory(initial?: Partial<ReadingState>) {
  const m: Record<string, unknown> = initial ? { [STATE_KEY]: { ...OFF, ...initial } } : {};
  return {
    get: async (k: string) => ({ [k]: m[k] }),
    set: async (items: Record<string, unknown>) => void Object.assign(m, JSON.parse(JSON.stringify(items))),
    state: () => m[STATE_KEY] as ReadingState,
  };
}

/** A browser: its stored state, USCIS's answers by address, and permtracker.app's. */
function world(state: Partial<ReadingState>, uscis: (path: string) => Response = answer) {
  const store = memory(state);
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => (url.startsWith("https://my.uscis.gov") ? uscis(url.slice("https://my.uscis.gov".length)) : saved()));
  const deps = { store, fetch, token: async () => `pt_ext_${"a".repeat(40)}`, version: "2.1.0", now: () => T0 };
  const calls = (origin: string) => fetch.mock.calls.filter((c) => String(c[0]).startsWith(origin));
  return {
    store,
    fetch,
    deps,
    asked: () => calls("https://my.uscis.gov").map((c) => String(c[0]).slice("https://my.uscis.gov".length)),
    inits: () => calls("https://my.uscis.gov").map((c) => c[1]),
    posts: () => calls("https://permtracker.app").map((c) => JSON.parse(String(c[1]?.body)) as { do: string; items: { body: unknown }[] }),
    /** Which address each answer sent came from, told by its body alone: no address leaves the browser. */
    sent: () =>
      calls("https://permtracker.app").flatMap((c) =>
        (JSON.parse(String(c[1]?.body)) as { items: Record<string, unknown>[] }).items.map((i) => {
          expect(Object.keys(i)).toEqual(["body"]);
          return addressOf(i.body);
        }),
      ),
  };
}

/** The address an answer came from, read from what it holds: a case, a case's documents, or its receipt details. */
function addressOf(body: unknown): string {
  const b = body as { receiptNumber?: string; documents?: unknown; processingTimes?: unknown; data?: { receiptNumber?: string; receipt_details?: { receipt_number?: string } } };
  if (b.documents && b.receiptNumber) return DOCS(b.receiptNumber);
  if (b.processingTimes && b.receiptNumber) return TIMES(b.receiptNumber);
  if (b.data?.receipt_details?.receipt_number) return INFO(b.data.receipt_details.receipt_number);
  if (b.data?.receiptNumber === R1) return ONE;
  return "unknown";
}

function answer(path: string): Response {
  if (path === ONE) return json(CASE);
  if (path.endsWith("/documents")) return json(DOCUMENTS);
  if (path.includes("/processing_times/")) return json(TIMES_ANSWER);
  if (path.includes("/receipt_info/")) return json(INFO_ANSWER(path.slice(path.lastIndexOf("/") + 1)));
  return json({}, 404);
}

function fakeOps(): KeepOps {
  return { schedule: vi.fn(async () => undefined), unschedule: vi.fn(async () => undefined), notifySignedOut: vi.fn(async () => undefined), clearNotice: vi.fn(async () => undefined), badge: vi.fn(async () => undefined) };
}

describe("the switch", () => {
  /** Whether a privacy line describes keeping each case's notices and its office. */
  const describesIt = (line: string) => line.includes("each notice USCIS sent") && line.includes("office holding");

  it("goes on in the same release as its Privacy Policy line, never before or after", () => {
    expect(describesIt(USCIS_READING_PRIVACY_LINE)).toBe(USCIS_NOTICE_READING);
  });

  it("the estimate's goes on the same way", () => {
    expect(USCIS_READING_PRIVACY_LINE.includes("It also reads USCIS's own estimate for each case: the days it gives and the step it says comes next.")).toBe(USCIS_ESTIMATE_READING);
  });
});

describe("what leaves the browser of those answers", () => {
  it("wraps a documents answer in its receipt and keeps each notice's type, source and day, never a file", () => {
    const body = captureBody(DOCS(R1), DOCUMENTS, NOTICES);
    expect(body).toEqual({ receiptNumber: R1, documents: { data: [{ type: "Appointment Scheduled", createDate: "2026-06-19T23:44:40.100+0000", sourceType: "USCIS Generated" }] } });
    expect(JSON.stringify(body)).not.toMatch(/\.pdf|contentId|aB3dE5/);
  });

  it("hands on nothing of a documents answer while the build doesn't read notices, or when nothing in it is kept", () => {
    expect(captureBody(DOCS(R1), DOCUMENTS, NONE)).toBeNull();
    expect(captureBody(DOCS(R1), { data: [{ fileName: "x.pdf", contentId: "abc" }] }, NOTICES)).toBeNull();
    expect(captureBody(DOCS(R1), { data: [] }, NOTICES)).toBeNull();
  });

  it("hands on a receipt detail as it came, scrubbed, and nothing when it answers null", () => {
    expect(captureBody(INFO(R1), INFO_ANSWER(R1), NOTICES)).toEqual(INFO_ANSWER(R1));
    expect(captureBody(INFO(R1), { data: null }, NOTICES)).toBeNull();
  });

  it("wraps an estimate in its receipt and keeps its counts and its steps' names, never a name under any label", () => {
    const body = captureBody(TIMES(R1), TIMES_ANSWER, ALL);
    expect(body).toEqual({
      receiptNumber: R1,
      processingTimes: { data: { display_text: "Interview scheduled", milestone: 24, milestone_days_remaining: 6, ordered_display_text: ["Interview scheduled", "Case decision"], overall: 93, overall_days_remaining: 75, start_date: "2026-02-11", outside_normal_processing_time: false } },
    });
    expect(JSON.stringify(captureBody(TIMES(R1), { data: { display_text: "Jane Example", overall_days_remaining: 75 } }, ALL))).not.toContain("Jane");
    expect(captureBody(TIMES(R1), TIMES_ANSWER, NOTICES)).toBeNull();
    expect(captureBody(TIMES(R1), { data: { applicant: "EXAMPLE, JANE" } }, ALL)).toBeNull();
  });

  it("reads on the site as that receipt's estimate from the day it came, and never as a received day of its own", () => {
    const [read, ...rest] = readsFromCapture([{ body: captureBody(ONE, CASE) }, { body: captureBody(TIMES(R1), TIMES_ANSWER, ALL) }], "2026-12-20").filter((r) => r.receipt === R1);
    expect(rest).toEqual([]);
    expect(read).toMatchObject({ form: "I-485", receivedOn: null, estimate: { on: "2026-12-20", days: 75, stepDays: 6, step: "Interview scheduled" } });
    expect(readsFromCapture([{ body: captureBody(TIMES(R1), TIMES_ANSWER, ALL) }], "2026-12-20")).toEqual([
      { receipt: R1, form: null, status: null, receivedOn: null, updates: [], estimate: { on: "2026-12-20", days: 75, stepDays: 6, step: "Interview scheduled" } },
    ]);
  });
});

describe("reading them with the page's own refresh", () => {
  const ready: Partial<ReadingState> = { on: true, urls: [ONE], lastReadAt: T0 - 5 * HOUR, lastVisitAt: T0 - HOUR };

  it("reads each listed case's documents and receipt details once, the same request as the page's, and saves them all", async () => {
    const w = world(ready);
    await refresh(w.deps, "visit", NOTICES);
    expect(w.asked()).toEqual([ONE, DOCS(R1), INFO(R1), DOCS(R2), INFO(R2)]);
    for (const init of w.inits()) expect(init).toMatchObject({ method: "GET", credentials: "include", redirect: "manual", cache: "no-store" });
    const items = w.posts().flatMap((p) => p.items);
    expect(w.sent()).toEqual([ONE, DOCS(R1), INFO(R1), DOCS(R2), INFO(R2)]);
    expect(JSON.stringify(items)).not.toMatch(/JANE|EXAMPLE|\.pdf|case-service|secure-messaging/);
    expect(w.asked().some((p) => p.includes("IOE0000000099"))).toBe(false);
    expect(w.store.state()).toMatchObject({ lastReadAt: T0, urls: [ONE] });
  });

  it("asks neither while the build doesn't read notices", async () => {
    const w = world(ready);
    await refresh(w.deps, "visit", NONE);
    expect(w.asked()).toEqual([ONE]);
  });

  it("asks the estimate too, for a listed case whose form the account names, and saves it", async () => {
    const w = world(ready);
    await refresh(w.deps, "visit", ALL);
    expect(w.asked()).toEqual([ONE, DOCS(R1), INFO(R1), TIMES(R1), DOCS(R2), INFO(R2)]);
    expect(w.sent()).toContain(TIMES(R1));
    expect(w.store.state().urls).toEqual([ONE]);
  });

  it("stops at a refusal on one of them without calling the person signed out or waiting longer", async () => {
    for (const refusal of [json({ error: "Access Denied" }, 403), json({}, 429), new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } })]) {
      const w = world(ready, (p) => (p === ONE ? json(CASE) : refusal));
      await refresh(w.deps, "visit", NOTICES);
      expect(w.asked()).toEqual([ONE, DOCS(R1)]);
      expect(w.store.state()).toMatchObject({ lastReadAt: T0, backoff: 0, nextTryAt: null });
      expect(w.sent()).toEqual([ONE]);
    }
  });

  it("skips an address with nothing for that case and reads the rest", async () => {
    const w = world(ready, (p) => (p === DOCS(R1) ? new Response(null, { status: 204 }) : answer(p)));
    await refresh(w.deps, "visit", NOTICES);
    expect(w.sent()).toEqual([ONE, INFO(R1), DOCS(R2), INFO(R2)]);
  });
});

describe("saving", () => {
  it("goes in turns of the site's eight answers a save, and stops at the first refusal", async () => {
    const items = Array.from({ length: 11 }, (_, i) => ({ url: `/account/case-service/api/cases/IOE00000000${String(10 + i)}`, body: { receiptNumber: `IOE00000000${String(10 + i)}` } }));
    const w = world({ on: true });
    const r = await save(w.deps, items);
    expect(r.ok).toBe(true);
    expect(w.posts().map((p) => p.items.length)).toEqual([8, 3]);
  });

  it("remembers a page's own address, never a case's documents or receipt details", async () => {
    const w = world({ on: true, urls: [ONE] });
    await onCapture(w.deps, DOCS(R1), captureBody(DOCS(R1), DOCUMENTS, NOTICES));
    expect(w.posts()).toHaveLength(1);
    expect(w.store.state().urls).toEqual([ONE]);
  });
});

describe("reading them while the tab is closed", () => {
  const READY: Partial<ReadingState> = { on: true, urls: [ONE], background: true, backgroundConsentAt: T0 - DAY, backgroundConsentVersion: KEEP_CONSENT_VERSION };

  it("asks them on a check that asks every address, never on the check that keeps the session signed in", async () => {
    const full = world(READY);
    await tick(full.deps, fakeOps(), true, NOTICES);
    expect(full.asked()).toEqual([ONE, DOCS(R1), INFO(R1), DOCS(R2), INFO(R2)]);
    expect(Object.keys(full.store.state().sent).sort()).toEqual([ONE, DOCS(R1), DOCS(R2), INFO(R1), INFO(R2)].sort());

    const keep = world({ ...READY, lastFullReadAt: T0 - 10 * 60_000 });
    await tick(keep.deps, fakeOps(), true, NOTICES);
    expect(keep.asked()).toEqual([ONE]);
  });

  it("never signs the person out on their refusal alone", async () => {
    const w = world(READY, (p) => (p === ONE ? json(CASE) : json({}, 401)));
    const ops = fakeOps();
    await tick(w.deps, ops, true, NOTICES);
    expect(w.store.state().session).toBe("signed-in");
    expect(ops.notifySignedOut).not.toHaveBeenCalled();
  });
});
