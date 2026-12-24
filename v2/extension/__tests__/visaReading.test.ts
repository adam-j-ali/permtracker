import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { TOKEN_KEY } from "../src/account";
import { RETRY_TIMES, VISA_PENDING_KEY, VISA_RETRY_ALARM, VISA_UNSAVED_KEY, dropNote, fromVisaPage, retryUnsaved, saveVisaRead, turnOffVisa, turnOnVisa } from "../src/visa/control";
import { VISA_PAGES, VISA_READ_MESSAGE } from "../src/visa/flags";
import { readVisaPage } from "../src/visa/page";
import { visaCardEl } from "../src/visa/view";

// Reading State's visa status page as the person looks at it: only its four labels, only from that page, and never a
// request to State. The build's switch is off, so it's turned on here to run the wiring.
vi.mock("../src/visa/flags", async (importOriginal) => ({ ...(await importOriginal<typeof import("../src/visa/flags")>()), VISA_STATUS_READING: true }));

const ID = "abcdefghijklmnopabcdefghijklmnop";
const TOKEN = `pt_ext_${"a".repeat(40)}`;
const NUMBER = "ABC2026000001";
const result = (status: string, number = NUMBER) => `
  <input id="ctl00_ContentPlaceHolder1_Passport_Number" value="X1234567"><input id="ctl00_ContentPlaceHolder1_Surname" value="DOEEE">
  <span id="ctl00_ContentPlaceHolder1_ucApplicationStatusView_lblCaseNo">${number}</span>
  <span id="ctl00_ContentPlaceHolder1_ucApplicationStatusView_lblApplicantName">JANE DOE</span>
  <span id="ctl00_ContentPlaceHolder1_ucApplicationStatusView_lblStatus">${status}</span>
  <span id="ctl00_ContentPlaceHolder1_ucApplicationStatusView_lblSubmitDate">02-Jan-2026</span>
  <span id="ctl00_ContentPlaceHolder1_ucApplicationStatusView_lblStatusDate">23-Dec-2026</span>
  <span id="ctl00_ContentPlaceHolder1_ucApplicationStatusView_lblMessage">Dear JANE, bring passport X1234567.</span>`;
const page = (html: string) => new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");

afterEach(() => vi.unstubAllGlobals());

describe("the result page", () => {
  it("gives the status, its two days and the number, and nothing else on the page", () => {
    const read = readVisaPage(page(result("Refused")));
    expect(read).toEqual({ status: "refused", kind: "iv", statedOn: "2026-12-23", createdOn: "2026-01-02", caseNumber: NUMBER });
    expect(JSON.stringify(read)).not.toMatch(/JANE|DOE|X1234567/);
  });
  it("leaves out a visa application's own number, and knows the kind by it or by the page's address", () => {
    const work = readVisaPage(page(result("Issued", "AA00EXMPL1")));
    expect(work).toMatchObject({ kind: "niv" });
    expect(work).not.toHaveProperty("caseNumber");
    expect(readVisaPage(page(result("Issued", "")), "?App=NIV")).toMatchObject({ kind: "niv" });
    expect(readVisaPage(page(result("Issued", "")))).not.toHaveProperty("kind");
  });
  it("says only that it's unknown when State shows a status we have no name for", () => {
    expect(readVisaPage(page(result("Paused By Post")))).toBe("unknown-status");
  });
  it("says the layout changed when a result has no status where it used to be, and not on the form", () => {
    expect(readVisaPage(page(result("Refused").replace("lblStatus\"", "lblOutcome\"")))).toBe("layout");
    expect(readVisaPage(page('<span id="x_ucApplicationStatusView_lblNewDay">23-Dec-2026</span>'))).toBe("layout");
    expect(readVisaPage(page('<span id="x_ucApplicationStatusView_lblHint">Case number</span><input id="Visa_Case_Number">'))).toBeNull();
  });
  it("is null on the form, and for words that aren't one of State's statuses", () => {
    expect(readVisaPage(page('<input id="Visa_Case_Number" value="ABC2026000001">'))).toBeNull();
    expect(readVisaPage(page('<span id="x_lblStatus">Your search did not return any data.</span>'))).toBeNull();
    expect(readVisaPage(page('<span id="x_lblStatus"><input value="Refused"></span>'))).toBeNull();
  });
});

