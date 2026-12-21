import { describe, expect, it } from "vitest";

import { buildSystemPromptWithContext } from "@/lib/ai/system-prompt";

describe("the chat's instructions for each side", () => {
  it("speaks plainly to a person waiting on their own case, never in the attorneys' shorthand", () => {
    const p = buildSystemPromptWithContext({ side: "waiting" });
    expect(p).toContain("a person waiting on their own case");
    expect(p).toContain("never by stage codes");
    expect(p).not.toContain("attorneys value efficiency");
    // The shared rules hold on both sides.
    expect(p).toContain('NEVER mention "tool calls"');
  });

  it("keeps the case managers' rules for a case manager", () => {
    const p = buildSystemPromptWithContext({ side: "managing" });
    expect(p).toContain("attorneys value efficiency");
    expect(p).not.toContain("Response Guidelines (a person waiting on their own case)");
  });
});
