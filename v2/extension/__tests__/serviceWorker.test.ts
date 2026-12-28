import { afterEach, describe, expect, it, vi } from "vitest";

import { SIGN_IN_MESSAGE, TOKEN_KEY } from "../src/account";
import { KEEP_MESSAGE, TURN_ON_PENDING } from "../src/uscis/control";
import { KEEP_ALARM, KEEP_CONSENT_VERSION, KEEP_EVERY_MINUTES, NOTICE_ID } from "../src/uscis/keepReading";
import { DAY, OFF, STATE_KEY, type ReadingState } from "../src/uscis/reading";

// The service worker's wiring, run against a stand-in for Chrome, with reading while the tab is closed built in. The
// real build's switch decides only whether this wiring exists; the rules behind it are keepReading.test.ts's.
vi.mock("../src/uscis/flags", async (importOriginal) => ({ ...(await importOriginal<typeof import("../src/uscis/flags")>()), USCIS_BACKGROUND_READING: true }));

const ID = "abcdefghijklmnopabcdefghijklmnop";
const LIST = "/account/case-service/api/cases";
const ACCOUNT = { applicant: { firstName: "Jane", aNumber: "A123456789" }, cases: [{ receiptNumber: "IOE0000000000", formType: "I-485", status: "Case Was Received" }] };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

type Listener = (...args: never[]) => unknown;

async function startWorker(state: Partial<ReadingState>, uscis: () => Response, { granted = true, signedIn = true } = {}) {
  const on = { message: [] as Listener[], alarm: [] as Listener[], startup: [] as Listener[], installed: [] as Listener[], clicked: [] as Listener[], button: [] as Listener[], added: [] as Listener[] };
  const add = (k: keyof typeof on) => ({ addListener: (f: Listener) => void on[k].push(f) });
  const local = new Map<string, unknown>([
    [STATE_KEY, { ...OFF, ...state }],
    ...(signedIn ? [[TOKEN_KEY, `pt_ext_${"a".repeat(40)}`] as const] : []),
  ]);
  const session = new Map<string, unknown>();
  const area = (m: Map<string, unknown>) => ({
    get: async (k: string) => ({ [k]: structuredClone(m.get(k)) }),
    set: async (items: Record<string, unknown>) => void Object.entries(items).forEach(([k, v]) => m.set(k, structuredClone(v))),
    remove: async (k: string) => void m.delete(k),
  });
  const alarms = new Map<string, { periodInMinutes?: number }>();
  const chromeStub = {
    runtime: { id: ID, onMessage: add("message"), onStartup: add("startup"), onInstalled: add("installed"), sendMessage: vi.fn(async () => undefined) },
    storage: { local: area(local), session: area(session) },
    permissions: { contains: vi.fn(async () => granted), remove: vi.fn(async () => true), onAdded: add("added") },
    scripting: { registerContentScripts: vi.fn(async () => undefined), unregisterContentScripts: vi.fn(async () => undefined) },
    identity: { launchWebAuthFlow: vi.fn(async () => `https://${ID}.chromiumapp.org/connected#token=pt_ext_${"b".repeat(40)}`) },
    alarms: {
      create: vi.fn(async (name: string, info: { periodInMinutes?: number }) => void alarms.set(name, info)),
      get: vi.fn(async (name: string) => (alarms.has(name) ? { name, scheduledTime: 0, ...alarms.get(name) } : undefined)),
      clear: vi.fn(async (name: string) => alarms.delete(name)),
      onAlarm: add("alarm"),
    },
    notifications: { create: vi.fn(async (id: string) => id), clear: vi.fn(async () => true), onClicked: add("clicked"), onButtonClicked: add("button") },
    action: { setBadgeText: vi.fn(async () => undefined), setBadgeBackgroundColor: vi.fn(async () => undefined), setBadgeTextColor: vi.fn(async () => undefined), setTitle: vi.fn(async () => undefined) },
    tabs: { create: vi.fn(async () => ({})) },
  };
  const fetch = vi.fn(async (url: string) => (url.startsWith("https://my.uscis.gov") ? uscis() : json({ data: { ok: true, message: "Saved." } })));
  vi.stubGlobal("chrome", chromeStub);
  vi.stubGlobal("fetch", fetch);
  vi.resetModules();
  await import("../src/background");
  const send = (message: unknown, sender: chrome.runtime.MessageSender) => on.message.forEach((f) => (f as (m: unknown, s: unknown, r: () => void) => void)(message, sender, () => undefined));
  return {
    local,
    session,
    added: () => on.added.forEach((f) => (f as () => void)()),
    chrome: chromeStub,
    fetch,
    alarms,
    state: () => local.get(STATE_KEY) as ReadingState,
    fire: (name: string) => on.alarm.forEach((f) => (f as (a: { name: string }) => void)({ name })),
    send,
    click: (id: string) => on.button.forEach((f) => (f as (id: string, i: number) => void)(id, 0)),
    uscisAsks: () => fetch.mock.calls.filter((c) => String(c[0]).startsWith("https://my.uscis.gov")).length,
  };
}

