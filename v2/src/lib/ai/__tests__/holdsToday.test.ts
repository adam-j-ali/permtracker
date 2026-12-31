import { describe, expect, it } from "vitest";
import { asksTheirCases, holdsToday } from "../holdsToday";
import { getSystemPrompt } from "../system-prompt";

describe("what holds today, written into the turn", () => {
  it("tells the assistant TPS for Haiti ended before it picks a tool", () => {
    const facts = holdsToday("My client's TPS from Haiti: can they work?", "2026-12-31");
    expect(getSystemPrompt({ side: "managing", holdsToday: facts })).toContain("TPS for Haiti ended July 27, 2026.");
  });

  it("knows a nationality for its country, and says the proclamation's whole list so an unlisted country is known too", () => {
    const facts = holdsToday("Does the travel proclamation stop an immigrant visa for a Nigerian national, and what about an Indian national?", "2026-12-31").join(" ");
    expect(facts).toContain("Nigeria is listed in Proclamation 10998");
    expect(facts).toContain("No other country is listed");
    expect(facts).toContain("doesn't stop an I-485 filed inside the US");
  });

  it("says the 75-country pause ended, apart from the interview pause that goes on", () => {
    const facts = holdsToday("Is the 75-country immigrant visa pause still in effect?", "2026-12-31").join(" ");
    expect(facts).toContain("until a court ended it on August 21, 2026. That pause is over");
    expect(holdsToday("I've waited 75 days for my PERM", "2026-12-31")).toEqual([]);
  });

  it("names every country whose TPS is ending, with how long its people can work", () => {
    const facts = holdsToday("Which TPS countries are ending but not ended yet, and until when can they work?", "2026-12-31").join(" ");
    expect(facts).toContain("TPS for Lebanon ends February 12, 2027.");
    expect(facts).toContain("TPS for Sudan ends February 16, 2027.");
  });

  it("adds nothing to a question with no such record", () => {
    expect(holdsToday("When will a PERM filed in August be decided?", "2026-12-31")).toEqual([]);
    expect(getSystemPrompt({ side: "managing", holdsToday: [] })).not.toContain("What holds today");
  });

  it("knows when someone asks about the cases they manage", () => {
    expect(["what changed that affects my cases", "which of our clients need an extension"].every(asksTheirCases)).toBe(true);
    expect(asksTheirCases("how long does an I-140 take")).toBe(false);
  });

  it("carries the rules a model remembers in an older form: the cap-gap's April 1, and the marriage rule's three years", () => {
    expect(holdsToday("My OPT ends before October and my employer filed an H-1B cap petition. Can I keep working?", "2026-12-31").join(" ")).toContain("until April 1");
    expect(holdsToday("How early can I apply for citizenship if I'm married to a US citizen?", "2026-12-31").join(" ")).toContain("must be complete when you file");
    expect(holdsToday("Which H-1B employers filed most in Texas?", "2026-12-31")).toEqual([]);
  });
});
