import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getFunctionName } from "convex/server";

import { API_PLANS } from "@convex/lib/apiPlans";

import { ENDPOINTS } from "../openapi";

vi.mock("server-only", () => ({}));
const authenticate = vi.fn();
const fetchMutation = vi.fn();
const fetchAction = vi.fn();
const countCall = vi.fn();
vi.mock("../auth", () => ({ authenticate: (...a: unknown[]) => authenticate(...a) }));
vi.mock("convex/nextjs", () => ({
  fetchMutation: (...a: unknown[]) => fetchMutation(...a),
  fetchAction: (...a: unknown[]) => fetchAction(...a),
}));
vi.mock("../usage", () => ({
  takeMinute: () => ({ ok: true, remaining: 29, reset: 30 }),
  checkAllowance: async () => ({ ok: true, today: 1, month: 1 }),
  countCall: (...a: unknown[]) => countCall(...a),
}));

const { addWatch, createWebhook, deleteWebhook, listDeliveries, listWebhooks, removeWatch, resendDelivery, rotateWebhookSecret, testWebhook } = await import("../webhooksApi");

const caller = {
  kind: "key" as const,
  keyId: "KEY00001",
  keyHash: "a".repeat(64),
  account: "acct_a",
  plan: API_PLANS.plus,
  accountPlan: "free" as const,
  paywall: false,
  scopes: ["read", "webhooks"],
  sandbox: false,
  expiresAt: null,
};
const post = (body: unknown) =>
  new Request("https://permtracker.app/v1/webhooks", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("API_SERVER_SECRET", "server-secret-for-tests");
  authenticate.mockReset().mockResolvedValue({ ok: true, caller });
  fetchMutation.mockReset();
  fetchAction.mockReset();
  countCall.mockReset();
});

afterEach(() => vi.unstubAllEnvs());

