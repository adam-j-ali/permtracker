import { describe, expect, it } from "vitest";

import { channelWords, nextLine, openingLine } from "@/lib/greenCard/home";

describe("the green card home's sentences", () => {
  it("opens with the step and how long the person has been at it", () => {
    expect(openingLine({ stepName: "the I-485", days: 214 })).toBe("You're at the I-485, 214 days in.");
    expect(openingLine({ stepName: "the I-485", days: 1 })).toBe("You're at the I-485, since today.");
    expect(openingLine({ stepName: "the I-140", days: null })).toBe("You're at the I-140.");
    expect(openingLine({ stepName: "DOL's PERM review", days: 1520 })).toBe("You're at DOL's PERM review, 1,520 days in.");
  });

  it("says a sample's road is the sample case's, never the person's", () => {
    expect(openingLine({ stepName: "recruitment", days: 40 }, { sample: true })).toBe("The sample case is at recruitment, 40 days in.");
    expect(openingLine({ stepName: "recruitment", days: 1 }, { sample: true })).toBe("The sample case is at recruitment, since today.");
    expect(openingLine({ stepName: "recruitment", days: null }, { sample: true })).toBe("The sample case is at recruitment.");
    expect(openingLine({ stepName: "the I-140", days: 3 }, { sample: false })).toBe("You're at the I-140, 3 days in.");
  });

  it("gives the next step its window when there is one", () => {
    expect(nextLine({ label: "Your interview or approval", window: "February to May 2027" })).toBe(
      "Next: your interview or approval, likely February to May 2027.",
    );
    expect(nextLine({ label: "DOL's decision on your PERM", window: "mid-December to late January" })).toBe(
      "Next: DOL's decision on your PERM, likely mid-December to late January.",
    );
    expect(nextLine({ label: "I-140 filed by your employer", window: null })).toBe("Next: I-140 filed by your employer.");
    expect(nextLine({ label: "the visa bulletin reaching your date", window: null })).toBe(
      "Next: the visa bulletin reaching your date.",
    );
    expect(nextLine(undefined)).toBeNull();
  });

  it("names the channels an alert reaches the person by", () => {
    expect(channelWords({ email: true, phone: false, telegram: false })).toBe("By email");
    expect(channelWords({ email: true, phone: true, telegram: false })).toBe("By email and phone");
    expect(channelWords({ email: true, phone: true, telegram: true })).toBe("By email, phone and Telegram");
    expect(channelWords({ email: false, phone: false, telegram: false })).toBe("Off");
  });
});