const popup = { url: `chrome-extension://${ID}/popup.html` };
const accountPage = { origin: "https://my.uscis.gov", url: "https://my.uscis.gov/account/applicant", tab: { id: 7 } };
const READY: Partial<ReadingState> = { on: true, urls: [LIST], background: true, backgroundConsentAt: Date.now() - DAY, backgroundConsentVersion: KEEP_CONSENT_VERSION };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the service worker, reading while the tab is closed", () => {
  it("starts the ten-minute check when the popup's consent line is ticked, and only from the popup", async () => {
    const w = await startWorker({ on: true, urls: [LIST] }, () => json(ACCOUNT));
    w.send({ type: KEEP_MESSAGE, consent: true }, { url: "https://www.linkedin.com/jobs/view/1", tab: { id: 3 } });
    await new Promise((r) => setTimeout(r, 20));
    expect(w.state().background).toBe(false);
    expect(w.alarms.has(KEEP_ALARM)).toBe(false);

    w.send({ type: KEEP_MESSAGE, consent: true }, popup);
    await vi.waitFor(() => expect(w.alarms.get(KEEP_ALARM)).toEqual({ periodInMinutes: KEEP_EVERY_MINUTES }));
    expect(w.state()).toMatchObject({ background: true, backgroundConsentVersion: KEEP_CONSENT_VERSION });
  });

  it("on a sign-out, stops the check, marks the badge and notifies once; the notice's button opens the account", async () => {
    const w = await startWorker(READY, () => json({}, 401));
    await vi.waitFor(() => expect(w.alarms.has(KEEP_ALARM)).toBe(true));
    w.fire(KEEP_ALARM);
    await vi.waitFor(() => expect(w.chrome.notifications.create).toHaveBeenCalledOnce());
    expect(w.chrome.notifications.create.mock.calls[0]![0]).toBe(NOTICE_ID);
    expect(w.alarms.has(KEEP_ALARM)).toBe(false);
    expect(w.chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "!" });

    w.fire(KEEP_ALARM);
    w.fire(KEEP_ALARM);
    await new Promise((r) => setTimeout(r, 20));
    expect(w.uscisAsks()).toBe(1);
    expect(w.chrome.notifications.create).toHaveBeenCalledOnce();

    w.click(NOTICE_ID);
    await vi.waitFor(() => expect(w.chrome.tabs.create).toHaveBeenCalledWith({ url: "https://my.uscis.gov/" }));
  });

  it("resumes on its own when the person's account page loads signed in", async () => {
    const w = await startWorker({ ...READY, session: "signed-out", signedOutNoticeAt: Date.now() }, () => json(ACCOUNT));
    await new Promise((r) => setTimeout(r, 20));
    expect(w.alarms.has(KEEP_ALARM)).toBe(false);

    w.send({ type: "pt-uscis-capture", url: LIST, body: ACCOUNT }, accountPage);
    await vi.waitFor(() => expect(w.alarms.has(KEEP_ALARM)).toBe(true));
    expect(w.state().session).toBe("signed-in");
    expect(w.chrome.notifications.clear).toHaveBeenCalledWith(NOTICE_ID);
    expect(w.chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "" });
  });

  it("does nothing on the check's alarm while the switch is off", async () => {
    const w = await startWorker({ ...READY, background: false }, () => json(ACCOUNT));
    w.fire(KEEP_ALARM);
    await new Promise((r) => setTimeout(r, 20));
    expect(w.fetch).not.toHaveBeenCalled();
    expect(w.alarms.has(KEEP_ALARM)).toBe(false);
  });
});

describe("the service worker finishes what a closed popup started", () => {
  const consented = (w: Awaited<ReturnType<typeof startWorker>>) => w.fetch.mock.calls.filter((c) => String(c[0]).includes("/api/extension/uscis")).length;

  it("records the consent only when the person had clicked Turn on and Chrome gave the access", async () => {
    const w = await startWorker({}, () => json(ACCOUNT));
    w.added();
    await new Promise((r) => setTimeout(r, 20));
    expect(consented(w)).toBe(0);

    w.session.set(TURN_ON_PENDING, true);
    w.added();
    await vi.waitFor(() => expect(w.state().on).toBe(true));
    expect(consented(w)).toBe(1);
  });

  it("records nothing when Chrome didn't give the access", async () => {
    const w = await startWorker({}, () => json(ACCOUNT), { granted: false });
    w.session.set(TURN_ON_PENDING, true);
    w.added();
    await new Promise((r) => setTimeout(r, 20));
    expect(consented(w)).toBe(0);
    expect(w.state().on).toBe(false);
  });

  it("signs in for the popup, keeping the token it gets back", async () => {
    const w = await startWorker({}, () => json(ACCOUNT), { signedIn: false });
    w.send({ type: SIGN_IN_MESSAGE }, popup);
    await vi.waitFor(() => expect(w.local.get(TOKEN_KEY)).toBe(`pt_ext_${"b".repeat(40)}`));
  });
});
