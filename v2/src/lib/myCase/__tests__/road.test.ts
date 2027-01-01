import { describe, expect, it, vi } from "vitest";

import { LATER_DECISION_LABELS, type LaterDecisionField } from "@convex/lib/laterDecisions";
import { NO_GREEN_CARD_BASES } from "@convex/lib/perm/greenCard";
import { myCaseRoad, waitingSince } from "../road";

describe("a person's own case as their road", () => {
  it("lights the first step not done, carries each step's number and dates, and asks the most useful missing thing", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", caseNumber: "G-100-26059-671463", pwdDeterminationDate: "2026-01-21", eta9089FilingDate: "2026-04-14" });
    expect(r.steps.map((s) => [s.key, s.state])).toEqual([
      ["pwd", "done"],
      ["recruitment", "done"],
      ["perm", "now"],
      ["petition", "ahead"],
      ["line", "ahead"],
      ["undecided", "ahead"],
      ["card", "ahead"],
    ]);
    const perm = r.steps.find((s) => s.key === "perm")!;
    expect(perm.numbers[0]).toMatchObject({ field: "caseNumber", value: "G-100-26059-671463" });
    expect(perm.dates.map((d) => d.field)).toEqual(["eta9089FilingDate", "eta9089CertificationDate"]);
    // Everything that can be known today is in: nothing to ask while DOL decides.
    expect(r.ask).toBeNull();
  });

  it("asks the step the person is on for its number, then its filing day", () => {
    const base = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdDeterminationDate: "2026-01-21" };
    expect(myCaseRoad(base).ask).toMatchObject({ field: "caseNumber", question: "If your PERM is filed, what's the case number?" });
    expect(myCaseRoad({ ...base, caseNumber: "G-100-26059-671463" }).ask).toMatchObject({
      field: "eta9089FilingDate",
      question: "When was your PERM filed?",
    });
  });

  it("shows the day the wage determination is valid until, while it's known and the PERM isn't filed", () => {
    const base = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdDeterminationDate: "2026-05-04", pwdExpirationDate: "2026-08-02" };
    const shown = (c: Record<string, unknown>) => myCaseRoad(c).steps.find((s) => s.key === "pwd")!.dates.find((d) => d.field === "pwdExpirationDate");
    expect(shown(base)).toMatchObject({ label: "Valid until", value: "2026-08-02" });
    expect(shown({ ...base, pwdExpirationDate: undefined })).toBeUndefined();
    expect(shown({ ...base, pwdExpirationDate: "" })).toBeUndefined();
    for (const filed of [
      { eta9089FilingDate: "2026-07-01" },
      { caseNumber: "G-100-26182-000001" },
      { eta9089CertificationDate: "2027-09-01" },
      { eta9089DenialDate: "2027-09-01" },
    ]) {
      expect(shown({ ...base, ...filed })).toBeUndefined();
    }
    // It never moves the road: the determination is what finishes the step, and nothing more is asked for it.
    const { pwdExpirationDate: _day, ...without } = base;
    const strip = (r: ReturnType<typeof myCaseRoad>) => [r.steps.map((s) => [s.key, s.state]), r.ask, r.filled, r.total];
    expect(strip(myCaseRoad(base))).toEqual(strip(myCaseRoad(without)));
  });

  it("asks the category and the country first: they place the person in line", () => {
    expect(myCaseRoad({ caseBasis: "employment" }).ask?.field).toBe("ebCategory");
    expect(myCaseRoad({ caseBasis: "employment", ebCategory: "EB-3-professional" }).ask?.field).toBe("countryOfBirth");
  });

  it("asks the path once the petition is approved, and then shows that path's steps", () => {
    const before = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", eta9089CertificationDate: "2026-02-01", i140ApprovalDate: "2026-06-01" });
    expect(before.ask?.field).toBe("greenCardPath");
    const after = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", eta9089CertificationDate: "2026-02-01", i140ApprovalDate: "2026-06-01", greenCardPath: "consular" });
    expect(after.steps.map((s) => s.key)).toEqual(["pwd", "recruitment", "perm", "petition", "line", "consulate", "card"]);
    // Approved and waiting on the bulletin: the person is in line, and the consulate comes after it.
    expect(after.steps.find((s) => s.key === "line")?.state).toBe("now");
    const started = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", i140ApprovalDate: "2026-06-01", greenCardPath: "consular", nvcReceivedDate: "2027-01-05" });
    expect(started.steps.find((s) => s.key === "consulate")?.state).toBe("now");
  });

  it("gives a self-petition no PERM steps and names its own form", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-5", countryOfBirth: "CN" });
    expect(r.steps.map((s) => s.key)).toEqual(["petition", "line", "undecided", "card"]);
    expect(r.steps[0]!.title).toBe("I-526");
  });

  it("shows the step nobody has picked a path for, and asks which one, before the green card is ever where they are", () => {
    const now = (c: Record<string, unknown>) => myCaseRoad(c).steps.filter((s) => s.state === "now").map((s) => s.title);
    const ir = { caseBasis: "family", familyCategory: "IR", countryOfBirth: "MX", i130FilingDate: "2025-01-10", i130ApprovalDate: "2026-06-01" };
    const r = myCaseRoad(ir);
    expect(r.steps.map((s) => s.key)).toEqual(["petition", "line", "undecided", "card"]);
    expect(now(ir)).toEqual(["I-485 or consular processing"]);
    expect(r.steps.at(-1)!.state).toBe("ahead");
    expect(r.ask).toMatchObject({ field: "greenCardPath", question: "Where will you finish your green card?" });
    // Skipped, it stays undecided: no date or number of either path is asked for.
    expect(myCaseRoad(ir, { skip: new Set(["greenCardPath"]) }).ask).toBeNull();
    // Waiting in line, the undecided step is ahead; picked or held, it's that path's own step.
    expect(now({ ...ir, familyCategory: "F4" })).toEqual(["Visa availability"]);
    expect(now({ ...ir, greenCardPath: "consular" })).toEqual(["Consular processing"]);
    expect(myCaseRoad({ ...ir, i485FilingDate: "2026-07-01" }).steps.map((s) => s.key)).toEqual(["petition", "line", "adjustment", "card"]);
    // An asylee has one path, never an undecided one.
    expect(myCaseRoad({ caseBasis: "asylum", asylumDecisionDate: "2026-01-01" }).steps.some((s) => s.key === "undecided")).toBe(false);
  });

  it("asks a spouse or child on the main case which path, without saying a petition of theirs is approved", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "MX", derivative: true, householdOf: "main", visaCurrent: true });
    expect(r.steps.map((s) => [s.key, s.state])).toEqual([["line", "done"], ["undecided", "now"], ["card", "ahead"]]);
    expect(r.ask?.field).toBe("greenCardPath");
    expect(r.ask?.help).not.toMatch(/approved/);
  });

  it("asks nothing once the card is in", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", greenCardPath: "adjustment", cardReceivedDate: "2027-05-01" });
    expect(r.steps.at(-1)!.state).toBe("done");
    expect(r.ask).toBeNull();
  });

  it("moves past a question the person skipped, to the next one", () => {
    const base = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdDeterminationDate: "2026-01-21" };
    expect(myCaseRoad(base, { skip: new Set(["caseNumber"]) }).ask?.field).toBe("eta9089FilingDate");
    expect(myCaseRoad(base, { skip: new Set(["caseNumber", "eta9089FilingDate"]) }).ask).toBeNull();
  });

  it("keeps a pending I-140 open beside an I-485 filed at the same time", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-3-professional", countryOfBirth: "MX", greenCardPath: "adjustment", eta9089CertificationDate: "2026-03-01", i140FilingDate: "2026-04-01", i485FilingDate: "2026-04-01" });
    const state = Object.fromEntries(r.steps.map((s) => [s.key, s.state]));
    // The line is ticked only by the bulletin's reading: unread, it's under way beside the I-485.
    expect(state).toMatchObject({ pwd: "done", perm: "done", petition: "now", line: "now", adjustment: "now", card: "ahead" });
  });
});

