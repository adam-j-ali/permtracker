import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const rows = vi.fn<(sql: string, args?: unknown[]) => Promise<unknown[]>>();
vi.mock("../client", () => ({ rows, one: vi.fn(), exec: vi.fn() }));

const { getNewEmployers } = await import("../byTheNumbers");

describe("employers new to PERM", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-25T17:00:00Z") });
    rows.mockReset();
  });
  afterEach(() => void vi.useRealTimers());

  it("takes the count, the weeks and the list from one read, so it never holds both database readers", async () => {
    // As the database orders them: the most cases first. It returns integers as text.
    const list = Array.from({ length: 10 }, (_, i) => ({ d: i < 4 ? "2026-12-15" : "2026-12-22", slug: `e-${i}`, name: `Employer ${i}`, cases: String(20 - i) }));
    rows.mockResolvedValue(list);
    const got = await getNewEmployers();
    expect(rows).toHaveBeenCalledTimes(1);
    expect(got.employers).toBe(10);
    expect(got.cases).toBe(155);
    expect(got.top.map((t) => t.slug)).toEqual(list.slice(0, 8).map((r) => r.slug));
    expect(got.weeks.find((w) => w.week === "2026-12-14")?.count).toBe(4);
    expect(got.weeks.find((w) => w.week === "2026-12-21")?.count).toBe(6);
  });
});
