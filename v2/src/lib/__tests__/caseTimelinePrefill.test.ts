import { describe, expect, it } from "vitest";

import { timelineFromCase, timelineRoadOf, typedForTimeline } from "@/lib/caseTimelinePrefill";

const TODAY = "2026-11-29";

describe("timelineFromCase", () => {
  it("carries no premium for an EB-4 or EB-5 petition, which can't have it", () => {
    for (const ebCategory of ["EB-4", "EB-5"] as const) {
      const out = timelineFromCase({ ebCategory, i140PremiumProcessing: true, i140I907ReceivedDate: "2026-02-01" });
      expect(out).not.toHaveProperty("premium");
      expect(out).not.toHaveProperty("premiumOn");
    }
  });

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

  it("never fills in the priority date, the status held or a consulate, which a person gives here themselves or not at all", () => {
    const saved = { ebCategory: "EB-2", greenCardPath: "consular", i140FilingDate: "2025-01-10", i140PriorityDate: "2023-04-17", priorityDate: "2023-04-17", nonimmigrantStatus: "H-1B", heldStatus: "h1b", consularPost: "mumbai" };
    const out = timelineFromCase(saved as Parameters<typeof timelineFromCase>[0], TODAY);
    for (const k of ["priorityDate", "heldStatus", "consulate"]) expect(out).not.toHaveProperty(k);
    expect(JSON.stringify(out)).not.toContain("2023-04");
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

  it("fills a family case's category and I-130 dates, and nothing of an I-140", () => {
    const got = timelineFromCase(
      {
        caseBasis: "family",
        familyCategory: "F2A",
        countryOfBirth: "MX",
        greenCardPath: "consular",
        i130FilingDate: "2023-04-01",
        i130ApprovalDate: "2024-09-15",
        i140FilingDate: "2023-01-01",
        i140PremiumProcessing: true,
        consularInterviewDate: "2026-05-05",
      },
      TODAY,
    );
    expect(got).toEqual({
      category: "f2a",
      country: "mexico",
      route: "consular",
      i130FiledOn: "2023-04-01",
      i130ApprovedOn: "2024-09-15",
      interviewOn: "2026-05-05",
    });
  });

  it("names each family category as the share form does, the immediate relative included", () => {
    const cat = (familyCategory: "IR" | "F1" | "F2B" | "F3" | "F4") =>
      timelineFromCase({ caseBasis: "family", familyCategory }, TODAY).category;
    expect(cat("IR")).toBe("family-ir");
    expect(cat("F1")).toBe("f1");
    expect(cat("F2B")).toBe("f2b");
    expect(cat("F3")).toBe("f3");
    expect(cat("F4")).toBe("f4");
  });
});

describe("timelineFromCase: the National Visa Center's steps (NVC_TIMELINE_OPEN)", () => {
  const abroad = {
    greenCardPath: "consular" as const,
    nvcReceivedDate: "2025-02-01",
    nvcWelcomeLetterDate: "2025-02-03",
    nvcFeesPaidDate: "2025-02-10",
    ds260SubmittedDate: "2025-03-01",
    nvcDocumentarilyCompleteDate: "2026-12-01",
    consularInterviewDate: "2026-05-05",
  };

  it("fills none of them while the switch is off", () => {
    expect(timelineFromCase(abroad, TODAY, false)).toEqual({ route: "consular", interviewOn: "2026-05-05" });
  });

  it("fills a consular case's past steps once it's on, never an adjustment's", () => {
    expect(timelineFromCase(abroad, TODAY, true)).toEqual({
      route: "consular",
      interviewOn: "2026-05-05",
      nvcReceivedOn: "2025-02-01",
      nvcWelcomeLetterOn: "2025-02-03",
      nvcFeesPaidOn: "2025-02-10",
      ds260SubmittedOn: "2025-03-01",
    });
    const home = timelineFromCase({ ...abroad, greenCardPath: "adjustment" }, TODAY, true);
    expect(Object.keys(home).filter((k) => k.startsWith("nvc") || k.startsWith("ds260"))).toEqual([]);
  });
});

describe("timelineFromCase: the consulate's steps after its interview (CONSULATE_STEPS_OPEN)", () => {
  const abroad = { greenCardPath: "consular" as const, visaIssuedDate: "2026-05-01", consularAdminProcessingDate: "2026-03-02", usEntryDate: "2026-05-20" };
  const steps = { consularAdminProcessingOn: "2026-03-02", usEntryOn: "2026-05-20" };

  it("fills the two days a case keeps once the switch is on, and only abroad", () => {
    expect(timelineFromCase(abroad, "2026-12-24", true, false)).not.toMatchObject({ usEntryOn: "2026-05-20" });
    expect(timelineFromCase(abroad, "2026-12-24", true, true)).toMatchObject(steps);
    expect(timelineFromCase({ ...abroad, greenCardPath: "adjustment" }, "2026-12-24", true, true)).not.toHaveProperty("usEntryOn");
    expect(timelineFromCase(abroad, "2026-05-10", true, true)).not.toHaveProperty("usEntryOn");
  });
});

describe("the case's road, for the share form", () => {
  it("never fills a consular case with an adjustment's dates, which a save would refuse, and takes the visa as its green card day", () => {
    const got = timelineFromCase(
      {
        greenCardPath: "consular",
        i485FilingDate: "2025-01-02",
        i485BiometricsDate: "2025-02-02",
        eadApprovalDate: "2025-03-02",
        apApprovalDate: "2025-03-03",
        cardReceivedDate: "2026-07-01",
        consularInterviewDate: "2026-05-05",
        visaIssuedDate: "2026-05-12",
      },
      TODAY,
    );
    expect(got).toEqual({ route: "consular", interviewOn: "2026-05-05", greenCardOn: "2026-05-12" });
  });

  it("names a spouse's or child's case a dependent's", () => {
    expect(timelineFromCase({ householdRole: "child" }, TODAY).applicant).toBe("dependent");
    expect(timelineFromCase({}, TODAY).applicant).toBeUndefined();
  });

  it("reads each green card road's path and basis, and none for a road the timelines don't hold", () => {
    expect(timelineRoadOf({ ebCategory: "EB-2", greenCardPath: "consular" })).toEqual({ route: "consular", basis: "employment" });
    expect(timelineRoadOf({ i485FilingDate: "2025-01-02" })).toEqual({ route: "adjustment", basis: "employment" });
    expect(timelineRoadOf({ caseBasis: "family", nvcReceivedDate: "2025-01-02" })).toEqual({ route: "consular", basis: "family" });
    expect(timelineRoadOf({ caseBasis: "family" })).toEqual({ route: null, basis: "family" });
    for (const caseBasis of ["asylum", "tps", "daca", "n400", "o1", "opt", "i751"] as const) {
      expect(timelineRoadOf({ caseBasis }), caseBasis).toBeNull();
    }
  });
});

describe("the updates typed in on a case", () => {
  it("fill the form with each one's day, form and code, never one the account's reading saved nor a receipt number", () => {
    const line = (on: string, code: string | null, typed?: boolean) => ({ on, code, meaning: "", silent: !code, ...(typed ? { typed } : {}) });
    const saved = [
      { receipt: "IOE0000000000", lines: [line("2026-05-02", null, true), line("2026-03-04", "IAF"), line("2026-01-09", "FTA0", true)] },
      { receipt: "IOE0000000001", lines: [line("2026-02-02", null, true)] },
      { receipt: "IOE0000000002", lines: [line("2026-02-03", null, true)] },
    ];
    const c = { i485ReceiptNumber: "IOE0000000000", i140ReceiptNumber: "IOE0000000001" };
    expect(typedForTimeline(c, saved)).toEqual([
      { on: "2026-01-09", form: "i485", code: "FTA0" },
      { on: "2026-02-02", form: "i140" },
      { on: "2026-05-02", form: "i485" },
    ]);
  });
});