describe("the details beside a step's number", () => {
  it("shows the employer, the service center, premium processing and the consulate on their steps", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", greenCardPath: "consular", employerName: "Acme", i140PremiumProcessing: true, i140ServiceCenter: "Nebraska", consularPost: "mumbai" });
    const field = (key: string, f: string) => r.steps.find((s) => s.key === key)?.numbers.find((n) => n.field === f);
    expect(field("perm", "employerName")).toMatchObject({ kind: "text", value: "Acme" });
    expect(field("petition", "i140PremiumProcessing")).toMatchObject({ kind: "yesno", value: "yes" });
    expect(field("petition", "i140ServiceCenter")).toMatchObject({ kind: "choice", value: "Nebraska" });
    expect(field("consulate", "consularPost")).toMatchObject({ kind: "post", value: "mumbai" });
  });

  it("asks for premium processing on an I-140 alone, never an EB-4's or an EB-5's petition", () => {
    const fields = (ebCategory: string) => {
      const step = myCaseRoad({ caseBasis: "employment", ebCategory, i140PremiumProcessing: true, i140I907ReceivedDate: "2026-02-01" }).steps.find((s) => s.key === "petition")!;
      return [...step.numbers, ...step.dates].map((f) => f.field);
    };
    expect(fields("EB-1A")).toEqual(expect.arrayContaining(["i140PremiumProcessing", "i140I907ReceivedDate"]));
    for (const eb of ["EB-4", "EB-5"]) {
      expect(fields(eb)).not.toContain("i140PremiumProcessing");
      expect(fields(eb)).not.toContain("i140I907ReceivedDate");
    }
  });

  it("never starts a step with a detail alone: a premium no or an employer isn't a filing", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", employerName: "Acme", i140PremiumProcessing: false });
    expect(r.steps.find((s) => s.key === "pwd")?.state).toBe("now");
    expect(r.steps.find((s) => s.key === "petition")?.state).toBe("ahead");
  });

  it("leaves the country charged to out of the count of what's filled", () => {
    const without = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2" });
    const withIt = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", chargeabilityCountry: "IN" });
    expect(withIt.total).toBe(without.total);
  });
});

