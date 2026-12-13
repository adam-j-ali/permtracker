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
