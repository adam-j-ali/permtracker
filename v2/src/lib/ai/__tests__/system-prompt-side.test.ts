import { describe, expect, it } from "vitest";

import { getSystemPrompt } from "../system-prompt";

describe("the assistant knows which side the person is on", () => {
  it("never tells the model every user is an attorney", () => {
    const base = getSystemPrompt();
    expect(base).not.toMatch(/used by attorneys and paralegals to manage/);
    expect(base).toMatch(/people waiting on their own green card or visa/);
  });

  it("tells it a waiting person has no clients, and a case manager that they manage cases", () => {
    const waiting = getSystemPrompt({ side: "waiting", currentDate: "2026-12-13" });
    expect(waiting).toMatch(/Who this is: a person waiting on their own case/);
    expect(waiting).toMatch(/Don't assume they have clients or a firm/);
    const managing = getSystemPrompt({ side: "managing", currentDate: "2026-12-13" });
    expect(managing).toMatch(/Who this is: someone who manages cases for others/);
    expect(managing).not.toMatch(/waiting on their own case \(or/);
  });
});

describe("the debarment rule it's told", () => {
  it("is up to three years, under 656.31(f), and never read from a hold", () => {
    const line = getSystemPrompt().split("\n").find((l) => l.includes("656.31(f)"));
    expect(line).toMatch(/up to three years/);
    expect(line).toMatch(/hold .*isn't a debarment.*180 days at first.*may extend it/);
  });
});

describe("the additional recruitment steps it's told", () => {
  it("names the regulation's ten, radio and television as one, newspapers apart from them", () => {
    const said = getSystemPrompt().match(/one of the rule's (\d+) \(20 CFR 656\.17\(e\)\(1\)\(ii\)\(A\) to \(J\)\): (.+?)\. When you list/);
    expect(said?.[1]).toBe("10");
    const steps = said![2]!.split("; ");
    expect(steps).toHaveLength(10);
    expect(steps).toContain("local or ethnic newspaper");
    expect(steps).toContain("radio ad or television ad");
  });
});
