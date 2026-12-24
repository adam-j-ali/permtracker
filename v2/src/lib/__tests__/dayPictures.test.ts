import { describe, expect, it } from "vitest";

import { casePicture, dayPicture, formPicture, noticePicture, stepPicture } from "../dayPictures";
import { DEADLINE_TYPE_LABELS } from "../calendar/types";

describe("the picture a dated line wears", () => {
  it.each([
    ["Asylum clock day 150", "wait"],
    ["TPS for Lebanon ends", "shield"],
    ["Marry by", "rings"],
    ["Answer USCIS's request for evidence on your family petition (I-130)", "email"],
    ["Renewal: DACA ends", "shield"],
    ["I-485: interview", "interview"],
    ["I-130 interview", "interview"],
    ["Work permit biometrics", "fingerprint"],
    ["Your employer has to answer DOL's audit", "email"],
    ["Your employer can ask BALCA to review your PERM", "gavel"],
    ["File your I-140", "folder"],
    ["PERM: certified", "stamp"],
    ["Prevailing wage: determined", "coins"],
    ["Work permit expires", "card"],
    ["Passport expires", "passport"],
    ["OPT ends", "cap"],
    ["H-1B six years end", "wait"],
  ])("%s", (words, picture) => {
    expect(dayPicture(words)).toBe(picture);
  });

  it("knows every kind of day the calendar can hold", () => {
    const plain = Object.values(DEADLINE_TYPE_LABELS).filter((label) => dayPicture(label) === "date");
    // A date the person named themselves keeps the plain one.
    expect(plain).toEqual([DEADLINE_TYPE_LABELS.ownDate]);
  });
});

describe("a notice's picture", () => {
  const of = (type: string, title: string, message = "", deadlineType?: string) => noticePicture({ type, title, message, deadlineType });
  it("shows what came, a reminder's own day, or what happened to the case", () => {
    expect(of("rfe_alert", "New request for evidence")).toBe("email");
    expect(of("deadline_reminder", "Wage determination expires in 7 days")).toBe("coins");
    expect(of("status_change", "Stage updated", "Your case moved from PERM to I-140.")).toBe("signpost");
    expect(of("system", "Case deleted", "The case was deleted.")).toBe("crate");
    expect(of("system", "Case updated", "Your changes to your case were saved.")).toBe("folder");
  });
});

describe("a step's picture", () => {
  it("is the step's own, never a bare calendar page", () => {
    expect(stepPicture({ key: "i485", name: "I-485" })).toBe("card");
    expect(stepPicture({ key: "k1Wedding", name: "Wedding" })).toBe("rings");
    expect(stepPicture({ key: "tpsFiled", name: "I-821" })).toBe("shield");
    expect(stepPicture({ key: "unknown", name: "Something new" })).toBe("folder");
    expect(formPicture("I-130")).toBe("family");
    expect(formPicture("PERM")).toBe("employer");
    expect(formPicture("USCIS")).toBe("folder");
  });
});

describe("a case's picture", () => {
  it("is its kind, or a PERM case's step", () => {
    expect(casePicture({ caseStatus: "pwd" })).toBe("coins");
    expect(casePicture({ caseStatus: "eta9089", caseBasis: "employment" })).toBe("queue");
    expect(casePicture({ caseStatus: "i140", i485ReceiptDate: "2026-08-03" })).toBe("card");
    expect(casePicture({ caseStatus: "closed" })).toBe("safe");
    expect(casePicture({ caseStatus: "pwd", caseType: "h2a" })).toBe("crate");
    expect(casePicture({ caseStatus: "i140", caseBasis: "asylum" })).toBe("shield");
  });
});
