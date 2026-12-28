import { beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/client", () => ({ rows: read }));

import { GET } from "../route";

const ask = (q: string) => GET(new Request(`http://localhost/api/reported-step?${q}`));
const body = JSON.stringify({ today: "2026-12-22", from: "2026-01-01", rows: [[300, 40], [301, 50], [302, 60], [303, 70], [304, 80], [340, 90]] });

describe("a reported step over a picked time frame", () => {
  beforeEach(() => {
    read.mockReset();
  });

  it("answers with counts over the frame, and never a case's own days", async () => {
    read.mockResolvedValue([{ body }]);
    const got = await (await ask("step=i485-ap&time=2026-10-01..2026-11-15")).json();
    expect(got).toMatchObject({ n: 5, median: 60, from: "2026-10-01", to: "2026-11-15" });
    expect(got).not.toHaveProperty("rows");
    expect(await (await ask("step=i485-ap&time=1")).json()).toMatchObject({ n: 1, median: null, within: null });
  });

  it("refuses a malformed ask before reading, and says a failed read is one", async () => {
    for (const q of ["", "step=i485-ap&time=7", "step=a'b", "step=i485-ap&basis=x", "step=i485-ap&by=x"]) expect((await ask(q)).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
    read.mockResolvedValue([]);
    expect((await ask("step=nothing")).status).toBe(404);
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    read.mockRejectedValue(new Error("database is locked"));
    const res = await ask("step=i485-ead");
    expect(res.status).toBe(503);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    err.mockRestore();
  });

  it("counts a list of steps at once, leaving out a step nobody reported, and refuses too long a list", async () => {
    read.mockImplementation(async (_sql: string, [key]: string[]) => (key.endsWith(":i485-ap") ? [{ body }] : []));
    expect(await (await ask("steps=i485-ap,i485-ead&time=all")).json()).toEqual({ "i485-ap": expect.objectContaining({ n: 6 }) });
    for (const q of ["steps=", "steps=a'b", `steps=${Array.from({ length: 41 }, () => "perm").join(",")}`]) expect((await ask(q)).status).toBe(400);
  });
});