describe("the question about the country of birth", () => {
  const asked = (c: Record<string, unknown>) => {
    const seen: string[] = [];
    // Every question the case would ask, each one skipped to reach the next.
    for (let i = 0; i < 20; i++) {
      const ask = myCaseRoad(c, { skip: new Set(seen) }).ask;
      if (!ask) break;
      seen.push(ask.field);
    }
    return seen;
  };

  it("is asked only where the case waits in the visa bulletin's line", () => {
    for (const c of [{ caseBasis: "employment", ebCategory: "EB-2" }, { caseBasis: "family", familyCategory: "F2A" }, { caseBasis: "family" }]) {
      expect(asked(c), JSON.stringify(c)).toContain("countryOfBirth");
    }
    // An asylee's I-485 (INA 209(b)) and an immediate relative's have no annual limit (INA 201(b)), and no other kind of
    // a person's own case ends in the bulletin.
    const none = [{ caseBasis: "asylum" }, { caseBasis: "asylum", i589FilingDate: "2023-03-01", asylumDecisionDate: "2025-01-10" }, { caseBasis: "family", familyCategory: "IR" }];
    for (const c of [...none, ...NO_GREEN_CARD_BASES.map((caseBasis) => ({ caseBasis }))]) {
      expect(asked(c), JSON.stringify(c)).not.toContain("countryOfBirth");
    }
  });

  it("keeps a country already saved on an asylum case, and never counts one as missing where no line waits on it", () => {
    expect(myCaseRoad({ caseBasis: "asylum", countryOfBirth: "VE" }).about.map((f) => f.field)).toContain("countryOfBirth");
    const relative = { caseBasis: "family", familyCategory: "IR" };
    expect(myCaseRoad({ ...relative, countryOfBirth: "MX" }).filled).toBe(myCaseRoad(relative).filled);
  });
});

