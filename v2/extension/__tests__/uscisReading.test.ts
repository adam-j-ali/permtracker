import { describe, expect, it, vi } from "vitest";

import { scrubAccount } from "../../src/lib/uscis/scrub";
import { capturable, caseBody, cleanItems } from "../src/uscis/capture";
import {
  BACKOFF_MAX,
  BACKOFF_MIN,
  DEFAULT_POLICY,
  DAY,
  HOUR,
  LIVE_WINDOW,
  OFF,
  REFRESH_EVERY,
  STALE_AFTER,
  STATE_KEY,
  answerKind,
  forgetReading,
  markVisit,
  mayRefresh,
  nextBackoff,
  nudgeDue,
  onCapture,
  policyFrom,
  refresh,
  type ReadingState,
} from "../src/uscis/reading";
import { USCIS_READING_ENABLED } from "../src/uscis/flags";
import { EXTENSION_TOKEN_PRIVACY_LINE, USCIS_READING_PRIVACY_LINE } from "../src/uscis/policy";

// Made-up account data: every person, number and place is invented, and the receipts are the site's own examples.
const ACCOUNT = {
  applicant: { firstName: "Jane", lastName: "Example", aNumber: "A123456789", dateOfBirth: "1990-01-01", email: "jane@example.com" },
  cases: [
    {
      receiptNumber: "IOE0000000000",
      formType: "I-485",
      status: "Case Was Received",
      submissionDate: "2026-03-01",
      updatedAt: "2026-12-08T15:12:00.000Z",
      events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" }],
    },
  ],
};

const T0 = Date.UTC(2026, 10, 29, 20);

function memory(initial?: Partial<ReadingState>) {
  const m: Record<string, unknown> = initial ? { [STATE_KEY]: { ...OFF, ...initial } } : {};
  return {
    m,
    get: async (k: string) => ({ [k]: m[k] }),
    set: async (items: Record<string, unknown>) => void Object.assign(m, items),
    state: () => m[STATE_KEY] as ReadingState,
  };
}

const saved = () => new Response(JSON.stringify({ data: { ok: true, message: "Saved 1 receipt to your account." } }));

function deps(store: ReturnType<typeof memory>, fetch: (url: string, init?: RequestInit) => Promise<Response>, now = T0) {
  return { store, fetch: vi.fn(fetch), token: async () => `pt_ext_${"a".repeat(40)}`, version: "2.0.0", now: () => now };
}

describe("the switches", () => {
  // Reading while the tab is closed goes on only with its own policy line: keepReading.test.ts holds the two together.
  it("reading is on with its Privacy Policy line", () => {
    expect(USCIS_READING_ENABLED).toBe(true);
  });
});

describe("the policy's words and the build agree", () => {
  it("names the refresh the build does: a visit, or two hours after one, at most once every four hours", () => {
    expect(LIVE_WINDOW).toBe(2 * HOUR);
    expect(REFRESH_EVERY).toBe(4 * HOUR);
    expect(USCIS_READING_PRIVACY_LINE).toContain(
      "reads it again when you open your account, or within two hours of your own visit, no more than once every four hours",
    );
    expect(USCIS_READING_PRIVACY_LINE).not.toMatch(/once a day/);
  });

  it("names the sign-in token's fingerprint and its lifetime", () => {
    expect(EXTENSION_TOKEN_PRIVACY_LINE).toBe(
      "If you sign in to our Chrome extension, we keep a fingerprint of that browser's sign-in token (its SHA-256 hash), the extension it went to and when it stops, until you sign out or 180 days pass.",
    );
  });
});

describe("capture", () => {
  it("keeps receipts, forms, statuses, codes, dates and timestamps, and no identifier", () => {
    const body = caseBody(ACCOUNT);
    expect(body).toEqual({
      cases: [
        {
          receiptNumber: "IOE0000000000",
          formType: "I-485",
          status: "Case Was Received",
          submissionDate: "2026-03-01",
          updatedAt: "2026-12-08T15:12:00.000Z",
          events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" }],
        },
      ],
    });
    expect(JSON.stringify(body)).not.toMatch(/Jane|Example|A123456789|1990-01-01|jane@/);
    expect(caseBody({ hello: "world" })).toBeNull();
  });

  it("scrubs again in the service worker, whatever the page handed on", () => {
    expect(cleanItems([{ url: "/account/api/cases", body: ACCOUNT }])).toEqual([{ url: "/account/api/cases", body: caseBody(ACCOUNT) }]);
    expect(cleanItems([{ url: "https://evil.example/", body: ACCOUNT }, { url: "/a", body: { name: "Jane" } }, "x"])).toEqual([]);
    expect(cleanItems({ not: "a list" })).toEqual([]);
  });

  it("reads only the page's own GET answers in JSON, on the account's own site", () => {
    const o = "https://my.uscis.gov";
    expect(capturable("/account/api/cases?x=1", o, "GET", "application/json; charset=utf-8")).toBe("/account/api/cases?x=1");
    expect(capturable("https://my.uscis.gov/a", o, "POST", "application/json")).toBeNull();
    expect(capturable("https://example.com/a", o, "GET", "application/json")).toBeNull();
    expect(capturable("/a", o, "GET", "text/html")).toBeNull();
  });
});