function stub(answer: () => Response) {
  const session = new Map<string, unknown>();
  const message: ((m: unknown, s: unknown, r: () => void) => unknown)[] = [];
  const alarm: ((a: { name: string }) => void)[] = [];
  const listen = { addListener: () => undefined };
  const area = (m: Map<string, unknown>) => ({
    get: async (k: string) => ({ [k]: structuredClone(m.get(k)) }),
    set: async (o: Record<string, unknown>) => void Object.entries(o).forEach(([k, v]) => m.set(k, structuredClone(v))),
    remove: async (k: string) => void m.delete(k),
  });
  const chromeStub = {
    runtime: { id: ID, onMessage: { addListener: (f: (typeof message)[number]) => void message.push(f) }, onStartup: listen, onInstalled: listen, sendMessage: vi.fn(async () => undefined) },
    storage: { local: area(new Map([[TOKEN_KEY, TOKEN]])), session: area(session) },
    alarms: { create: vi.fn(async () => undefined), get: vi.fn(async () => undefined), clear: vi.fn(async () => true), onAlarm: { addListener: (f: (typeof alarm)[number]) => void alarm.push(f) } },
    notifications: { create: vi.fn(async () => ""), clear: vi.fn(async () => true), onClicked: listen, onButtonClicked: listen },
    action: { setBadgeText: vi.fn(async () => undefined), setBadgeBackgroundColor: vi.fn(async () => undefined), setBadgeTextColor: vi.fn(async () => undefined), setTitle: vi.fn(async () => undefined) },
    permissions: { request: vi.fn(async () => true), remove: vi.fn(async () => true) },
    scripting: { registerContentScripts: vi.fn(async () => undefined), unregisterContentScripts: vi.fn(async () => undefined), getRegisteredContentScripts: vi.fn(async () => []) },
    tabs: { create: vi.fn(async () => ({})) },
  };
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => answer());
  vi.stubGlobal("chrome", chromeStub);
  vi.stubGlobal("fetch", fetch);
  return { chrome: chromeStub, fetch, session, ring: () => alarm.forEach((f) => f({ name: VISA_RETRY_ALARM })), deps: { store: chromeStub.storage.session, fetch, version: "0" }, send: (m: unknown, s: unknown) => message.forEach((f) => f(m, s, () => undefined)) };
}
const says = (data: Record<string, unknown>, status = 200) => () => new Response(JSON.stringify({ data }), { status });
const bodies = (f: { mock: { calls: unknown[][] } }) => f.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)) as Record<string, unknown>);

describe("the service worker", () => {
  const read = { status: "refused", statedOn: "2026-12-23", caseNumber: NUMBER };
  const from = { origin: "https://ceac.state.gov", url: "https://ceac.state.gov/CEACStatTracker/Status.aspx?App=IV", tab: { id: 4 } };

  it("saves a read from State's status page alone, to PERM Tracker alone", async () => {
    const w = stub(says({ ok: true, changed: true, message: "Saved." }));
    vi.resetModules();
    await import("../src/background");
    w.send({ type: VISA_READ_MESSAGE, read }, { ...from, url: "https://ceac.state.gov/GenNIV/Default.aspx" });
    w.send({ type: VISA_READ_MESSAGE, read }, { origin: "https://example.com", url: "https://example.com/CEACStatTracker/Status.aspx", tab: { id: 5 } });
    w.send({ type: VISA_READ_MESSAGE, read }, from);
    await vi.waitFor(() => expect(w.session.get(VISA_PENDING_KEY)).toBeTruthy());
    expect(w.fetch.mock.calls.map((c) => c[0])).toEqual(["https://permtracker.app/api/extension/visa"]);
    expect(bodies(w.fetch)).toEqual([{ do: "save", ...read }]);
  });

  it("marks the button when the read needs its case picked", async () => {
    const w = stub(says({ ok: true, changed: false, message: "Pick the one this is for.", choose: [{ id: "c1", label: "Engineer at Acme" }] }));
    vi.resetModules();
    await import("../src/background");
    w.send({ type: VISA_READ_MESSAGE, read }, from);
    await vi.waitFor(() => expect(w.chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "?" }));
    expect(w.session.get(VISA_PENDING_KEY)).toMatchObject({ read, choose: [{ id: "c1", label: "Engineer at Acme" }] });
  });
});

describe("a status we have no name for", () => {
  it.each(["unknown-status", "layout"])("asks the person to pick one, and tells us only that it happened (%s)", async (what) => {
    const w = stub(says({ ok: true, message: "Noted." }));
    vi.resetModules();
    await import("../src/background");
    w.send({ type: VISA_READ_MESSAGE, read: what }, { url: "https://ceac.state.gov/CEACStatTracker/Status.aspx" });
    await vi.waitFor(() => expect(w.chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "?" }));
    expect(bodies(w.fetch)).toEqual([{ do: "note", what }]);
    expect(w.session.get(VISA_PENDING_KEY)).toMatchObject({ unknown: true, read: null });
  });
});