describe("an asylum road", () => {
  it("walks the I-589, then the I-485 and the card, with no line and no category", () => {
    const r = myCaseRoad({ caseBasis: "asylum", i589FilingDate: "2026-03-01", asylumOffice: "newark" });
    expect(r.steps.map((s) => s.key)).toEqual(["asylum", "adjustment", "card"]);
    expect(r.steps[0]).toMatchObject({ state: "now", title: "Asylum (I-589)" });
    expect(r.about.map((f) => f.field)).toEqual(["caseBasis"]);
    expect(r.steps.find((s) => s.key === "adjustment")?.numbers.map((n) => n.field)).toContain("i485FieldOffice");
  });

  it("offers an I-730 folded on a decided asylum step, only while it may be kept, and never hides one it holds", () => {
    const granted = { caseBasis: "asylum", i589FilingDate: "2023-03-01", asylumDecisionDate: "2025-01-10", asylumOfficeOutcome: "granted" };
    const folds = (c: Record<string, unknown>, relative = true) => (myCaseRoad(c, { relative }).steps[0]!.folds ?? []).map((f) => f.key);
    expect(folds(granted)).toContain("relative");
    expect(folds(granted, false)).not.toContain("relative");
    expect(folds({ ...granted, asylumOfficeOutcome: "denied" })).not.toContain("relative");
    expect(folds({ caseBasis: "asylum", i589FilingDate: "2023-03-01" })).not.toContain("relative");
    expect(folds({ ...granted, i730FilingDate: "2025-06-01" }, false)).toContain("relative");
  });

  it("keeps the work permit filed on the I-589 on the asylum step, and never lights the I-485 for it", () => {
    const r = myCaseRoad({ caseBasis: "asylum", i589FilingDate: "2026-03-01", eadReceiptNumber: "IOE0000000012", eadFilingDate: "2026-08-02", eadApprovalDate: "2026-10-01" });
    const [asylum, adjustment] = [r.steps[0]!, r.steps[1]!];
    expect(asylum.state).toBe("now");
    expect(asylum.numbers.map((n) => n.field)).toContain("eadReceiptNumber");
    expect(asylum.folds?.[0]).toMatchObject({ key: "ead", title: "Work permit (I-765)" });
    expect(adjustment.state).toBe("ahead");
    expect([...adjustment.numbers, ...adjustment.dates].filter((f) => f.field.startsWith("ead"))).toEqual([]);
    expect(adjustment.folds?.map((f) => f.key)).toEqual(["more"]);
  });

  it("keeps a travel document asked for before the I-485 on the asylum step, and never lights the I-485 for it", () => {
    const r = myCaseRoad({ caseBasis: "asylum", i589FilingDate: "2023-03-01", apReceiptNumber: "IOE0000000013", apFilingDate: "2024-08-02", apApprovalDate: "2024-12-02" });
    const [asylum, adjustment] = [r.steps[0]!, r.steps[1]!];
    expect([asylum.state, adjustment.state]).toEqual(["now", "ahead"]);
    expect(asylum.numbers.map((n) => n.field)).toContain("apReceiptNumber");
    expect(asylum.dates.find((d) => d.field === "apApprovalDate")?.value).toBe("2024-12-02");
    expect(asylum.folds?.map((f) => f.key)).toEqual(["ead", "ap"]);
    expect([...adjustment.numbers, ...adjustment.dates].filter((f) => /^ap[A-Z]/.test(f.field))).toEqual([]);
  });

  it("puts the travel document on the I-485 once the case holds one, unless it was filed before it, each paper by its own day", () => {
    const base = { caseBasis: "asylum", i589FilingDate: "2023-03-01", asylumDecisionDate: "2025-01-10", i485FilingDate: "2026-02-01" };
    const on = (c: Record<string, unknown>, field: string) => myCaseRoad(c).steps.filter((s) => s.numbers.some((n) => n.field === field)).map((s) => s.key);
    expect(on(base, "apReceiptNumber")).toEqual(["adjustment"]);
    expect(on({ ...base, apFilingDate: "2026-02-01" }, "apReceiptNumber")).toEqual(["adjustment"]);
    const mixed = { ...base, apFilingDate: "2025-03-03", eadFilingDate: "2026-02-01" };
    expect(on(mixed, "apReceiptNumber")).toEqual(["asylum"]);
    expect(on(mixed, "eadReceiptNumber")).toEqual(["adjustment"]);
    expect(on({ caseBasis: "employment", ebCategory: "EB-2", greenCardPath: "adjustment", apFilingDate: "2023-08-01" }, "apReceiptNumber")).toEqual(["adjustment"]);
  });

  it("puts the work permit on the I-485 once the case holds one, unless it was filed before it", () => {
    const base = { caseBasis: "asylum", i589FilingDate: "2023-03-01", asylumDecisionDate: "2025-01-10", i485FilingDate: "2026-02-01" };
    const on = (c: Record<string, unknown>) => myCaseRoad(c).steps.filter((s) => s.numbers.some((n) => n.field === "eadReceiptNumber")).map((s) => s.key);
    expect(on({ ...base, eadFilingDate: "2026-02-01" })).toEqual(["adjustment"]);
    expect(on(base)).toEqual(["adjustment"]);
    expect(on({ ...base, eadFilingDate: "2023-08-01" })).toEqual(["asylum"]);
    expect(on({ caseBasis: "employment", ebCategory: "EB-2", greenCardPath: "adjustment", eadFilingDate: "2023-08-01" })).toEqual(["adjustment"]);
  });

  it("asks for the I-589's receipt without promising a USCIS alert it doesn't run", () => {
    const r = myCaseRoad({ caseBasis: "asylum", countryOfBirth: "VE" });
    expect(r.ask).toMatchObject({ field: "i589ReceiptNumber" });
    expect(r.ask?.help).not.toMatch(/email/);
  });
});

