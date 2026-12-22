import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

// These checks cover the background read itself; the notices and office reads it adds are covered in caseAddresses.test.ts.
vi.mock("../src/uscis/flags", async (orig) => ({ ...(await orig<typeof import("../src/uscis/flags")>()), USCIS_ESTIMATE_READING: false, USCIS_NOTICE_READING: false }));

import { USCIS_BACKGROUND_READING } from "../src/uscis/flags";
import {
  KEEP_CONSENT_TEXT,
  KEEP_CONSENT_VERSION,
  KEEP_EVERY_MINUTES,
  NO_ANSWER_LINE,
  SEND_UNCHANGED_EVERY,
  USCIS_IDLE_MINUTES,
  keepActive,
  policyOf,
  probe,
  sessionAnswer,
  setConsent,
  setSwitch,
  shouldSchedule,
  signedIn,
  tick,
  type KeepOps,
} from "../src/uscis/keepReading";
import { USCIS_READING_PRIVACY_LINE } from "../src/uscis/policy";
import { DAY, HOUR, OFF, STATE_KEY, onCapture, policyFrom, type ReadingState } from "../src/uscis/reading";

// Made-up account data: every person, number and place is invented, and the receipt is the site's own example.
const ACCOUNT = {
  applicant: { firstName: "Jane", lastName: "Example", aNumber: "A123456789", dateOfBirth: "1990-01-01", email: "jane@example.com" },
  cases: [
    {
      receiptNumber: "IOE0000000000",
      formType: "I-485",
      status: "Case Was Received",
      updatedAt: "2026-12-08T15:12:00.000Z",
      events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" }],
    },
  ],
};
const MOVED = { ...ACCOUNT, cases: [{ ...ACCOUNT.cases[0]!, updatedAt: "2026-12-09T18:40:00.000Z" }] };
const IDENTIFIERS = /Jane|Example|A123456789|1990-01-01|jane@/;

const T0 = Date.UTC(2026, 11, 9, 15);
const MIN = 60_000;
const LIST = "/account/case-service/api/cases";
const ONE = "/account/case-service/api/cases/IOE0000000000";

/** Reading on, its consent line ticked and its switch on, with two addresses the person's own page asked. */
const READY: Partial<ReadingState> = {
  on: true,
  urls: [LIST, ONE],
  background: true,
  backgroundConsentAt: T0 - DAY,
  backgroundConsentVersion: KEEP_CONSENT_VERSION,
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const saved = () => json({ data: { ok: true, message: "Saved 1 receipt to your account." } });
const redirect = () => ({ type: "opaqueredirect", status: 0, headers: new Headers(), json: async () => ({}) }) as unknown as Response;

function memory(initial?: Partial<ReadingState>) {
  const m: Record<string, unknown> = initial ? { [STATE_KEY]: { ...OFF, ...initial } } : {};
  return {
    get: async (k: string) => ({ [k]: m[k] }),
    // As chrome.storage does: a copy, never the caller's object.
    set: async (items: Record<string, unknown>) => void Object.assign(m, JSON.parse(JSON.stringify(items))),
    state: () => m[STATE_KEY] as ReadingState,
  };
}

function fakeOps() {
  const o = {
    schedule: vi.fn(async () => undefined),
    unschedule: vi.fn(async () => undefined),
    notifySignedOut: vi.fn(async () => undefined),
    clearNotice: vi.fn(async () => undefined),
    badge: vi.fn(async () => undefined),
  };
  return o satisfies KeepOps;
}

/** A browser: its stored state, USCIS's answers, and permtracker.app's. */
function world(state: Partial<ReadingState>, uscis: (url: string) => Response | Promise<Response>, site: () => Response = saved) {
  const store = memory(state);
  let now = T0;
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => (url.startsWith("https://my.uscis.gov") ? uscis(url) : site()));
  const deps = { store, fetch, token: vi.fn(async (): Promise<string | null> => `pt_ext_${"a".repeat(40)}`), version: "2.1.0", now: () => now };
  const calls = (origin: string) => fetch.mock.calls.filter((c) => String(c[0]).startsWith(origin));
  return {
    store,
    fetch,
    deps,
    ops: fakeOps(),
    at: (t: number) => void (now = t),
    asked: () => calls("https://my.uscis.gov").map((c) => String(c[0]).slice("https://my.uscis.gov".length)),
    posts: (kind: string) => calls("https://permtracker.app").map((c) => JSON.parse(String(c[1]?.body))).filter((b) => b.do === kind),
    reset: () => fetch.mockClear(),
  };
}

