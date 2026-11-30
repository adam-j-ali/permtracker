import { describe, expect, it } from "vitest";

import { timelineFromCase } from "@/lib/caseTimelinePrefill";

const TODAY = "2026-11-29";

describe("timelineFromCase", () => {
  it("fills the share form from an adjustment case's own dates, category, country and premium", () => {
    expect(
      timelineFromCase(
        {
          ebCategory: "EB-2",
          countryOfBirth: "IN",
          greenCardPath: "adjustment",
          i140PremiumProcessing: true,
          i140FilingDate: "2025-01-10",
          i140ApprovalDate: "2025-01-25",
          i485FilingDate: "2025-08-01",
          i485BiometricsDate: "2025-09-02",
          i485InterviewDate: "2026-03-04",
          eadApprovalDate: "2025-11-20",
          apApprovalDate: "2025-12-01",
          i485ApprovalDate: "2026-04-01",
          cardReceivedDate: "2026-04-20",
        },
        TODAY,
      ),
    ).toEqual({
      category: "eb2",
      country: "india",
      route: "adjustment",
      premium: true,
      i140FiledOn: "2025-01-10",
      i140ApprovedOn: "2025-01-25",
      i485FiledOn: "2025-08-01",
      biometricsOn: "2025-09-02",
      interviewOn: "2026-03-04",
      eadOn: "2025-11-20",
      apOn: "2025-12-01",
      greenCardOn: "2026-04-01",
      cardArrivedOn: "2026-04-20",
    });
  });

  it("reads each category the community form knows, from the subclass or the older I-140 category", () => {
    const cat = (c: Parameters<typeof timelineFromCase>[0]) => timelineFromCase(c, TODAY).category;
    expect(cat({ ebCategory: "EB-1B" })).toBe("eb1");
    expect(cat({ ebCategory: "EB-2-NIW" })).toBe("eb2-niw");
    expect(cat({ ebCategory: "EB-3-skilled" })).toBe("eb3");
    expect(cat({ ebCategory: "EB-3-other" })).toBe("eb3-other");
    expect(cat({ ebCategory: "EB-5" })).toBeUndefined();
    expect(cat({ i140Category: "EB-3" })).toBe("eb3");
  });

  it("charges the country the bulletin charges: a chargeability over the birth country, the rest as rest of world", () => {
    expect(timelineFromCase({ countryOfBirth: "IN", chargeabilityCountry: "CA" }, TODAY).country).toBe("row");
    expect(timelineFromCase({ countryOfBirth: "CN" }, TODAY).country).toBe("china");
    expect(timelineFromCase({}, TODAY).country).toBeUndefined();
  });

  it("leaves out an appointment still ahead: a timeline holds what happened", () => {
    const got = timelineFromCase({ greenCardPath: "adjustment", i485FilingDate: "2026-06-01", i485BiometricsDate: "2026-12-03" }, TODAY);
    expect(got.biometricsOn).toBeUndefined();
    expect(got.i485FiledOn).toBe("2026-06-01");
  });

  it("takes a consular case's interview, and no I-485 approval as its green card day", () => {
    const got = timelineFromCase({ greenCardPath: "consular", consularInterviewDate: "2026-05-05", i485ApprovalDate: "2026-06-01" }, TODAY);
    expect(got).toMatchObject({ route: "consular", interviewOn: "2026-05-05" });
    expect(got.greenCardOn).toBeUndefined();
  });

  it("is empty for a case with nothing past PERM", () => {
    expect(timelineFromCase({}, TODAY)).toEqual({});
  });
});