describe("a family road's petition and its line", () => {
  // Codex review Dec 12 2026: an approved I-130 stayed "now" and kept asking for its receipt; preference rows had no line.
  it("closes the I-130 step when the I-130 is approved", () => {
    const road = myCaseRoad({ ownRoad: true, caseBasis: "family", familyCategory: "IR", i130FilingDate: "2025-01-10", i130ApprovalDate: "2026-04-23" });
    expect(road.steps.find((s) => s.key === "petition")!.state).toBe("done");
  });

  it("gives a preference category its place in line, and an immediate relative's visa as always available", () => {
    const pref = myCaseRoad({ ownRoad: true, caseBasis: "family", familyCategory: "F2A", i130ApprovalDate: "2026-04-23" });
    expect(pref.steps.map((s) => s.key)).toContain("line");
    expect(pref.steps.find((s) => s.key === "line")!.state).toBe("now");
    const ir = myCaseRoad({ ownRoad: true, caseBasis: "family", familyCategory: "IR", i130ApprovalDate: "2026-04-23" });
    expect(ir.steps.find((s) => s.key === "line")!.state).toBe("done");
  });
});

describe("the path read from what the case holds, and each question asked by its kind", () => {
  const base = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN" };
  const keys = (c: Record<string, unknown>) => myCaseRoad(c as never).steps.map((s) => s.key);

  it("puts the I-485 on the road from an I-485 receipt alone, with no path stored", () => {
    const road = myCaseRoad({ ...base, i485ReceiptNumber: "IOE0000000002" } as never);
    expect(road.steps.map((s) => s.key)).toContain("adjustment");
    expect(road.steps.find((s) => s.key === "adjustment")?.title).toBe("I-485");
    expect(keys({ ...base })).not.toContain("adjustment");
  });

  it("names the consulate's step Consular processing, read from a consulate alone", () => {
    const road = myCaseRoad({ ...base, consularPost: "mumbai" } as never);
    expect(road.steps.find((s) => s.key === "consulate")?.title).toBe("Consular processing");
  });

  it("keeps both branches on the road when both hold something, whatever the stored path", () => {
    expect(keys({ ...base, greenCardPath: "consular", i485FilingDate: "2026-03-02" })).toEqual(
      expect.arrayContaining(["adjustment", "consulate"]),
    );
    expect(keys({ ...base, greenCardPath: "adjustment", nvcReceivedDate: "2026-03-02" })).toEqual(
      expect.arrayContaining(["adjustment", "consulate"]),
    );
  });

  it("asks for the consulate as a pick from the list, never as a number", () => {
    const road = myCaseRoad({
      ...base,
      greenCardPath: "consular",
      i140FilingDate: "2025-06-02",
      i140ApprovalDate: "2025-09-15",
      nvcReceivedDate: "2025-11-03",
    } as never);
    expect(road.ask).toMatchObject({ field: "consularPost", kind: "post", step: "Consular processing" });
  });
});

describe("a spouse's case that keeps only its own I-485", () => {
  it("reads the petition before it as done, never ahead of a step already reached", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-3", greenCardPath: "adjustment", i485FilingDate: "2026-05-12" });
    expect(r.steps.map((s) => [s.key, s.state])).toEqual([
      ["pwd", "done"],
      ["recruitment", "done"],
      ["perm", "done"],
      ["petition", "done"],
      // The bulletin wasn't read: the line is under way beside the I-485, never ticked unread.
      ["line", "now"],
      ["adjustment", "now"],
      ["card", "ahead"],
    ]);
  });

  it("keeps an I-140 filed with the I-485 open", () => {
    const r = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", greenCardPath: "adjustment", i140FilingDate: "2026-05-01", i485FilingDate: "2026-05-01" });
    expect(r.steps.find((s) => s.key === "petition")!.state).toBe("now");
  });
});

