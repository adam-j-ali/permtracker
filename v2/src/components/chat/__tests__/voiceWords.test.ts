import { describe, expect, it } from "vitest";

import { putFormNumbersRight } from "../voiceWords";

describe("the form number in a voice transcript", () => {
  it.each(["ETA 9:00 89", "ETA 90:89", "ETA nine oh eight nine", "ETA 90 89"])("types %s as ETA 9089", (heard) => {
    expect(putFormNumbersRight(`When was the ${heard} filed?`)).toBe("When was the ETA 9089 filed?");
  });

  it("leaves a time and a count said without ETA alone", () => {
    expect(putFormNumbersRight("at 9:00 89 people")).toBe("at 9:00 89 people");
  });
});