describe("the site's timing", () => {
  it("can make reading gentler, never harder on the person's account", () => {
    expect(policyFrom({ refreshEveryHours: 1, liveWindowHours: 10, backoffMinHours: 0, backoffMaxHours: 0, staleAfterHours: 1 })).toEqual({
      ...DEFAULT_POLICY,
      staleAfter: DAY,
    });
    expect(policyFrom({ refreshEveryHours: 8, liveWindowHours: 1, backoffMinHours: 12, backoffMaxHours: 999 })).toEqual({
      ...DEFAULT_POLICY,
      refreshEvery: 8 * HOUR,
      liveWindow: HOUR,
      backoffMin: 12 * HOUR,
      backoffMax: 14 * DAY,
    });
    expect(policyFrom("nonsense")).toEqual(DEFAULT_POLICY);
    const gentle = { ...OFF, on: true, urls: ["/a"], lastReadAt: T0 - 5 * HOUR, lastVisitAt: T0 - HOUR, policy: policyFrom({ refreshEveryHours: 8 }) };
    expect(mayRefresh(gentle, T0, "visit").why).toBe("read recently");
  });
});

describe("saving what the person's page received", () => {
  it("saves the stripped reads through the one path and remembers the request", async () => {
    const store = memory({ on: true });
    const d = deps(store, async () => saved());
    await onCapture(d, "/account/api/cases", caseBody(ACCOUNT));
    const [url, init] = d.fetch.mock.calls[0]!;
    expect(url).toBe("https://permtracker.app/api/extension/uscis");
    expect(String(init?.body)).not.toMatch(/Jane|A123456789|1990-01-01/);
    expect(JSON.parse(String(init?.body))).toEqual({ do: "capture", items: [{ body: caseBody(ACCOUNT) }] });
    // The address it read, kept here for the next refresh, never leaves the browser.
    expect(store.state()).toMatchObject({ urls: ["/account/api/cases"], lastReadAt: T0, lastVisitAt: T0 });
  });

  it("hands on only the allowlist's keys and values: each answer's body, already scrubbed, and no address or query", async () => {
    const store = memory({ on: true });
    const d = deps(store, async () => saved());
    await onCapture(d, "/account/case-service/api/cases?receipt=IOE0000000000&name=Jane", caseBody(ACCOUNT));
    const sent = JSON.parse(String(d.fetch.mock.calls[0]![1]?.body)) as { do: string; items: Record<string, unknown>[] };
    expect(Object.keys(sent).sort()).toEqual(["do", "items"]);
    for (const item of sent.items) {
      expect(Object.keys(item)).toEqual(["body"]);
      expect(scrubAccount(item.body)).toEqual(item.body);
    }
    expect(JSON.stringify(sent)).not.toMatch(/case-service|name=|Jane/);
  });

  it("keeps the site's timing from its answer, held to the limits", async () => {
    const store = memory({ on: true });
    const answer = new Response(JSON.stringify({ data: { ok: true, message: "Saved.", policy: { refreshEveryHours: 6, liveWindowHours: 5 } } }));
    await onCapture(deps(store, async () => answer), "/account/api/cases", caseBody(ACCOUNT));
    expect(store.state().policy).toMatchObject({ refreshEvery: 6 * HOUR, liveWindow: LIVE_WINDOW });
  });

  it("does nothing while reading is off", async () => {
    const store = memory();
    const d = deps(store, async () => saved());
    await onCapture(d, "/account/api/cases", caseBody(ACCOUNT));
    expect(d.fetch).not.toHaveBeenCalled();
  });
});