describe("when the checks run", () => {
  it("only with reading on, the consent line ticked, the switch on, the build carrying it and the site allowing it", () => {
    const s = { ...OFF, ...READY } as ReadingState;
    expect(shouldSchedule(s, true)).toBe(true);
    expect(shouldSchedule({ ...s, background: false }, true)).toBe(false);
    expect(shouldSchedule({ ...s, backgroundConsentAt: null }, true)).toBe(false);
    expect(shouldSchedule({ ...s, on: false }, true)).toBe(false);
    expect(shouldSchedule(s, false)).toBe(false);
    expect(shouldSchedule({ ...s, policy: policyFrom({ background: false }) }, true)).toBe(false);
    expect(shouldSchedule({ ...s, session: "signed-out" }, true)).toBe(false);
    expect(keepActive({ ...s, session: "signed-out" }, true)).toBe(true);
  });

  it("the switch can't start them without the consent line; ticking the line starts them; the switch stops and starts them", async () => {
    const w = world({ on: true, urls: [LIST] }, () => json(ACCOUNT));
    await setSwitch(w.deps, w.ops, true, true);
    expect(w.store.state()).toMatchObject({ background: false, backgroundConsentAt: null });
    expect(w.ops.schedule).not.toHaveBeenCalled();

    await setConsent(w.deps, w.ops, true, true);
    expect(w.store.state()).toMatchObject({ background: true, backgroundConsentAt: T0, backgroundConsentVersion: KEEP_CONSENT_VERSION });
    expect(w.ops.schedule).toHaveBeenCalledOnce();
    expect(w.posts("session")).toEqual([{ do: "session", background: true, signedIn: null, consentVersion: KEEP_CONSENT_VERSION }]);

    await setSwitch(w.deps, w.ops, false, true);
    expect(w.store.state()).toMatchObject({ background: false, backgroundConsentAt: T0 });
    expect(w.ops.unschedule).toHaveBeenCalled();
    await setSwitch(w.deps, w.ops, true, true);
    expect(w.ops.schedule).toHaveBeenCalledTimes(2);

    await setConsent(w.deps, w.ops, false, true);
    expect(w.store.state()).toMatchObject({ background: false, backgroundConsentAt: null, backgroundConsentVersion: null });
    expect(w.asked()).toEqual([]);
  });

  it("a build without it never schedules, even with the consent ticked", async () => {
    const w = world({ on: true, urls: [LIST] }, () => json(ACCOUNT));
    await setConsent(w.deps, w.ops, true, false);
    expect(w.ops.schedule).not.toHaveBeenCalled();
    expect(w.ops.unschedule).toHaveBeenCalled();
  });
});

describe("nothing runs while it's off", () => {
  for (const [why, state, built] of [
    ["the switch off", { ...READY, background: false }, true],
    ["no consent", { ...READY, backgroundConsentAt: null }, true],
    ["reading off", { ...READY, on: false }, true],
    ["a build without it", READY, false],
  ] as const) {
    it(`asks USCIS nothing with ${why}, and takes the alarm down`, async () => {
      const w = world(state, () => json(ACCOUNT));
      await tick(w.deps, w.ops, built);
      expect(w.fetch).not.toHaveBeenCalled();
      expect(w.ops.unschedule).toHaveBeenCalledOnce();
      expect(w.ops.notifySignedOut).not.toHaveBeenCalled();
    });
  }

  it("asks USCIS nothing while this browser is signed out of PERM Tracker, or before the page showed an address", async () => {
    const w = world(READY, () => json(ACCOUNT));
    w.deps.token.mockResolvedValue(null);
    await tick(w.deps, w.ops, true);
    const v = world({ ...READY, urls: [] }, () => json(ACCOUNT));
    await tick(v.deps, v.ops, true);
    expect(w.fetch).not.toHaveBeenCalled();
    expect(v.fetch).not.toHaveBeenCalled();
  });
});