describe("a look that can't be saved", () => {
  const read = { status: "refused", caseNumber: NUMBER };
  const from = { url: "https://ceac.state.gov/CEACStatTracker/Status.aspx" };

  it("is tried again on the minute five times, then marked on the button and kept", async () => {
    const w = stub(says({}, 503));
    vi.resetModules();
    await import("../src/background");
    w.send({ type: VISA_READ_MESSAGE, read }, from);
    for (let tries = 0; tries <= RETRY_TIMES; tries++) {
      await vi.waitFor(() => expect(w.session.get(VISA_UNSAVED_KEY)).toEqual([{ read, tries }]));
      if (tries < RETRY_TIMES) w.ring();
    }
    expect(w.chrome.alarms.create).toHaveBeenCalledTimes(RETRY_TIMES);
    expect(w.chrome.alarms.create).toHaveBeenCalledWith(VISA_RETRY_ALARM, { delayInMinutes: 1 });
    await vi.waitFor(() => expect(w.chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "!" }));
    w.ring();
    await new Promise((r) => setTimeout(r, 0));
    expect(w.fetch).toHaveBeenCalledTimes(RETRY_TIMES + 1);
  });

  it("is saved by a later try, and a refusal of the look itself is never tried again", async () => {
    let status = 503;
    const w = stub(() => says({ ok: status === 200, message: status === 200 ? "Saved." : "No." }, status)());
    w.fetch.mockRejectedValueOnce(new Error("offline"));
    await saveVisaRead(w.deps, TOKEN, read);
    expect(w.session.get(VISA_UNSAVED_KEY)).toEqual([{ read, tries: 0 }]);
    status = 200;
    expect(await retryUnsaved(w.deps, TOKEN)).toMatchObject({ left: [], last: { message: "Saved." } });
    expect(w.session.has(VISA_UNSAVED_KEY)).toBe(false);
    status = 422;
    await saveVisaRead(w.deps, TOKEN, read);
    expect(w.session.has(VISA_UNSAVED_KEY)).toBe(false);
  });

  it("says so in the popup, with a way to try again once the tries are spent", () => {
    const onTryAgain = vi.fn();
    const h = { onTurnOn: vi.fn(), onTurnOff: vi.fn(), onOpenPage: vi.fn(), onOpenCases: vi.fn(), onPick: vi.fn(), onTryAgain };
    expect(visaCardEl(document, true, null, h, [{ read, tries: 1 }]).textContent).toContain("tries again once a minute");
    const card = visaCardEl(document, true, null, h, [{ read, tries: RETRY_TIMES }]);
    expect(card.textContent).toContain("wasn't saved");
    [...card.querySelectorAll("button")].find((b) => b.textContent === "Try saving it again")!.click();
    expect(onTryAgain).toHaveBeenCalledOnce();
  });

  it("marks the button when this browser's sign-in ran out", async () => {
    const w = stub(says({ ok: true, message: "Saved." }));
    await w.chrome.storage.local.remove(TOKEN_KEY);
    vi.resetModules();
    await import("../src/background");
    w.send({ type: VISA_READ_MESSAGE, read }, from);
    await vi.waitFor(() => expect(w.chrome.action.setBadgeText).toHaveBeenLastCalledWith({ text: "!" }));
    expect(w.fetch).not.toHaveBeenCalled();
  });
});

describe("a family's looks, one after another", () => {
  it("asks about each in turn, and never drops one for the next", async () => {
    let data: Record<string, unknown> = { ok: true, message: "Pick.", choose: [{ id: "c1", label: "A" }] };
    const w = stub(() => says(data)());
    await saveVisaRead(w.deps, TOKEN, { status: "ready" });
    await saveVisaRead(w.deps, TOKEN, { status: "refused" });
    expect(w.session.get(VISA_PENDING_KEY)).toMatchObject({ read: { status: "refused" }, waiting: [{ read: { status: "ready" } }] });
    data = { ok: true, message: "Saved." };
    expect((await saveVisaRead(w.deps, TOKEN, { status: "refused" }, "c1")).message).toBe("Saved.");
    expect(w.session.get(VISA_PENDING_KEY)).toMatchObject({ read: { status: "ready" }, choose: [{ id: "c1" }] });
    expect(w.session.get(VISA_PENDING_KEY)).not.toHaveProperty("waiting");
    await dropNote(w.deps.store);
    expect(w.session.has(VISA_PENDING_KEY)).toBe(false);
  });
});

