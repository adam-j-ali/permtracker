import { describe, expect, it } from "vitest";

import { waitedInBar, windowPicture, windowWords } from "@/lib/greenCard/window";
import { daysBetween } from "@/lib/time";
import { addDaysToISO } from "@convex/lib/dateValidation";

describe("the current step's window against today", () => {
  const w = { step: "perm" as const, started: "2026-04-14", from: "2026-12-18", to: "2027-02-09", likely: "2027-01-12" };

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

  it("prints the days waited inside the bar only until the window opens", () => {
    const said = (win: typeof w, day: string) => waitedInBar(win, windowPicture(win, day)!, day);
    expect(said(w, "2026-12-08")).toBe("8 months so far");
    expect(said(w, "2026-12-21")).toBeNull();
    expect(said(w, "2027-03-11")).toBeNull();
  });

  it("drops a likeliest day outside the window rather than drawing it there", () => {
    expect(windowPicture({ ...w, likely: "2027-06-01" }, "2026-12-21")!.likely).toBeNull();
  });
});

describe("a long wait with a near window", () => {
  const started = "2025-09-01";
  const today = addDaysToISO(started, 480);

  it("gives the time gone a fixed share and draws the rest to scale", () => {
    const w = { step: "i485" as const, started, from: addDaysToISO(today, 20), to: addDaysToISO(today, 40), likely: null };
    const pic = windowPicture(w, today)!;
    expect(daysBetween(started, today)).toBe(480);
    expect(pic.squeezed).toBe(true);
    expect(pic.today).toBe(32);
    expect(pic.from).toBeCloseTo(32 + (68 * daysBetween(today, w.from)) / daysBetween(today, w.to));
    expect(pic.to - pic.from).toBeGreaterThanOrEqual(20);
  });

  it("puts today halfway through the window when it is, squeezed or not", () => {
    const inside = (before: number) => {
      const w = { step: "i485" as const, started, from: addDaysToISO(started, before), to: addDaysToISO(started, before + 120), likely: null };
      const pic = windowPicture(w, addDaysToISO(started, before + 60))!;
      return { squeezed: pic.squeezed, along: (pic.today - pic.from) / (pic.to - pic.from) };
    };
    for (const before of [130, 480]) {
      expect(inside(before).squeezed).toBe(before === 480);
      expect(inside(before).along).toBeCloseTo(0.5);
    }
  });

  it("keeps one straight scale for a short wait", () => {
    const now = addDaysToISO(started, 30);
    const w = { step: "i485" as const, started, from: addDaysToISO(now, 20), to: addDaysToISO(now, 40), likely: null };
    const pic = windowPicture(w, now)!;
    expect(pic.squeezed).toBe(false);
    expect(pic.today).toBeCloseTo((100 * daysBetween(started, now)) / daysBetween(started, w.to));
  });

  it("keeps one straight scale for one likely day, so a case nearly there looks it", () => {
    const day = addDaysToISO(today, 40);
    const pic = windowPicture({ step: "i485", started, from: day, to: day, likely: day }, today)!;
    expect(pic.squeezed).toBe(false);
    expect(pic.today).toBeCloseTo((100 * 480) / 520);
  });

  it("keeps one straight scale once the window has passed", () => {
    const w = { step: "i485" as const, started, from: addDaysToISO(today, -40), to: addDaysToISO(today, -20), likely: null };
    const pic = windowPicture(w, today)!;
    expect(pic.squeezed).toBe(false);
    expect(pic.from).toBeCloseTo((100 * daysBetween(started, w.from)) / daysBetween(started, today));
  });
});