describe("each check", () => {
  it("asks the page's own addresses with the person's session, following no redirect", async () => {
    const w = world(READY, () => json(ACCOUNT));
    await tick(w.deps, w.ops, true);
    const init = w.fetch.mock.calls[0]![1];
    expect(init).toMatchObject({ method: "GET", credentials: "include", redirect: "manual", cache: "no-store" });
    expect(init).not.toHaveProperty("headers");
    expect(w.store.state()).toMatchObject({ session: "signed-in", sessionAt: T0, lastReadAt: T0, lastFullReadAt: T0 });
  });

  it("asks one address each time to keep the session, every address once an hour, and sends only what changed", async () => {
    let answer: unknown = ACCOUNT;
    // Each address answers in its own wrapper, so what was sent says which address it came from: no address is sent.
    const w = world(READY, (url) => json(url.endsWith(LIST) ? { list: answer } : { one: answer }));
    const sentFrom = () => w.posts("capture").map((b: { items: { body: Record<string, unknown> }[] }) => b.items.map((i) => ("list" in i.body ? LIST : ONE)));
    await tick(w.deps, w.ops, true);
    expect(w.asked()).toEqual([LIST, ONE]);
    expect(w.posts("capture")).toHaveLength(1);

    w.reset();
    w.at(T0 + KEEP_EVERY_MINUTES * MIN);
    await tick(w.deps, w.ops, true);
    expect(w.asked()).toEqual([LIST]);
    expect(w.posts("capture")).toEqual([]);

    w.reset();
    answer = MOVED;
    w.at(T0 + 2 * KEEP_EVERY_MINUTES * MIN);
    await tick(w.deps, w.ops, true);
    expect(sentFrom()).toEqual([[LIST]]);

    w.reset();
    w.at(T0 + HOUR);
    await tick(w.deps, w.ops, true);
    expect(w.asked()).toEqual([LIST, ONE]);
    expect(sentFrom()).toEqual([[ONE]]);

    w.reset();
    w.at(T0 + HOUR + SEND_UNCHANGED_EVERY);
    await tick(w.deps, w.ops, true);
    expect(sentFrom()).toEqual([[LIST, ONE]]);
    expect(w.ops.notifySignedOut).not.toHaveBeenCalled();
  });

  it("scrubs what it reads exactly as the person's own page read is scrubbed: no identifier leaves the browser", async () => {
    const w = world({ ...READY, urls: [LIST] }, () => json(ACCOUNT));
    await tick(w.deps, w.ops, true);
    const page = world({ on: true }, () => json(ACCOUNT));
    await onCapture(page.deps, LIST, ACCOUNT);
    const background = w.posts("capture");
    expect(background).toHaveLength(1);
    expect(background).toEqual(page.posts("capture"));
    expect(JSON.stringify(background)).not.toMatch(IDENTIFIERS);
    for (const c of w.fetch.mock.calls.filter((x) => String(x[0]).startsWith("https://permtracker.app"))) {
      expect(String(c[1]?.body)).not.toMatch(IDENTIFIERS);
    }
  });

  it("stops for good when the site refuses the save for good", async () => {
    const w = world(READY, () => json(ACCOUNT), () => json({ data: { ok: false, message: "Turned off in Settings." } }, 422));
    await tick(w.deps, w.ops, true);
    expect(w.store.state().on).toBe(false);
    expect(w.ops.unschedule).toHaveBeenCalled();
  });

  it("the site can read every address less often, never more, and turn it off", () => {
    expect(policyFrom({ fullReadEveryHours: 0.1 }).fullReadEvery).toBe(HOUR);
    expect(policyFrom({ fullReadEveryHours: 3 }).fullReadEvery).toBe(3 * HOUR);
    expect(policyFrom({ fullReadEveryHours: 999 }).fullReadEvery).toBe(DAY);
    expect(policyFrom({}).background).toBe(true);
    expect(policyFrom({ background: false }).background).toBe(false);
    // A timing saved by an older version has neither field: the defaults fill them.
    const old = { ...OFF, ...READY, policy: { refreshEvery: 4 * HOUR } } as unknown as ReadingState;
    expect(policyOf(old)).toMatchObject({ fullReadEvery: HOUR, background: true });
    expect(keepActive(old, true)).toBe(true);
  });
});

