import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const names = vi.fn();
const jobFilings = vi.fn();
vi.mock("@/lib/db/findNames", () => ({
  FIND_READS: { names: (t: string) => names(t), jobFilings: (t: string) => jobFilings(t) },
}));

import { GET } from "../route";
import { resetListPagingForTests } from "@/lib/net/deepPaging";

/** GET /find?q=: the homepage's one box, answered with a redirect that works with JavaScript off. */

const get = (q: string | null, headers: Record<string, string> = {}) =>
  GET(new Request(`https://permtracker.app/find${q === null ? "" : `?q=${encodeURIComponent(q)}`}`, { headers }));

describe("GET /find", () => {
  beforeEach(() => {
    names.mockReset();
    jobFilings.mockReset();
    names.mockResolvedValue([]);
    jobFilings.mockResolvedValue(0);
    resetListPagingForTests();
    vi.stubEnv("SEARCH_API", "on");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends a case number to its page with a 307 and a path, never another host", async () => {
    const r = await get("G10026125868956");
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toBe("/perm-case-status?case=G-100-26125-868956");
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(names).not.toHaveBeenCalled();
  });

  it("sends a receipt to its lookup", async () => {
    const r = await get("IOE0000000001");
    expect(r.headers.get("location")).toBe("/uscis-case-status?receipt=IOE0000000001");
  });

  it("opens an employer's page when the words are its name", async () => {
    names.mockResolvedValue([{ kind: "employer", name: "MICROSOFT CORPORATION", slug: "microsoft-corporation", cases: 52_000 }]);
    const r = await get("Microsoft");
    expect(r.headers.get("location")).toBe("/perm-employers/microsoft-corporation");
    expect(names).toHaveBeenCalledWith("Microsoft");
  });

  it("opens a law firm's page", async () => {
    names.mockResolvedValue([
      { kind: "attorney", name: "FRAGOMEN, DEL REY, BERNSEN & LOEWY, LLP", slug: "fragomen-del-rey-bernsen-loewy", cases: 180_000 },
    ]);
    expect((await get("Fragomen")).headers.get("location")).toBe("/perm-attorneys/fragomen-del-rey-bernsen-loewy");
  });

  it("reads anything else as the full search with its filters", async () => {
    const r = await get("software engineer texas 2025");
    expect(r.headers.get("location")).toBe(
      "/case-search?q=software+engineer&filed_from=2025-01-01&filed_to=2025-12-31&state=TX",
    );
  });

  it("writes the earlier search's address while the master search is off", async () => {
    vi.stubEnv("SEARCH_API", "");
    expect((await get("software engineer texas 2025")).headers.get("location")).toBe("/case-search?q=software+engineer+texas+2025");
  });

  it("sends no words, or no q at all, to the full search", async () => {
    expect((await get("")).headers.get("location")).toBe("/case-search");
    expect((await get(null)).headers.get("location")).toBe("/case-search");
  });

  it("cuts a long line before reading it", async () => {
    const r = await get("a".repeat(5_000));
    expect(r.status).toBe(307);
    expect(new URL(r.headers.get("location")!, "https://x.test").searchParams.get("q")!.length).toBeLessThanOrEqual(120);
    for (const [text] of names.mock.calls) expect(String(text).length).toBeLessThanOrEqual(120);
  });

  it("searches the words when the names can't be read", async () => {
    names.mockRejectedValue(new Error("database away"));
    const r = await get("Microsoft");
    expect(r.status).toBe(307);
    expect(r.headers.get("location")).toBe("/case-search?q=Microsoft");
  });

  it("counts each ask against the name search's allowance, and refuses past it with a 429, not a redirect", async () => {
    const headers = { "x-forwarded-for": "203.0.113.9" };
    let last: Response | null = null;
    for (let i = 0; i < 10_001 && (last === null || last.status === 307); i++) last = await get("G10026125868956", headers);
    expect(last!.status).toBe(429);
    expect(last!.headers.get("retry-after")).toBeTruthy();
  });

  it("exports only its handler", () => {
    const source = readFileSync(join(__dirname, "..", "route.ts"), "utf8");
    expect([...source.matchAll(/^export\s+(?:async\s+)?(?:function|const|let)\s+(\w+)/gm)].map((m) => m[1])).toEqual(["GET"]);
  });
});
