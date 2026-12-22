import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** The name list behind "did you mean" is reloaded every six hours without a visitor waiting for it. */
const { rows } = vi.hoisted(() => ({ rows: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/client", () => ({ rows }));

const names = (name: string) => async (sql: string, args: number[]) =>
  sql.includes("perm_entities") && args[0] === 0 ? [{ slug: "a", name, n: 5 }] : [];

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-22T17:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  rows.mockReset();
});

describe("the name list after six hours", () => {
  it("answers from the old list while the new one loads, then from the new one", async () => {
    rows.mockImplementation(names("Microsoft Corporation"));
    const { suggestNames } = await import("@/lib/db/nameSuggest");
    expect((await suggestNames("employer", "microsfot"))[0]?.name).toBe("Microsoft Corporation");
    vi.setSystemTime(new Date("2026-12-22T23:30:00Z"));
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    rows.mockImplementation(async (sql: string, args: number[]) => (await gate, names("Microsoft Corp")(sql, args)));
    expect((await suggestNames("employer", "microsfot"))[0]?.name).toBe("Microsoft Corporation");
    release();
    await vi.waitFor(async () => expect((await suggestNames("employer", "microsfot"))[0]?.name).toBe("Microsoft Corp"));
  });

  it("keeps the old list when the reload fails", async () => {
    rows.mockImplementation(names("Microsoft Corporation"));
    const { suggestNames } = await import("@/lib/db/nameSuggest");
    await suggestNames("employer", "microsfot");
    vi.setSystemTime(new Date("2026-12-22T23:30:00Z"));
    rows.mockRejectedValue(new Error("busy"));
    await suggestNames("employer", "microsfot");
    await new Promise((r) => setTimeout(r, 20));
    expect((await suggestNames("employer", "microsfot"))[0]?.name).toBe("Microsoft Corporation");
  });
});