const permOf = (r: ReturnType<typeof myCaseRoad>) => r.steps.find((s) => s.key === "perm")!;

describe("a denial on the person's own road", () => {
  const base = { caseBasis: "employment", ebCategory: "EB-3", countryOfBirth: "MX", caseNumber: "G-100-25200-000002", pwdDeterminationDate: "2025-03-10", eta9089FilingDate: "2025-07-19" };

  it("stops the road at a denied PERM, with the denial's day on the step and nothing after it lit", () => {
    // Act
    const r = myCaseRoad({ ...base, eta9089DenialDate: "2026-11-30" });
    // Assert
    expect(r.steps.map((s) => [s.key, s.state])).toEqual([
      ["pwd", "done"],
      ["recruitment", "done"],
      ["perm", "stopped"],
      ["petition", "ahead"],
      ["line", "ahead"],
      ["undecided", "ahead"],
      ["card", "ahead"],
    ]);
    expect(permOf(r).dates.find((d) => d.field === "eta9089DenialDate")).toMatchObject({ label: "Denied", value: "2026-11-30" });
  });

  it("keeps a PERM under reconsideration where the person is, and never shows a denial field the case doesn't hold", () => {
    const r = myCaseRoad({ ...base, eta9089DenialDate: "2026-11-30", eta9089ReconsiderationDate: "2026-12-05" });
    expect(permOf(r).state).toBe("now");
    expect(permOf(myCaseRoad(base)).dates.map((d) => d.field)).toEqual(["eta9089FilingDate", "eta9089CertificationDate"]);
  });

  it("stops at a denied I-140 unless it was approved after all", () => {
    const certified = { ...base, eta9089CertificationDate: "2026-02-01", i140FilingDate: "2026-02-10" };
    expect(myCaseRoad({ ...certified, i140DenialDate: "2026-06-01" }).steps.find((s) => s.key === "petition")!.state).toBe("stopped");
    expect(myCaseRoad({ ...certified, i140DenialDate: "2026-06-01", i140ApprovalDate: "2026-09-01" }).steps.find((s) => s.key === "petition")!.state).toBe("done");
  });

  it("asks the PERM's certification day first when DOL shows it certified, since that day starts the I-140 deadline", () => {
    const base = { caseBasis: "employment", ebCategory: "EB-3", countryOfBirth: "IN", caseNumber: "G-200-26148-958224", eta9089FilingDate: "2026-05-28", liveStatus: "CERTIFIED" };
    expect(myCaseRoad(base).ask).toMatchObject({ field: "eta9089CertificationDate", kind: "date", step: "PERM", question: "When was your PERM certified?" });
    // Once it's in, or once the I-140 is filed, the deadline no longer hangs on it.
    expect(myCaseRoad({ ...base, eta9089CertificationDate: "2026-12-18" }).ask?.field).not.toBe("eta9089CertificationDate");
    expect(myCaseRoad({ ...base, i140FilingDate: "2026-12-20" }).ask?.field).not.toBe("eta9089CertificationDate");
    // Skipped, it isn't asked again.
    expect(myCaseRoad(base, { skip: new Set(["eta9089CertificationDate"]) }).ask?.field).not.toBe("eta9089CertificationDate");
  });

  it("asks what an empty second case of the person's own is for before anything else, as it does on the road", () => {
    expect(myCaseRoad({ ownCase: true, caseStatus: "i140" }).ask?.field).toBe("goal");
    expect(myCaseRoad({ ownCase: true, caseBasis: "family" }).ask?.field).not.toBe("goal");
  });
});

