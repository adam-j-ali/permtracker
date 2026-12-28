import { describe, expect, it } from "vitest";

import { dayPicture, stepPicture } from "../dayPictures";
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
    // A date and a to-do the person named themselves keep the plain one.
    expect(plain).toEqual([DEADLINE_TYPE_LABELS.ownDate, DEADLINE_TYPE_LABELS.todo]);
  });
});

describe("a step's picture", () => {
  it("is the step's own, never a bare calendar page", () => {
    expect(stepPicture({ key: "i485", name: "I-485" })).toBe("card");
    expect(stepPicture({ key: "k1Wedding", name: "Wedding" })).toBe("rings");
    expect(stepPicture({ key: "tpsFiled", name: "I-821" })).toBe("shield");
    expect(stepPicture({ key: "unknown", name: "Something new" })).toBe("folder");
  });
});