describe("the refresh", () => {
  const ready: Partial<ReadingState> = { on: true, urls: ["/account/api/cases"], lastReadAt: T0 - 5 * HOUR, lastVisitAt: T0 - HOUR };

  it("runs at most once every few hours, and on a wake only while the person's own visit is recent", () => {
    expect(mayRefresh({ ...OFF, ...ready }, T0, "wake").ok).toBe(true);
    expect(mayRefresh({ ...OFF, ...ready, lastReadAt: T0 - REFRESH_EVERY + 1 }, T0, "visit").why).toBe("read recently");
    expect(mayRefresh({ ...OFF, ...ready, lastVisitAt: T0 - LIVE_WINDOW - 1 }, T0, "wake").why).toBe("no live session");
    expect(mayRefresh({ ...OFF, ...ready, lastVisitAt: T0 - LIVE_WINDOW - 1 }, T0, "visit").ok).toBe(true);
    expect(mayRefresh({ ...OFF, ...ready, nextTryAt: T0 + 1 }, T0, "visit").why).toBe("waiting after a refusal");
    expect(mayRefresh({ ...OFF, ...ready, on: false }, T0, "visit").ok).toBe(false);
  });

  it("can't hold a session open: after a refresh, the next wake falls outside the visit's window", () => {
    const after = { ...OFF, ...ready, lastReadAt: T0 };
    expect(mayRefresh(after, T0 + REFRESH_EVERY, "wake").why).toBe("no live session");
  });

  it("repeats the page's own request with its cookies, follows no redirect, and saves", async () => {
    const store = memory(ready);
    const d = deps(store, async (url) =>
      url.startsWith("https://my.uscis.gov") ? new Response(JSON.stringify(ACCOUNT), { headers: { "content-type": "application/json" } }) : saved(),
    );
    await refresh(d, "wake");
    const [url, init] = d.fetch.mock.calls[0]!;
    expect(url).toBe("https://my.uscis.gov/account/api/cases");
    expect(init).toMatchObject({ method: "GET", credentials: "include", redirect: "manual" });
    expect(d.fetch.mock.calls.map((c) => String(c[0]))).toEqual(["https://my.uscis.gov/account/api/cases", "https://permtracker.app/api/extension/uscis"]);
    expect(store.state().lastReadAt).toBe(T0);
  });

  it("stops at a sign-in page, a refusal or an error, saves nothing, and waits longer each time", async () => {
    for (const answer of [
      new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } }),
      new Response("{}", { status: 403, headers: { "content-type": "application/json" } }),
    ]) {
      const store = memory({ ...ready, backoff: BACKOFF_MIN });
      const d = deps(store, async () => answer);
      await refresh(d, "visit");
      expect(d.fetch).toHaveBeenCalledOnce();
      expect(store.state()).toMatchObject({ backoff: 2 * BACKOFF_MIN, nextTryAt: T0 + 2 * BACKOFF_MIN, lastReadAt: ready.lastReadAt });
    }
    expect(nextBackoff(0)).toBe(BACKOFF_MIN);
    expect(nextBackoff(BACKOFF_MAX)).toBe(BACKOFF_MAX);
    expect(answerKind({ type: "opaqueredirect", status: 0, headers: new Headers() })).toBe("stop");
  });

  it("starts fresh on the person's own visit", async () => {
    const store = memory({ ...ready, backoff: BACKOFF_MAX, nextTryAt: T0 + BACKOFF_MAX });
    await markVisit(deps(store, async () => saved()));
    expect(store.state()).toMatchObject({ backoff: 0, nextTryAt: null, lastVisitAt: T0 });
  });
});

describe("signing out of PERM Tracker in this browser", () => {
  it("forgets everything reading kept here, so the next account to sign in starts from nothing", async () => {
    const store = memory({
      on: true,
      urls: ["/account/api/cases"],
      lastReadAt: T0,
      lastMessage: "Saved 1 receipt to your account.",
      background: true,
      backgroundConsentAt: T0,
      backgroundConsentVersion: "2026-11-29",
      session: "signed-in",
      sent: { "/account/api/cases": "abc" },
      nudgeOn: false,
    });
    await forgetReading(store);
    expect(store.state()).toEqual(OFF);
  });
});

describe("the weekly nudge", () => {
  const stale: ReadingState = { ...OFF, on: true, lastReadAt: T0 - STALE_AFTER - 1 };
  it("is due once a week when the details are over a week old, and can be turned off", () => {
    expect(nudgeDue(stale, T0)).toBe(true);
    expect(nudgeDue({ ...stale, nudgeShownAt: T0 - HOUR }, T0)).toBe(false);
    expect(nudgeDue({ ...stale, nudgeOn: false }, T0)).toBe(false);
    expect(nudgeDue({ ...stale, lastReadAt: T0 - HOUR }, T0)).toBe(false);
    expect(nudgeDue({ ...stale, on: false }, T0)).toBe(false);
  });
});
