import { describe, expect, it } from "vitest";

import { facilityName, newestWholeMonth, yearEarlier, type IceDetentionDoc } from "@/lib/iceDetention";

describe("ICE detention helpers", () => {
  it("reads ICE's capitals as title case and keeps agencies, kinds, initials and numbers", () => {
    expect(facilityName("ADAMS COUNTY CORRECTIONAL CENTER")).toBe("Adams County Correctional Center");
    expect(facilityName("ADELANTO ICE PROCESSING CENTER")).toBe("Adelanto ICE Processing Center");
    expect(facilityName("BAKER C. I.")).toBe("Baker C. I.");
    expect(facilityName("MOSHANNON VALLEY PROCESSING CENTER II")).toBe("Moshannon Valley Processing Center II");
    expect(facilityName("BUREAU OF PRISONS FCI 3")).toBe("Bureau of Prisons FCI 3");
    expect(facilityName("Already Mixed Case")).toBe("Already Mixed Case");
  });

  it("takes the newest whole month, never the partial one, and finds the same month a year earlier", () => {
    const doc = {
      months: [
        { month: "2025-06", adp: 56000, partial: false },
        { month: "2026-06", adp: 59425, partial: false },
        { month: "2026-07", adp: 65634, partial: true },
      ],
    } as unknown as IceDetentionDoc;
    expect(newestWholeMonth(doc)?.month).toBe("2026-06");
    expect(yearEarlier(doc, "2026-06")?.adp).toBe(56000);
    expect(yearEarlier(doc, "2026-07")).toBeNull();
  });
});
