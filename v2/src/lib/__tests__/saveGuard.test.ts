import { describe, expect, it } from "vitest";

import { inBackground, isSaving } from "../saveGuard";

describe("leaving the page", () => {
  it("asks only while something the person is saving is on its way", async () => {
    expect(isSaving({ inflightMutations: 0, inflightActions: 0 })).toBe(false);
    expect(isSaving({ inflightMutations: 1, inflightActions: 0 })).toBe(true);

    let done = () => {};
    const ping = inBackground(new Promise<void>((resolve) => (done = resolve)));
    expect(isSaving({ inflightMutations: 1, inflightActions: 0 })).toBe(false);
    expect(isSaving({ inflightMutations: 2, inflightActions: 0 })).toBe(true);
    done();
    await ping;
    expect(isSaving({ inflightMutations: 1, inflightActions: 0 })).toBe(true);
  });

  it("counts a ping that failed as over", async () => {
    await inBackground(Promise.reject(new Error("no connection"))).catch(() => {});
    expect(isSaving({ inflightMutations: 1, inflightActions: 0 })).toBe(true);
  });
});
