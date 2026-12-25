/**
 * The service worker's push handler, run: every kind of push we send, shown in full until the device asks for quiet
 * ones, and then naming nothing. Off by default.
 */
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { bulletinPushMessage } from "@convex/lib/bulletinPushWords";
import { casePush } from "@convex/lib/casePushWords";
import { matchPush } from "@convex/lib/matchWords";
import { queuePush } from "@convex/lib/queueReachedWords";
import { receiptPush } from "@convex/lib/uscisPushWords";
import { chooseQuietPush, quietPushChosen, type ShownPush } from "@/lib/quietPush";

vi.mock("serwist", () => ({
  CacheFirst: class {},
  NetworkOnly: class {},
  ExpirationPlugin: class {},
  Serwist: class {
    addEventListeners() {}
  },
}));

const handlers = new Map<string, (event: unknown) => void>();
const show = vi.fn();
const store = new Map<string, Response>();
const cache = {
  put: async (k: string, v: Response) => void store.set(k, v),
  delete: async (k: string) => store.delete(k),
  keys: async () => [],
};
const match = vi.fn();

beforeAll(async () => {
  vi.stubGlobal("caches", { open: async () => cache, match });
  vi.stubGlobal("self", { addEventListener: (type: string, fn: (event: unknown) => void) => handlers.set(type, fn), registration: { showNotification: show } });
  await import("../sw");
});
afterAll(() => vi.unstubAllGlobals());
beforeEach(() => {
  store.clear();
  show.mockReset();
  match.mockReset().mockImplementation(async (k: string) => store.get(k));
});

async function shown(push: ShownPush): Promise<{ title: string; options: { body: string; tag: string; data: { url: string } } }> {
  let work: Promise<unknown> = Promise.resolve();
  handlers.get("push")!({ data: { json: () => push }, waitUntil: (p: Promise<unknown>) => (work = p) });
  await work;
  const [title, options] = show.mock.lastCall!;
  return { title, options };
}

const CASE = "G-100-26045-123456";
const PUSHES: Record<string, ShownPush> = {
  case: casePush(CASE, "Analyst Review", "Certified"),
  receipt: receiptPush("SRC3512312345", "Case Was Received", "Case Was Approved"),
  match: matchPush({
    pwdCaseNumber: "P-100-26001-123456",
    issuedOn: "2026-08-03",
    employerName: "Acme Robotics",
    jobTitle: "Engineer",
    candidate: { caseNumber: CASE, filingDate: "2026-09-04", employerName: "Acme Robotics", jobTitle: "Engineer", named: true },
  } as Parameters<typeof matchPush>[0]),
  queue: queuePush({ queue: "perm", frontier: "2025-09", filingMonth: "2025-09" }),
  bulletin: { ...bulletinPushMessage({ month: "2027-01", category: "EB-2", country: "india", from: "01APR13", to: "01MAY13" } as Parameters<typeof bulletinPushMessage>[0]), tag: "bulletin-EB-2-india", url: "https://permtracker.app/visa-bulletin" },
  deadline: { title: "RFI response due in 3 days", body: "Acme Robotics, J. Doe: due January 4", tag: "deadline-k17", url: "/cases/k17" },
  closure: { title: "Case closed: Acme Robotics", body: "J. Doe's PWD expired", tag: "auto-closure-k17", url: "/cases/k17" },
  unheardOf: { title: `${CASE} did something new`, body: "Certified" },
};

it("shows every push as written until the device asks otherwise", async () => {
  expect(await quietPushChosen()).toBe(false);
  for (const push of Object.values(PUSHES)) {
    const { title, options } = await shown(push);
    expect([title, options.body]).toEqual([push.title, push.body]);
  }
});

it("names nothing once it's on, for every kind, and still opens the right page", async () => {
  await chooseQuietPush(true);
  const titles: Record<string, string> = {};
  for (const [kind, push] of Object.entries(PUSHES)) {
    const { title, options } = await shown(push);
    titles[kind] = title;
    expect(`${title} ${options.body}`, kind).not.toMatch(/\d|acme|doe|certif|approved|bulletin|EB-|india|RFI|PWD|uscis|\bDOL\b/i);
    expect(options.tag, kind).toBe(push.tag ?? "perm-tracker");
    expect(options.data.url, kind).toBe(push.url ?? "/dashboard");
  }
  expect(titles).toMatchObject({ case: "You have an update", deadline: "You have a deadline reminder", closure: "One of your cases needs a look", unheardOf: "You have an update" });
});

it("shows the details again when it's turned off, and none when the choice can't be read", async () => {
  await chooseQuietPush(true);
  await chooseQuietPush(false);
  expect((await shown(PUSHES.case!)).title).toBe(`${CASE} moved`);
  match.mockRejectedValue(new Error("storage"));
  expect((await shown(PUSHES.case!)).title).toBe("You have an update");
});
