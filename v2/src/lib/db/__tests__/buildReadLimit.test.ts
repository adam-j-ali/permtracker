import { describe, expect, it } from "vitest";

import { buildReadLimit, readLimiter, readsAtOnce } from "../buildReadLimit";

describe("the build's database read limit", () => {
  it("never runs more reads at once than its limit, and runs every one", async () => {
    const limited = readLimiter(3);
    let inFlight = 0;
    let most = 0;
    const done: number[] = [];
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        limited(async () => {
          inFlight += 1;
          most = Math.max(most, inFlight);
          await new Promise((r) => setTimeout(r, 1 + (i % 3)));
          inFlight -= 1;
          done.push(i);
          return i;
        }),
      ),
    );
    expect(most).toBe(3);
    expect(done.sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i));
  });

  it("frees its slot when a read fails", async () => {
    const limited = readLimiter(1);
    await expect(limited(() => Promise.reject(new Error("down")))).rejects.toThrow("down");
    await expect(limited(() => Promise.resolve("next"))).resolves.toBe("next");
  });

  it("reads its limit from BUILD_DB_READS, else 4", () => {
    expect(buildReadLimit({})).toBe(4);
    expect(buildReadLimit({ BUILD_DB_READS: "6" })).toBe(6);
    expect(buildReadLimit({ BUILD_DB_READS: "0" })).toBe(4);
    expect(buildReadLimit({ BUILD_DB_READS: "x" })).toBe(4);
  });

  it("holds a development server to one read and never limits the live site", () => {
    expect(readsAtOnce({ NODE_ENV: "development" })).toBe(1);
    expect(readsAtOnce({ NODE_ENV: "development", DEV_DB_READS: "4" })).toBe(4);
    expect(readsAtOnce({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build" })).toBe(4);
    expect(readsAtOnce({ NODE_ENV: "production", DEV_DB_READS: "2", BUILD_DB_READS: "2" })).toBeNull();
  });
});
