import { beforeEach, describe, expect, it, vi } from "vitest";

const exec = vi.fn();
const one = vi.fn();
vi.mock("./client", () => ({ exec: (...a: unknown[]) => exec(...a), one: (...a: unknown[]) => one(...a), rows: vi.fn() }));

import { recheckWords } from "@/lib/dolRecheck";
import { recheckCase, RECHECKS_PER_DAY } from "./caseRecheck";

const CASE = "G-100-26001-000001";
const NOW = new Date("2026-12-24T17:30:00Z");
const dol = (value: unknown, ok = true) => vi.fn(async () => new Response(JSON.stringify({ value }), { status: ok ? 200 : 503 }));

/** The counters read `used`; our record holds `held`. */
function world(held: string | null, used = 1) {
  one.mockImplementation(async (sql: string) => (/perm_docs/.test(sql) ? { n: used } : held ? { current_status: held } : null));
}

beforeEach(() => {
  exec.mockReset();
  one.mockReset();
});

describe("asking DOL again about a case on appeal", () => {
  it("answers what DOL shows now and whether it moved", async () => {
    world("RECONSIDERATION APPEALS");
    const same = await recheckCase(CASE, dol([{ caseNumber: CASE, caseStatus: "Reconsideration Appeals" }]), NOW);
    expect(same).toEqual({ ok: true, status: "Reconsideration Appeals", moved: false, checkedAt: NOW.getTime() });
    expect(recheckWords(same)).toBe("Still Reconsideration Appeals, checked with DOL at 12:30 PM ET.");
    const moved = await recheckCase(CASE, dol([{ caseNumber: CASE, caseStatus: "CERTIFIED" }]), NOW);
    expect(moved).toMatchObject({ ok: true, moved: true });
    expect(recheckWords(moved)).toBe("DOL’s status is now Certified, checked at 12:30 PM ET. This page follows at our next daily check.");
  });

  it("charges its budget first, and a spent one never reaches DOL or our records", async () => {
    world("BALCA APPEALS", RECHECKS_PER_DAY);
    const f = dol([]);
    expect(await recheckCase(CASE, f, NOW)).toEqual({ ok: false, reason: "budget" });
    expect(exec).toHaveBeenCalledTimes(1);
    expect(f).not.toHaveBeenCalled();
    expect(one.mock.calls.every(([sql]) => /perm_docs/.test(String(sql)))).toBe(true);
  });

  it("asks DOL only about a case our record has on appeal, and writes nothing but its counts", async () => {
    for (const held of ["ANALYST REVIEW", "DENIED", null]) {
      world(held);
      const f = dol([]);
      expect(await recheckCase(CASE, f, NOW)).toEqual({ ok: false, reason: "not-eligible" });
      expect(f).not.toHaveBeenCalled();
    }
    expect(exec.mock.calls.every(([sql]) => /perm_docs/.test(String(sql)))).toBe(true);
    const f = dol([]);
    expect(await recheckCase("P-100-26001-000001", f, NOW)).toEqual({ ok: false, reason: "not-eligible" });
  });

  it("never reads DOL's silence as no record", async () => {
    world("BALCA APPEALS");
    expect(await recheckCase(CASE, dol([], false), NOW)).toEqual({ ok: false, reason: "unavailable" });
    expect(await recheckCase(CASE, dol([]), NOW)).toEqual({ ok: false, reason: "none" });
  });
});
