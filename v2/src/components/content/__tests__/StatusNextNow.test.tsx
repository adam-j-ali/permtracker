import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { NextEntry, NextStatusesDoc } from "@/lib/uscisNext";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/uscisSample", () => ({ getSampleNext: read }));

const { keyOf, StatusNextNow } = await import("../StatusNextNow");

const RFE = "Response To USCIS' Request For Evidence Was Received";
const entry = (next: [string, number, number | null][], moves = 100): NextEntry => ({
  form: null,
  status: RFE,
  moves,
  timed: moves,
  next: next.map(([status, n, median]) => ({ status, n, timed: n, median })),
});
const doc = (e: NextEntry): NextStatusesDoc => ({ as_of: "2026-12-25", from: "2026-11-23", days: 32, window: 90, floor: 30, entries: [e] });

describe("what came next, in an article", () => {
  it("names statuses until little is left, so the unnamed part is never the biggest", () => {
    const { named, rest } = keyOf(entry([["Case Approved", 30, null], ["Case Was Denied", 28, null], ["Interview Was Scheduled", 20, null], ["Case Was Reopened", 12, null], ["", 10, null]]));
    expect(named.map((s) => s.status)).toEqual(["Case Approved", "Case Was Denied", "Interview Was Scheduled", "Case Was Reopened"]);
    expect(rest).toBe(10);
  });

  it("stops at five, and at one when one is nearly all of them", () => {
    expect(keyOf(entry([["a", 15, null], ["b", 15, null], ["c", 15, null], ["d", 15, null], ["e", 15, null], ["f", 15, null]])).named).toHaveLength(5);
    expect(keyOf(entry([["a", 91, 18], ["b", 4, null]]))).toMatchObject({ named: [{ status: "a" }], rest: 9 });
  });

  it("says how long only where it was timed, and links the status's own page", async () => {
    read.mockResolvedValue(doc(entry([["Case Approved", 60, 6], ["Case Was Denied", 40, null]])));
    const { container } = render(await StatusNextNow({ status: RFE }));
    const text = container.textContent!.replace(/\s+/g, " ");
    expect(text).toContain("60% Case Approved, usually about 6 days later");
    expect(text).toMatch(/40% Case Was Denied(?!,)/);
    expect(text).not.toContain("Something else");
    expect(container.querySelector("a")!.getAttribute("href")).toBe("/uscis-case-statuses/response-to-uscis-request-for-evidence-was-received");
  });

  it("points at the status's page when the figures can't be read", async () => {
    read.mockRejectedValue(new Error("down"));
    const { container } = render(await StatusNextNow({ status: RFE }));
    expect(container.textContent).toContain("can't be read right now");
    expect(container.querySelector("figure")).toBeNull();
  });
});