describe("signed out", () => {
  const answers: [string, () => Response][] = [
    ["a sign-in redirect", redirect],
    ["a 401", () => json({ error: "unauthorized" }, 401)],
    ["a 403", () => json({}, 403)],
    ["a sign-in page where JSON should be", () => new Response("<html>Sign in</html>", { headers: { "content-type": "text/html" } })],
  ];
  for (const [what, answer] of answers) {
    it(`${what} stops the checks, marks the badge, notifies once and tells the site`, async () => {
      const w = world(READY, answer);
      await tick(w.deps, w.ops, true);
      expect(w.asked()).toEqual([LIST]);
      expect(w.store.state()).toMatchObject({ session: "signed-out", sessionAt: T0, signedOutNoticeAt: T0, lastReadAt: null });
      expect(w.ops.unschedule).toHaveBeenCalled();
      expect(w.ops.badge).toHaveBeenCalled();
      expect(w.ops.notifySignedOut).toHaveBeenCalledOnce();
      expect(w.posts("session")).toEqual([{ do: "session", background: true, signedIn: false, consentVersion: KEEP_CONSENT_VERSION }]);
      expect(w.posts("capture")).toEqual([]);

      // An alarm that still fires, or the six-hourly wake: no request, no second notice.
      w.reset();
      w.at(T0 + KEEP_EVERY_MINUTES * MIN);
      await tick(w.deps, w.ops, true);
      expect(w.fetch).not.toHaveBeenCalled();
      expect(w.ops.notifySignedOut).toHaveBeenCalledOnce();
    });
  }

  it("never notifies twice for one sign-out, even when a visit to the sign-in page asks again", async () => {
    const w = world({ ...READY, session: "signed-out", signedOutNoticeAt: T0 - HOUR }, () => json({}, 401));
    await probe(w.deps, w.ops, true);
    expect(w.asked()).toEqual([LIST]);
    expect(w.ops.notifySignedOut).not.toHaveBeenCalled();
    expect(w.ops.schedule).not.toHaveBeenCalled();
    expect(w.store.state().session).toBe("signed-out");
  });

  const errors: [string, () => Response | Promise<Response>][] = [
    ["a network error", () => Promise.reject(new TypeError("Failed to fetch"))],
    ["a 404", () => json({}, 404)],
    ["a 429", () => json({}, 429)],
    ["a 500", () => json({}, 500)],
    ["a 503", () => new Response("down", { status: 503, headers: { "content-type": "text/html" } })],
  ];
  for (const [what, answer] of errors) {
    it(`${what} isn't a sign-out: no notice, and the next check tries again`, async () => {
      const w = world(READY, answer);
      await tick(w.deps, w.ops, true);
      expect(w.ops.notifySignedOut).not.toHaveBeenCalled();
      expect(w.ops.unschedule).not.toHaveBeenCalled();
      expect(w.store.state()).toMatchObject({ session: null, lastMessage: NO_ANSWER_LINE });
    });
  }

  it("reads each answer the way USCIS's own page does", () => {
    const h = (type: string) => new Headers({ "content-type": type });
    expect(sessionAnswer({ type: "basic", status: 200, headers: h("application/json; charset=utf-8") })).toBe("json");
    expect(sessionAnswer({ type: "opaqueredirect", status: 0, headers: h("") })).toBe("signed-out");
    expect(sessionAnswer({ type: "basic", status: 401, headers: h("application/json") })).toBe("signed-out");
    expect(sessionAnswer({ type: "basic", status: 200, headers: h("text/html") })).toBe("signed-out");
    expect(sessionAnswer({ type: "basic", status: 502, headers: h("text/html") })).toBe("error");
  });
});

