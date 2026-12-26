/** The receipt lookup while its switch is off, which is how it ships: nothing offers it, and the address isn't an endpoint. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, expect, it, vi } from "vitest";

const authenticate = vi.fn();
vi.mock("../auth", () => ({ authenticate: (...a: unknown[]) => authenticate(...a) }));

import { POST as unknown } from "@/app/v1/[...unknown]/route";
import { POST } from "@/app/v1/uscis/receipt-status/route";
import { API_ERRORS } from "../errors";
import { ASSISTANT_TOOLS } from "../mcpTools";
import { openApiDocument } from "../openapi";
import { receiptLookupOpen } from "../receiptLookupOpen";

afterEach(() => vi.unstubAllEnvs());

it("opens on the exact word alone", () => {
  expect(receiptLookupOpen()).toBe(false);
  for (const [value, open] of [["", false], ["true", false], ["1", false], ["ON", false], ["on", true]] as const) {
    vi.stubEnv("RECEIPT_LOOKUP_API_OPEN", value);
    expect(receiptLookupOpen(), value).toBe(open);
  }
});

it("answers the address like any that isn't an endpoint, before a key is checked", async () => {
  const res = await POST(new Request("https://permtracker.app/v1/uscis/receipt-status", { method: "POST", body: '{"receipt":"SRC3512312345"}' }));
  const none = unknown();
  expect(res.status).toBe(404);
  // Each answer carries its own random id.
  const same = { requestId: "" };
  const [said, theirs] = [await res.json(), await none.json()];
  expect({ ...said, ...same, error: { ...said.error, ...same } }).toEqual({ ...theirs, ...same, error: { ...theirs.error, ...same } });
  expect(authenticate).not.toHaveBeenCalled();
});

it("is named by no document, tool or error", () => {
  const offered = JSON.stringify([openApiDocument(), ASSISTANT_TOOLS, API_ERRORS]);
  expect(offered).toContain("get_receipt_sample");
  expect(offered).not.toMatch(/receipt-status|get_receipt_status|getReceiptStatus|receipt_daily_limit|receipt_api_limit|looked up on its own/);
});

it("asks the developer page and the plan's usage for the switch before naming the limit", () => {
  for (const file of ["src/app/(site)/(public)/developers/page.tsx", "src/app/v1/me/route.ts"]) {
    expect(readFileSync(join(process.cwd(), file), "utf8"), file).toContain("receiptLookupOpen()");
  }
});
