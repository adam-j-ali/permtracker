import { describe, expect, it } from "vitest";

import { DESIGNATIONS } from "@convex/lib/tpsDesignations";
import { openWindows, tpsRow, tpsRows } from "@/lib/tpsPage";

const byCode = (code: string) => DESIGNATIONS.find((d) => d.country === code)!;

describe("where a country's TPS stands on a day", () => {
  it("keeps a termination in force through its own day, and ended from the next", () => {
    const lebanon = byCode("LB");
    expect(tpsRow(lebanon, "2026-12-14")).toMatchObject({ state: "ending", until: "2027-02-12" });
    expect(tpsRow(lebanon, "2027-02-12").state).toBe("ending");
    expect(tpsRow(lebanon, "2027-02-13").state).toBe("ended");
  });

  it("gives no last day where USCIS says TPS goes on past the notice's period, or the sources disagree", () => {
    expect(tpsRow(byCode("SV"), "2026-12-14")).toMatchObject({ state: "in-force", until: null });
    expect(tpsRow(byCode("NP"), "2026-12-14")).toMatchObject({ state: "ended-undated", until: null });
  });

  it("reads each designated country's re-registration window on the day, closed once its last day has passed", () => {
    expect(tpsRow(byCode("UA"), "2025-03-18").window?.state).toBe("open");
    expect(tpsRow(byCode("UA"), "2025-03-19").window?.state).toBe("closed");
  });

  it("splits the countries into TPS now and TPS ended, each once", () => {
    const { now, ended } = tpsRows("2026-12-14");
    expect(now.map((r) => r.d.country)).toEqual(["SV", "LB", "SD", "UA"]);
    expect(now.length + ended.length).toBe(DESIGNATIONS.length);
    expect(openWindows(now)).toEqual([]);
    // The latest end first.
    expect(ended[0]!.until! >= ended[1]!.until!).toBe(true);
  });
});