describe("signing in again", () => {
  const OUT: Partial<ReadingState> = { ...READY, session: "signed-out", sessionAt: T0 - HOUR, signedOutNoticeAt: T0 - HOUR };

  it("the person's signed-in page load resumes the checks on its own, clears the notice and tells the site", async () => {
    const w = world(OUT, () => json(ACCOUNT));
    // As the service worker does when the page's own cases arrive: save them, then resume.
    await onCapture(w.deps, LIST, ACCOUNT);
    await signedIn(w.deps, w.ops, true);
    expect(w.store.state()).toMatchObject({ session: "signed-in", sessionAt: T0, signedOutNoticeAt: null, lastReadAt: T0 });
    expect(w.ops.schedule).toHaveBeenCalledOnce();
    expect(w.ops.clearNotice).toHaveBeenCalledOnce();
    expect(w.posts("session")).toEqual([{ do: "session", background: true, signedIn: true, consentVersion: KEEP_CONSENT_VERSION }]);

    // More cases from the same visit: nothing more to resume.
    await signedIn(w.deps, w.ops, true);
    expect(w.ops.clearNotice).toHaveBeenCalledOnce();
    expect(w.posts("session")).toHaveLength(1);
  });

  it("a visit whose page asks nothing of its own resumes once one address answers", async () => {
    const w = world(OUT, () => json(ACCOUNT));
    await probe(w.deps, w.ops, true);
    expect(w.asked()).toEqual([LIST]);
    expect(w.store.state().session).toBe("signed-in");
    expect(w.ops.schedule).toHaveBeenCalledOnce();
  });

  it("does nothing while the switch is off", async () => {
    const w = world({ ...OUT, background: false }, () => json(ACCOUNT));
    await signedIn(w.deps, w.ops, true);
    await probe(w.deps, w.ops, true);
    expect(w.ops.schedule).not.toHaveBeenCalled();
    expect(w.fetch).not.toHaveBeenCalled();
    expect(w.store.state().session).toBe("signed-out");
  });

  it("turning the switch on again starts fresh: the next check finds out", async () => {
    const w = world({ ...OUT, background: false }, () => json(ACCOUNT));
    await setSwitch(w.deps, w.ops, true, true);
    expect(w.store.state()).toMatchObject({ background: true, session: null, signedOutNoticeAt: null });
    expect(w.ops.schedule).toHaveBeenCalledOnce();
    expect(w.ops.clearNotice).toHaveBeenCalled();
  });
});

describe("the words and the build agree", () => {
  it("the consent line names the risk plainly, and the interval the build keeps", () => {
    expect(KEEP_CONSENT_TEXT).toBe(
      "Keep reading my USCIS account while its tab is closed. The extension asks USCIS for my cases every 10 minutes, which keeps me signed in. USCIS's terms may not allow that. USCIS could sign me out, ask me to sign in again, or close an account that uses a tool like this.",
    );
    expect(KEEP_CONSENT_TEXT).toContain(`every ${KEEP_EVERY_MINUTES} minutes`);
    // A check that runs one whole period late still lands inside USCIS's idle limit.
    expect(2 * KEEP_EVERY_MINUTES).toBeLessThanOrEqual(USCIS_IDLE_MINUTES);
  });

  /** Whether a privacy line describes reading while the tab is closed. */
  const describesIt = (line: string) => line.includes("Keep reading while the tab is closed") && line.includes(`every ${KEEP_EVERY_MINUTES} minutes`);

  it("goes on in the same release as its Privacy Policy line, never before or after", () => {
    expect(describesIt(USCIS_READING_PRIVACY_LINE)).toBe(USCIS_BACKGROUND_READING);
    const draft = readFileSync(join(__dirname, "../PRIVACY-CHANGE-DRAFT.md"), "utf8");
    expect(describesIt(draft)).toBe(true);
  });

  it("goes on only with the extension page naming the notifications it asks for", () => {
    const page = readFileSync(join(__dirname, "../../src/app/(site)/(public)/extension/page.tsx"), "utf8");
    expect(!USCIS_BACKGROUND_READING || page.includes('"Notifications"')).toBe(true);
  });
});
