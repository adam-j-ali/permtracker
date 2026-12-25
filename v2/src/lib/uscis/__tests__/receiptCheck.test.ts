/** The receipt-alert check by hand: what it decides, that it asks only the sandbox, and that it's shut by default. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const fetchCaseStatus = vi.hoisted(() => vi.fn());
vi.mock("../torchClient", () => ({ fetchCaseStatus, SANDBOX_CALLER_HEADER: "x-pt-uscis-sandbox" }));

import { POST } from "@/app/api/uscis-receipt-check/route";

import { alertGroup, checkReceipts } from "../receiptCheck";
import { SANDBOX_KNOWN_RECEIPT as KNOWN, SANDBOX_UNKNOWN_RECEIPT as UNKNOWN } from "../sandboxReceipts";

const found = (statusText: string) => ({
  kind: "ok",
  raw: null,
  status: { receipt: KNOWN, formType: "I-140", statusText, statusDesc: "", submittedAt: null, modifiedAt: "2023-09-05T14:28:46", history: [] },
});
const now = () => new Date("2026-12-28T15:00:00Z");
const decide = async (answer: unknown, told: string | null) => {
  fetchCaseStatus.mockResolvedValueOnce(answer);
  return (await checkReceipts([{ receipt: KNOWN, told }], { now }))[0]!;
};

beforeEach(() => {
  fetchCaseStatus.mockReset();
  vi.stubEnv("REVALIDATE_SECRET", "site-secret");
  vi.stubEnv("USCIS_DEMO_OPEN", "on");
});
afterEach(() => vi.unstubAllEnvs());

describe("what a run decides", () => {
  it.each([
    ["the first status found is the starting point", found("Case Was Received"), null, "baseline"],
    ["the status they know tells nobody", found("Case Was Received"), "Case Was Received", "unchanged"],
    ["a new status would queue an alert", found("Case Was Approved"), "Case Was Received", "alert"],
    ["a number USCIS has no case for tells nobody", { kind: "not_found" }, "Case Was Received", "no-case"],
    ["USCIS not answering changes nothing", { kind: "unavailable", httpStatus: 503 }, "Case Was Received", "retry"],
    ["a refused key changes nothing", { kind: "unauthorized" }, "Case Was Received", "retry"],
  ])("%s", async (_name, answer, told, decision) => {
    expect((await decide(answer, told)).decision).toBe(decision);
  });

  it("builds the result the alerts take, with its form, group and USCIS's day", async () => {
    expect((await decide(found("Case Was Received"), null)).result).toEqual({
      receipt: KNOWN, status: "Case Was Received", group: "waiting", form: "I-140", checkedAt: now().getTime(), uscisOn: "2023-09-05",
    });
    expect(alertGroup("A title nobody has listed")).toBe("other");
  });

  it("asks the sandbox by name, whatever keys the site runs on", async () => {
    await decide({ kind: "not_found" }, null);
    expect(fetchCaseStatus.mock.calls[0]![1]).toMatchObject({ env: "sandbox", source: "check" });
  });
});

describe("POST /api/uscis-receipt-check", () => {
  const post = (secret: string | null, body: unknown = {}) =>
    POST(new Request("https://permtracker.app/api/uscis-receipt-check", { method: "POST", headers: secret ? { "x-pt-uscis-sandbox": secret } : {}, body: JSON.stringify(body) }));

  it("is absent while the demo is closed, and refuses anyone without the site's secret", async () => {
    expect((await post(null)).status).toBe(401);
    expect((await post("a-guess")).status).toBe(401);
    vi.stubEnv("USCIS_DEMO_OPEN", "");
    expect((await post("site-secret")).status).toBe(404);
    expect(fetchCaseStatus).not.toHaveBeenCalled();
  });

  it("asks about its own two test numbers, whatever the body names", async () => {
    fetchCaseStatus.mockResolvedValueOnce(found("Case Was Approved")).mockResolvedValueOnce({ kind: "not_found" });
    const res = await post("site-secret", { told: "Case Was Received", receipt: "IOE0000000012", lines: [] });
    const body = await res.json();
    expect(body.lines.map((l: { receipt: string; decision: string }) => [l.receipt, l.decision])).toEqual([[KNOWN, "alert"], [UNKNOWN, "no-case"]]);
    expect(body.sent).toBe(0);
    expect(fetchCaseStatus.mock.calls.map((c) => c[0])).toEqual([KNOWN, UNKNOWN]);
  });
});
