import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";

const revalidateTag = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidateTag, revalidatePath: vi.fn(), unstable_cache: (f: unknown) => f }));

import { SWITCH_READS } from "@/lib/switchReads";
import { POST } from "../route";

const call = (secret?: string) =>
  POST(new Request("https://permtracker.app/api/revalidate-switches", { method: "POST", headers: secret ? { "x-revalidate-secret": secret } : {} }));

describe("/api/revalidate-switches", () => {
  beforeEach(() => {
    revalidateTag.mockReset();
    vi.stubEnv("REVALIDATE_SECRET", "a-test-secret");
  });

  it("refuses a wrong or missing secret and touches nothing", async () => {
    expect((await call()).status).toBe(403);
    expect((await call("wrong")).status).toBe(403);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("marks every switch read stale, keeping the copy a page has until the next is made", async () => {
    expect((await call("a-test-secret")).status).toBe(200);
    expect(revalidateTag.mock.calls).toEqual(SWITCH_READS.map((n) => [`convex:${n}`, "max"]));
  });

  it("lists every switch a page reads through queryStatic", () => {
    const hits = execFileSync("grep", ["-rhoE", "queryStatic\\(\\s*api\\.[A-Za-z]+\\.[A-Za-z0-9]*([oO]pen)\\b", "src", "--include=*.tsx", "--include=*.ts"], { encoding: "utf8" });
    const read = [...hits.matchAll(/api\.(\w+)\.(\w+)/g)].map((m) => `${m[1]}:${m[2]}`);
    expect(read.length).toBeGreaterThan(4);
    expect([...new Set(read)].sort()).toEqual([...SWITCH_READS]);
  });
});