describe("the webhook doors", () => {
  it("lists the account's endpoints and watches by the key's hash, and counts the call", async () => {
    fetchMutation.mockResolvedValue({ ok: true, endpoints: [], watches: [] });
    const res = await listWebhooks(new Request("https://permtracker.app/v1/webhooks"));
    expect(res.status).toBe(200);
    expect(fetchMutation.mock.calls[0]![1]).toEqual({ keyHash: caller.keyHash, serverSecret: "server-secret-for-tests" });
    expect(countCall).toHaveBeenCalledTimes(1);
  });

  it("says the door is shut when the server's secret isn't set, and asks Convex nothing", async () => {
    vi.stubEnv("API_SERVER_SECRET", "");
    const res = await listWebhooks(new Request("https://permtracker.app/v1/webhooks"));
    expect(res.status).toBe(503);
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("answers 400, not 500, to a watch name that isn't valid percent-encoding", async () => {
    const res = await removeWatch(new Request("https://permtracker.app/v1/watches/x", { method: "DELETE" }), "%E0%A4%A");
    expect(res.status).toBe(400);
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("refuses a key without the webhooks scope before asking Convex", async () => {
    authenticate.mockResolvedValue({ ok: true, caller: { ...caller, scopes: ["read"] } });
    const res = await listWebhooks(new Request("https://permtracker.app/v1/webhooks"));
    expect(res.status).toBe(403);
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("refuses a sandbox key", async () => {
    authenticate.mockResolvedValue({ ok: true, caller: { ...caller, sandbox: true } });
    const res = await listWebhooks(new Request("https://permtracker.app/v1/webhooks"));
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe("sandbox_key");
  });

  it("returns a new endpoint's secret once, with a 201", async () => {
    fetchAction.mockResolvedValue({ ok: true, id: "jd7abc", secret: "whsec_x" });
    const res = await createWebhook(post({ url: "https://example.com/h", events: ["queue.moved"] }));
    expect(res.status).toBe(201);
    expect((await res.json()).data).toMatchObject({ id: "jd7abc", secret: "whsec_x" });
  });

  it("answers a repeat with the endpoint that's there, as a 200 and with no secret", async () => {
    fetchAction.mockResolvedValue({ ok: true, id: "jd7abc", existing: true });
    const res = await createWebhook(post({ url: "https://example.com/h", events: ["queue.moved"] }));
    expect(res.status).toBe(200);
    const { data } = await res.json();
    expect(data).toMatchObject({ id: "jd7abc", existing: true });
    expect(data).not.toHaveProperty("secret");
  });

  it("refuses a malformed body before checking the key, and counts nothing", async () => {
    expect((await createWebhook(post("not json"))).status).toBe(400);
    expect((await createWebhook(post({ url: "https://example.com/h" }))).status).toBe(400);
    expect((await createWebhook(post("x".repeat(5000)))).status).toBe(400);
    expect(authenticate).not.toHaveBeenCalled();
    expect(countCall).not.toHaveBeenCalled();
  });

  it("passes on the plan's refusal as a 403 and counts nothing", async () => {
    fetchAction.mockResolvedValue({ ok: false, message: "The Plus plan has 5 webhook endpoints. Delete one to add another." });
    const res = await createWebhook(post({ url: "https://example.com/h", events: ["queue.moved"] }));
    expect(res.status).toBe(403);
    expect(countCall).not.toHaveBeenCalled();
  });

  it("chooses the status by Convex's refusal code, not its wording", async () => {
    fetchMutation.mockResolvedValue({ ok: false, message: "No webhook endpoint of yours has that id.", code: "not_found" });
    expect((await deleteWebhook(new Request("https://permtracker.app/v1/webhooks/jd7abc0000", { method: "DELETE" }), "jd7abc0000")).status).toBe(404);
    fetchMutation.mockResolvedValue({ ok: false, message: "This key can't manage webhooks.", code: "refused" });
    expect((await deleteWebhook(new Request("https://permtracker.app/v1/webhooks/jd7abc0000", { method: "DELETE" }), "jd7abc0000")).status).toBe(403);
    countCall.mockClear();
    fetchAction.mockResolvedValue({ ok: false, message: "Reworded, but still the plan's room.", code: "plan_room" });
    expect((await createWebhook(post({ url: "https://example.com/h", events: ["queue.moved"] }))).status).toBe(403);
    fetchAction.mockResolvedValue({ ok: false, message: "These functions answer the PERM Tracker API only.", code: "misconfigured" });
    const shut = await createWebhook(post({ url: "https://example.com/h", events: ["queue.moved"] }));
    expect(shut.status, "our own misconfiguration is ours, never the caller's bad request").toBe(503);
    expect(countCall).not.toHaveBeenCalled();
  });

  it("wants exactly one of a case number and an employer to watch", async () => {
    const req = (b: unknown) => new Request("https://permtracker.app/v1/watches", { method: "POST", body: JSON.stringify(b) });
    expect((await addWatch(req({}))).status).toBe(400);
    expect((await addWatch(req({ caseNumber: "G-100-26045-123456", employer: "x" }))).status).toBe(400);
    fetchAction.mockResolvedValue({ ok: true, id: "w1", already: false });
    expect((await addWatch(req({ caseNumber: "G-100-26045-123456" }))).status).toBe(201);
    expect(fetchAction.mock.calls[0]![1]).toMatchObject({ kind: "case", target: "G-100-26045-123456" });
  });

  it("refuses an id that can't be an endpoint's", async () => {
    expect((await deleteWebhook(new Request("https://permtracker.app/v1/webhooks/x", { method: "DELETE" }), "../x")).status).toBe(400);
  });
});

describe("receipt alerts and block follows on /v1/watches", () => {
  const req = (b: unknown) => new Request("https://permtracker.app/v1/watches", { method: "POST", body: JSON.stringify(b) });
  const del = (target: string, kind: string) =>
    removeWatch(new Request(`https://permtracker.app/v1/watches/${target}?kind=${kind}`, { method: "DELETE" }), target);

  it("asks Convex's own sign-up for a receipt alert, and answers that it's waiting for the emailed click", async () => {
    fetchMutation.mockResolvedValue({
      ok: true,
      kind: "receipt",
      target: "LIN5590000001",
      form: null,
      id: "w1",
      state: "pending",
      already: false,
      message: "We've sent a confirmation email to your account's address. Nothing is sent until you click the link in it.",
    });
    const res = await addWatch(req({ receipt: "LIN5590000001" }));
    expect(res.status).toBe(201);
    expect(fetchMutation.mock.calls[0]![1]).toEqual({
      keyHash: caller.keyHash,
      serverSecret: "server-secret-for-tests",
      kind: "receipt",
      target: "LIN5590000001",
    });
    expect((await res.json()).data).toMatchObject({ id: "w1", kind: "receipt", receipt: "LIN5590000001", state: "pending", delivery: "email" });
    expect(fetchAction, "a receipt alert never goes through the webhook watch").not.toHaveBeenCalled();
    expect(getFunctionName(fetchMutation.mock.calls[0]![0])).toBe("webhooks:apiAddAlert");
    expect(countCall).toHaveBeenCalledTimes(1);
  });

  it("passes a block follow's form, and refuses a form on anything else", async () => {
    fetchMutation.mockResolvedValue({ ok: true, kind: "block", target: "IOE09366", form: "I-485", id: "b1", state: "on", already: true, message: "x" });
    const res = await addWatch(req({ block: "IOE09366", form: "I-485" }));
    expect(res.status, "already on: nothing new was asked").toBe(200);
    expect(fetchMutation.mock.calls[0]![1]).toMatchObject({ kind: "block", target: "IOE09366", form: "I-485" });
    expect((await res.json()).data).toMatchObject({ block: "IOE09366", form: "I-485", state: "on" });
    fetchMutation.mockClear();
    expect((await addWatch(req({ receipt: "LIN5590000001", form: "I-485" }))).status).toBe(400);
    expect((await addWatch(req({ receipt: "LIN5590000001", block: "IOE09366" }))).status).toBe(400);
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("answers a full beta as unavailable with a wait, counting nothing", async () => {
    fetchMutation.mockResolvedValue({ ok: false, message: "The beta is watching as many receipts as it can right now.", code: "busy" });
    const res = await addWatch(req({ receipt: "LIN5590000001" }));
    expect(res.status).toBe(503);
    expect(res.headers.get("Retry-After")).toBe("86400");
    expect((await res.json()).error.code).toBe("unavailable");
    expect(countCall).not.toHaveBeenCalled();
  });

  it("stops a receipt alert or a block follow through Convex's alert stop, and 404s one the address doesn't have", async () => {
    fetchMutation.mockResolvedValue({ ok: true, removed: true });
    const res = await del("jd7abc0000", "receipt");
    expect(res.status).toBe(200);
    expect(getFunctionName(fetchMutation.mock.calls[0]![0])).toBe("webhooks:apiRemoveAlert");
    expect(fetchMutation.mock.calls[0]![1]).toMatchObject({ kind: "receipt", target: "jd7abc0000" });
    fetchMutation.mockResolvedValue({ ok: true, removed: false });
    const missing = await del("IOE09366", "block");
    expect(missing.status).toBe(404);
    expect((await missing.json()).error.message).toMatch(/block follow/);
    expect((await del("x", "everything")).status).toBe(400);
  });

  it("lists the alerts beside the watches, and says why they're null rather than sending an empty list", async () => {
    fetchMutation.mockResolvedValue({ ok: true, endpoints: [], watches: [], receipts: [{ id: "w1", receipt: "LIN5590000001", state: "on" }], blocks: [] });
    let data = (await (await listWebhooks(new Request("https://permtracker.app/v1/watches"))).json()).data;
    expect(data).toMatchObject({ receipts: [{ receipt: "LIN5590000001" }], blocks: [] });
    expect(data.alertsNote).toBeUndefined();
    fetchMutation.mockResolvedValue({ ok: true, endpoints: [], watches: [], receipts: null, blocks: null });
    data = (await (await listWebhooks(new Request("https://permtracker.app/v1/watches"))).json()).data;
    expect(data).toMatchObject({ receipts: null, blocks: null, alertsNote: expect.stringMatching(/confirmed address/) });
    // A Convex older than this server sends neither list: unread, never "none".
    fetchMutation.mockResolvedValue({ ok: true, endpoints: [], watches: [] });
    data = (await (await listWebhooks(new Request("https://permtracker.app/v1/watches"))).json()).data;
    expect(data).toMatchObject({ receipts: null, blocks: null, alertsNote: expect.stringMatching(/can't be listed just now/) });
  });
});

describe("an endpoint's deliveries, tests and resends", () => {
  const ID = "jd7abc0000";
  const at = (path: string, method = "GET") => new Request(`https://permtracker.app/v1/webhooks/${ID}${path}`, { method });

  it("lists a page of deliveries, passing the page asked for", async () => {
    fetchMutation.mockResolvedValue({ ok: true, deliveries: [{ id: "d1" }], next: "js7abc0000" });
    const res = await listDeliveries(at("/deliveries?limit=2&before=js7zzz0000"), ID);
    expect((await res.json()).data).toEqual({ deliveries: [{ id: "d1" }], next: "js7abc0000" });
    expect(getFunctionName(fetchMutation.mock.calls[0]![0])).toBe("webhooks:apiDeliveries");
    expect(fetchMutation.mock.calls[0]![1]).toMatchObject({ endpointId: ID, limit: 2, before: "js7zzz0000" });
    expect(countCall).toHaveBeenCalledTimes(1);
  });

  it("refuses a limit, a page or an id that can't be one, asking Convex nothing", async () => {
    for (const q of ["limit=0", "limit=101", "limit=x", "limit=", "before=../x"]) {
      expect((await listDeliveries(at(`/deliveries?${q}`), ID)).status, q).toBe(400);
    }
    expect((await testWebhook(at("/test", "POST"), "../x")).status).toBe(400);
    expect((await resendDelivery(at("/deliveries/x/resend", "POST"), ID, "../x")).status).toBe(400);
    expect(fetchMutation).not.toHaveBeenCalled();
  });

  it("answers what was queued, a missing one as a counted 404, and a spent hour as an uncounted 429 with its wait", async () => {
    fetchMutation.mockResolvedValue({ ok: true, id: "d2", status: "held" });
    expect((await (await testWebhook(at("/test", "POST"), ID)).json()).data).toEqual({ id: "d2", status: "held" });
    expect((await resendDelivery(at("/deliveries/js7abc0000/resend", "POST"), ID, "js7abc0000")).status).toBe(200);
    expect(fetchMutation.mock.calls[1]![1]).toMatchObject({ endpointId: ID, deliveryId: "js7abc0000" });
    fetchMutation.mockResolvedValue({ ok: false, message: "gone", code: "not_found" });
    expect((await testWebhook(at("/test", "POST"), ID)).status).toBe(404);
    expect(countCall).toHaveBeenCalledTimes(3);
    fetchMutation.mockResolvedValue({ ok: false, message: "That's 20", code: "send_limit", retryAfterSeconds: 1800 });
    const res = await testWebhook(at("/test", "POST"), ID);
    expect([res.status, res.headers.get("Retry-After"), (await res.json()).code]).toEqual([429, "1800", "send_limit"]);
    expect(countCall).toHaveBeenCalledTimes(3);
  });

  it("answers a sandbox key the docs' samples for the docs' endpoint, and asks Convex nothing", async () => {
    authenticate.mockResolvedValue({ ok: true, caller: { ...caller, sandbox: true } });
    for (const [id, run] of [
      ["listWebhookDeliveries", (e: string) => listDeliveries(at("/deliveries"), e)],
      ["testWebhook", (e: string) => testWebhook(at("/test", "POST"), e)],
      ["rotateWebhookSecret", (e: string) => rotateWebhookSecret(at("/rotate-secret", "POST"), e)],
      ["resendWebhookDelivery", (e: string) => resendDelivery(at("/x", "POST"), e, "js7abc123def456ghi789")],
    ] as const) {
      const doc = ENDPOINTS.find((e) => e.id === id)!;
      const res = await run(String(doc.params![0]!.example));
      expect((await res.json()).data, id).toEqual(doc.response.example);
      expect(res.headers.get("X-Sandbox")).toBe("true");
      expect((await run(ID)).status, id).toBe(404);
    }
    expect(fetchMutation).not.toHaveBeenCalled();
    expect(countCall).not.toHaveBeenCalled();
  });
});