describe("an asylum case's fingerprints, an I-130's interview and an I-907's receipt", () => {
  const FIELDS = ["asylumBiometricsDate", "i130InterviewDate", "i907ReceiptNumber"];
  const cases = {
    asylum: { caseBasis: "asylum", i589FilingDate: "2026-01-05" },
    family: { caseBasis: "family", familyCategory: "F2A", i130FilingDate: "2026-01-05" },
    premium: { caseBasis: "employment", ebCategory: "EB-2", i140FilingDate: "2026-01-05", i140PremiumProcessing: true },
    o1: { caseBasis: "o1", o1FilingDate: "2026-01-05", o1Premium: "yes" },
  } as const;
  const shown = (c: Record<string, unknown>, details: boolean) =>
    myCaseRoad(c, { details }).steps.flatMap((s) => [...s.numbers, ...s.dates]).map((f) => f.field).filter((f) => FIELDS.includes(f));

  it("are each offered on their own step once open, and while closed show only when held", () => {
    for (const c of Object.values(cases)) expect(shown(c, false)).toEqual([]);
    expect(shown(cases.asylum, true)).toEqual(["asylumBiometricsDate"]);
    expect(shown(cases.family, true)).toEqual(["i130InterviewDate"]);
    expect(shown(cases.premium, true)).toEqual(["i907ReceiptNumber"]);
    expect(shown(cases.o1, true)).toEqual(["i907ReceiptNumber"]);
    expect(shown({ ...cases.asylum, asylumBiometricsDate: "2026-02-01" }, false)).toEqual(["asylumBiometricsDate"]);
    expect(shown({ ...cases.family, i130InterviewDate: "2026-02-01", i130ApprovalDate: "2026-03-01" }, false)).toEqual(["i130InterviewDate"]);
  });

  it("offer no I-907 receipt without premium processing, and no interview on an approved I-130", () => {
    expect(shown({ ...cases.premium, i140PremiumProcessing: false }, true)).toEqual([]);
    expect(shown({ ...cases.premium, ebCategory: "EB-5" }, true)).toEqual([]);
    expect(shown({ ...cases.family, i130ApprovalDate: "2026-03-01" }, true)).toEqual([]);
  });
});

describe("a denied decision on a road of the person's own", () => {
  // The step said "Done" with a tick under a "denied" label, and what can follow a denial never showed.
  it.each([
    ["n400", "n400Decision", "n400DenialDate"],
    ["i751", "i751Decision", "i751DenialDate"],
    ["o1", "o1Decision", "o1DenialDate"],
    ["k1", "k1Decision", "k1DenialDate"],
    ["tps", "tpsDecision", "i821DenialDate"],
    ["daca", "dacaDecision", "i821dDenialDate"],
    ["opt", "optDecision", "optDenialDate"],
    ["h4", "h4Decision", "h4DenialDate"],
  ])("%s: is stopped, and counts the denial alone", (caseBasis, key, field) => {
    const step = myCaseRoad({ caseBasis, [field]: "2026-12-10" } as never).steps.find((s) => s.key === key);
    expect(step?.state).toBe("stopped");
    expect(step?.dates.find((d) => d.field === field)?.value).toBe("2026-12-10");
  });
});

describe("a day decided after a filing was in (convex/lib/laterDecisions.ts)", () => {
  const on = "2026-12-01";
  const approved = { ebCategory: "EB-1A", i140FilingDate: "2026-01-05", i140ApprovalDate: "2026-06-01" };
  const pending = { ...approved, greenCardPath: "adjustment", i485FilingDate: "2026-07-01", eadFilingDate: "2026-07-01", apFilingDate: "2026-07-01" };
  // A revoked petition stops its step. A denied permit leaves the I-485 where it was, and BALCA's decision doesn't say
  // which way it went, so neither moves the step it's on.
  it.each([
    ["a revoked I-140", { ...approved, petitionRevokedDate: on }, "petition", "petitionRevokedDate", "stopped"],
    ["a revoked I-130", { caseBasis: "family", familyCategory: "IR", i130FilingDate: "2026-01-05", i130ApprovalDate: "2026-06-01", petitionRevokedDate: on }, "petition", "petitionRevokedDate", "stopped"],
    ["a revoked O-1", { caseBasis: "o1", o1FilingDate: "2026-01-05", o1ApprovalDate: "2026-06-01", petitionRevokedDate: on }, "o1Decision", "petitionRevokedDate", "stopped"],
    ["a denied work permit", { ...pending, eadDenialDate: on }, "adjustment", "eadDenialDate", "now"],
    ["a denied travel document", { ...pending, apDenialDate: on }, "adjustment", "apDenialDate", "now"],
    ["BALCA's decision", { ebCategory: "EB-2", eta9089FilingDate: "2025-01-06", eta9089DenialDate: "2026-02-02", eta9089BalcaRequestDate: "2026-02-20", eta9089BalcaDecisionDate: on }, "perm", "eta9089BalcaDecisionDate", "now"],
  ])("%s: its step says where it stands and holds the day", (_, c, key, field, state) => {
    const step = myCaseRoad(c as never).steps.find((s) => s.key === key);
    expect(step?.state).toBe(state);
    expect(step?.dates.find((d) => d.field === field)).toMatchObject({ label: LATER_DECISION_LABELS[field as LaterDecisionField], value: on });
  });
});

