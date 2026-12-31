import { describe, expect, it } from "vitest";
import { asksTheirCases, holdsToday } from "../holdsToday";
import { getSystemPrompt } from "../system-prompt";

describe("what holds today, written into the turn", () => {
  it("tells the assistant TPS for Haiti ended before it picks a tool", () => {
    const facts = holdsToday("My client's TPS from Haiti: can they work?", "2026-12-31");
    expect(getSystemPrompt({ side: "managing", holdsToday: facts })).toContain("TPS for Haiti ended July 27, 2026.");
  });

  it("adds nothing to a question with no such record", () => {
    expect(holdsToday("When will a PERM filed in August be decided?", "2026-12-31")).toEqual([]);
    expect(getSystemPrompt({ side: "managing", holdsToday: [] })).not.toContain("What holds today");
  });

  it("knows when someone asks about the cases they manage", () => {
    expect(["what changed that affects my cases", "which of our clients need an extension"].every(asksTheirCases)).toBe(true);
    expect(asksTheirCases("how long does an I-140 take")).toBe(false);
  });
});
