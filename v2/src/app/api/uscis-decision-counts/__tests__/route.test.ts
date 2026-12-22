import { beforeEach, describe, expect, it, vi } from "vitest";

const one = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", () => ({ one, rows: vi.fn() }));

import { resetDecisionReadsForTests } from "@/lib/db/uscisDecisions";
import { GET } from "../route";

const ask = (form: string) => GET(new Request(`http://localhost/api/uscis-decision-counts?form=${form}`));
const DAYS = JSON.stringify({ form: "I-90", from: "2026-12-01", to: "2026-12-02", months: { "2026-12": [[5, 1], [6, 0]] } });

describe("one form's decision counts", () => {
  beforeEach(() => {
    one.mockReset();
    resetDecisionReadsForTests();
  });

  it("reads the form's own document by its key", async () => {
    one.mockImplementation(async (sql: string, args?: string[]) => (args?.[0] === "uscis_decision_days:I-90" ? { json: DAYS } : null));
    const res = await ask("I-90");
    expect(await res.json()).toEqual({ form: "I-90", days: { from: "2026-12-01", to: "2026-12-02", days: [[5, 1], [6, 0]] }, official: null });
    expect(one.mock.calls.some(([, args]) => args?.[0] === "uscis_decision_days:I-90")).toBe(true);
  });

  it("refuses a malformed form before reading, has no count for an unknown one, and says a failed read is one", async () => {
    for (const f of ["", "i-90", "I-90'--", "every"]) expect((await ask(encodeURIComponent(f))).status).toBe(400);
    expect(one).not.toHaveBeenCalled();
    one.mockResolvedValue(null);
    expect((await ask("I-999")).status).toBe(404);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    one.mockRejectedValue(new Error("database is locked"));
    const res = await ask("all");
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    err.mockRestore();
  });
});
