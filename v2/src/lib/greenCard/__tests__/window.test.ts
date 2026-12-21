import { describe, expect, it } from "vitest";

import { windowPicture, windowWords } from "@/lib/greenCard/window";

describe("the current step's window against today", () => {
  const w = { started: "2026-04-14", from: "2026-12-18", to: "2027-02-09", likely: "2027-01-12" };

  it("runs from the step's start to the window's end, today and the likeliest day in between", () => {
    const pic = windowPicture(w, "2026-12-21")!;
    expect(pic.first).toBe("2026-04-14");
    expect(pic.last).toBe("2027-02-09");
    expect(pic.start).toBe(0);
    expect(pic.to).toBe(100);
    expect(pic.where).toBe("inside");
    expect(pic.today).toBeGreaterThan(pic.from);
    expect(pic.likely!).toBeGreaterThan(pic.today);
  });

  it("stretches to today once the window has passed, and says how far past", () => {
    const pic = windowPicture(w, "2027-03-11")!;
    expect(pic.last).toBe("2027-03-11");
    expect(pic.today).toBe(100);
    expect(pic.where).toBe("past");
    expect(windowWords(w, pic, "2027-03-11")).toContain("30 days past the window's end");
  });

  it("says how long until a window that hasn't opened, and draws none for a reversed window", () => {
    const pic = windowPicture(w, "2026-12-08")!;
    expect(pic.where).toBe("before");
    expect(windowWords(w, pic, "2026-12-08")).toContain("10 days before the window opens");
    expect(windowPicture({ ...w, from: "2027-03-01" }, "2026-12-21")).toBeNull();
  });

  it("drops a likeliest day outside the window rather than drawing it there", () => {
    expect(windowPicture({ ...w, likely: "2027-06-01" }, "2026-12-21")!.likely).toBeNull();
  });
});