describe("turning it on and off", () => {
  it("takes a status page address and nothing like it", () => {
    const ok = (url?: string) => fromVisaPage({ url } as chrome.runtime.MessageSender);
    expect(ok("https://ceac.state.gov/ceacstattracker/status.aspx")).toBe(true);
    expect(["https://ceac.state.gov.example.com/CEACStatTracker/", "http://ceac.state.gov/CEACStatTracker/", "https://ceac.state.gov/genniv/", undefined].map(ok)).toEqual([false, false, false, false]);
  });

  it("asks Chrome, records the yes, then reads the status page alone; a refusal undoes the permission", async () => {
    const w = stub(says({ ok: true, message: "On." }));
    expect((await turnOnVisa(w.deps, TOKEN)).ok).toBe(true);
    expect(w.chrome.scripting.registerContentScripts).toHaveBeenCalledWith([expect.objectContaining({ matches: VISA_PAGES, js: ["visa-page.js"] })]);
    expect(VISA_PAGES.every((p) => /^https:\/\/ceac\.state\.gov\/ceacstattracker\/\*$/i.test(p))).toBe(true);

    const no = stub(says({ ok: false, message: "Not open." }, 422));
    expect(await turnOnVisa(no.deps, TOKEN)).toEqual({ ok: false, message: "Not open." });
    expect(no.chrome.scripting.registerContentScripts).not.toHaveBeenCalled();
    expect(no.chrome.permissions.remove).toHaveBeenCalled();
  });

  it("forgets the waiting read when it's turned off or signed out", async () => {
    const w = stub(says({ ok: true, message: "Turned off." }));
    w.session.set(VISA_PENDING_KEY, { message: "x", read: null, choose: [] });
    await turnOffVisa(w.deps, null, false);
    expect(w.session.size).toBe(0);
    expect(w.fetch).not.toHaveBeenCalled();
    expect(w.chrome.scripting.unregisterContentScripts).toHaveBeenCalled();
  });

  it("sends the picked case without the number, and keeps the read when that fails", async () => {
    const w = stub(says({ ok: false, message: "Try again." }, 422));
    w.session.set(VISA_PENDING_KEY, { message: "Pick", read: { status: "ready" }, choose: [{ id: "c1", label: "A" }] });
    const next = await saveVisaRead(w.deps, TOKEN, { status: "ready", caseNumber: NUMBER }, "c1");
    expect(bodies(w.fetch)[0]).toEqual({ do: "save", status: "ready", caseId: "c1" });
    expect(next).toMatchObject({ message: "Try again.", read: { status: "ready" }, choose: [{ id: "c1" }] });
  });
});

describe("the popup's card", () => {
  const h = () => ({ onTurnOn: vi.fn(), onTurnOff: vi.fn(), onOpenPage: vi.fn(), onOpenCases: vi.fn(), onPick: vi.fn(), onTryAgain: vi.fn() });
  it("turns on only after the consent line is ticked", () => {
    const x = h();
    const card = visaCardEl(document, false, null, x);
    const go = card.querySelector("button")!;
    expect(go.disabled).toBe(true);
    const box = card.querySelector("input")!;
    box.checked = true;
    box.dispatchEvent(new Event("change"));
    go.click();
    expect(x.onTurnOn).toHaveBeenCalledOnce();
  });
  it("asks which case a waiting read is for", () => {
    const x = h();
    const card = visaCardEl(document, true, { message: "Pick the one this is for.", read: { status: "refused" }, choose: [{ id: "c1", label: "Engineer at Acme" }] }, x);
    expect(card.textContent).toContain("State's page says Refused.");
    [...card.querySelectorAll("button")].find((b) => b.textContent === "Engineer at Acme")!.click();
    expect(x.onPick).toHaveBeenCalledWith("c1", expect.anything());
  });
});

describe("the reading's code", () => {
  it("never calls State's site: it only opens the page for the person", () => {
    const src = ["visa-page.ts", "visa/page.ts", "visa/control.ts", "visa/view.ts"].map((f) => readFileSync(join(__dirname, "../src", f), "utf8")).join("\n");
    expect(src).not.toMatch(/\bfetch\(|XMLHttpRequest|\.click\(\)|\.submit\(|location\.(reload|href)/);
  });
});