describe("the kind of special immigrant petition", () => {
  const eb4 = { ebCategory: "EB-4", countryOfBirth: "MX", greenCardPath: "adjustment", i140ReceiptNumber: "IOE0000000011", i140FilingDate: "2026-06-01" };
  const asked = (c: object, kind: boolean) => myCaseRoad(c as never, { kind }).ask?.field ?? null;
  const shows = (c: object, kind: boolean) => myCaseRoad(c as never, { kind }).steps.some((s) => s.numbers.some((f) => f.field === "petitionKind"));

  it("is asked last on an EB-4's I-360, only while a case may keep it", () => {
    expect(asked(eb4, true)).toBe("petitionKind");
    expect(asked({ ...eb4, i140FilingDate: undefined }, true)).toBe("i140FilingDate");
    expect(asked(eb4, false)).toBeNull();
    expect(asked({ ...eb4, petitionKind: "eb4-religious" }, true)).toBeNull();
    expect(asked({ ...eb4, ebCategory: "EB-2" }, true)).not.toBe("petitionKind");
  });

  it("shows while the case holds one, whatever the switch", () => {
    expect([shows(eb4, false), shows(eb4, true), shows({ ...eb4, petitionKind: "eb4-religious" }, false)]).toEqual([false, true, true]);
  });
});

describe("recruitment on a person's own road", () => {
  const base = { caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdFilingDate: "2025-01-10", pwdDeterminationDate: "2025-07-01" };
  const everyDay = {
    jobOrderStartDate: "2025-08-04",
    jobOrderEndDate: "2025-09-05",
    sundayAdFirstDate: "2025-08-10",
    sundayAdSecondDate: "2025-08-17",
    noticeOfFilingStartDate: "2025-08-04",
    noticeOfFilingEndDate: "2025-08-18",
  };
  const stateOf = (c: Record<string, unknown>) => myCaseRoad(c).steps.find((s) => s.key === "recruitment")?.state;

  it("is where the person is once the wage is determined, and done once the PERM is filed, with no day of it asked for", () => {
    expect(stateOf(base)).toBe("now");
    const filed = myCaseRoad({ ...base, eta9089FilingDate: "2025-12-01", caseNumber: "G-100-25335-671463" });
    expect(filed.steps.find((s) => s.key === "recruitment")?.state).toBe("done");
    expect(filed.ask).toBeNull();
    expect(filed.filled).toBe(filed.total);
  });

  it("isn't on a road with no PERM", () => {
    expect(stateOf({ caseBasis: "family", familyCategory: "F2A" })).toBeUndefined();
    expect(stateOf({ ownRoad: true, i140FilingDate: "2026-01-05" })).toBeUndefined();
  });

  it("asks nothing about a PERM the days say can't be filed yet, and asks again once it can", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2025-08-20T16:00:00Z"));
    expect(myCaseRoad({ ...base, ...everyDay }).ask).toBeNull();
    vi.setSystemTime(new Date("2025-11-03T16:00:00Z"));
    expect(myCaseRoad({ ...base, ...everyDay }).ask).toMatchObject({ field: "caseNumber" });
    vi.useRealTimers();
  });
});

describe("the day a wait is counted from", () => {
  it("is the filing's own day on a decision step that holds no date yet", () => {
    const { steps } = myCaseRoad({ caseBasis: "opt", optFilingDate: "2026-11-02" });
    expect(waitingSince(steps, "optDecision")).toBe("2026-11-02");
    expect(waitingSince(myCaseRoad({ caseBasis: "opt" }).steps, "optDecision")).toBeNull();
  });

  it("is the newest filing day before a later step that holds none, never the road's first", () => {
    const { steps } = myCaseRoad({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", pwdFilingDate: "2024-01-08", pwdDeterminationDate: "2024-05-01", eta9089FilingDate: "2024-09-03", eta9089CertificationDate: "2026-01-15", i140FilingDate: "2026-03-02", i140ApprovalDate: "2026-04-01" });
    expect(waitingSince(steps, "i485")).toBe("2026-03-02");
  });
});
