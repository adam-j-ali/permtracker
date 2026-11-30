import { describe, expect, it, vi } from "vitest";

import { capturable, cleanReads, readsFrom } from "../src/uscis/capture";
import {
  BACKOFF_MAX,
  BACKOFF_MIN,
  HOUR,
  LIVE_WINDOW,
  OFF,
  REFRESH_EVERY,
  STALE_AFTER,
  STATE_KEY,
  answerKind,
  markVisit,
  mayRefresh,
  nextBackoff,
  nudgeDue,
  onCapture,
  refresh,
  type ReadingState,
} from "../src/uscis/reading";
import { USCIS_KEEP_ALIVE, USCIS_READING_ENABLED } from "../src/uscis/flags";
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
  it("reading is on with its Privacy Policy line, and there is no keep-alive", () => {
    expect(USCIS_READING_ENABLED).toBe(true);
    expect(USCIS_KEEP_ALIVE).toBe(false);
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
  it("keeps receipts, forms, statuses and dates, and no identifier", () => {
    const reads = readsFrom(ACCOUNT);
    expect(reads).toEqual([
      { receipt: "IOE0000000000", form: "I-485", status: "Case Was Received", receivedOn: "2026-03-01", updates: [{ on: "2026-03-04", code: "IAF" }] },
    ]);
    expect(JSON.stringify(reads)).not.toMatch(/Jane|Example|A123456789|1990-01-01|jane@/);
    expect(readsFrom({ hello: "world" })).toEqual([]);
  });

  it("holds what the page hands on to its shape again, in the service worker", () => {
    const reads = readsFrom(ACCOUNT);
    expect(cleanReads(reads)).toEqual(reads);
    expect(cleanReads([{ receipt: "Jane Example", updates: [] }, { receipt: "IOE0000000000", form: "Jane", updates: [{ on: "1990-01-01x" }] }, "x"])).toEqual([
      { receipt: "IOE0000000000", form: null, status: null, receivedOn: null, updates: [] },
    ]);
    expect(cleanReads({ not: "a list" })).toEqual([]);
  });

  it("reads only the page's own GET answers in JSON, on the account's own site", () => {
    const o = "https://my.uscis.gov";
    expect(capturable("/account/api/cases?x=1", o, "GET", "application/json; charset=utf-8")).toBe("/account/api/cases?x=1");
    expect(capturable("https://my.uscis.gov/a", o, "POST", "application/json")).toBeNull();
    expect(capturable("https://example.com/a", o, "GET", "application/json")).toBeNull();
    expect(capturable("/a", o, "GET", "text/html")).toBeNull();
  });
});

describe("saving what the person's page received", () => {
  it("saves the stripped reads through the one path and remembers the request", async () => {
    const store = memory({ on: true });
    const d = deps(store, async () => saved());
    await onCapture(d, "/account/api/cases", readsFrom(ACCOUNT));
    const [url, init] = d.fetch.mock.calls[0]!;
    expect(url).toBe("https://permtracker.app/api/extension/uscis");
    expect(String(init?.body)).not.toMatch(/Jane|A123456789/);
    expect(JSON.parse(String(init?.body))).toMatchObject({ do: "save", reads: [{ receipt: "IOE0000000000" }] });
    expect(store.state()).toMatchObject({ urls: ["/account/api/cases"], lastReadAt: T0, lastVisitAt: T0 });
  });

  it("does nothing while reading is off", async () => {
    const store = memory();
    const d = deps(store, async () => saved());
    await onCapture(d, "/account/api/cases", readsFrom(ACCOUNT));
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
