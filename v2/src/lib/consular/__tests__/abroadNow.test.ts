import { describe, expect, it } from "vitest";
import { abroadNow } from "../abroadNow";
import { CONSULAR_PAUSE } from "../facts";

const paused = { ...CONSULAR_PAUSE, status: "paused" as const };
const resumed = { ...CONSULAR_PAUSE, status: "resumed" as const };

describe("what stands between a person abroad and an immigrant visa", () => {
  it("says the worldwide pause to a question about a visa abroad, and nothing to one that isn't", () => {
    expect(abroadNow("what happens after I-130 approval at the consulate for a parent", paused)![0]).toContain("worldwide");
    expect(abroadNow("what happens after biometrics on an I-485", paused)).toBeNull();
    expect(abroadNow("what happens at the consulate", resumed)).toBeNull();
  });

  it("knows a relative's interview is abroad when no consulate is named, and a filing inside the US isn't", () => {
    expect(abroadNow("my parents' I-130 was approved, when is the interview", paused)).not.toBeNull();
    expect(abroadNow("when is my spouse's I-485 interview", paused)).toBeNull();
    expect(abroadNow("I'm from Iran and my I-485 green card is pending", paused)).toBeNull();
    expect(abroadNow("N-400 interview for my wife", paused)).toBeNull();
  });

  it("adds what applies to the country named, and never to one whose name only holds another's", () => {
    expect(abroadNow("immigrant visa for a parent in Afghanistan", resumed)!.join(" ")).toContain("Afghan");
    expect(abroadNow("consular processing in Bangladesh", resumed)!.join(" ")).toContain("Bangladesh among them");
    expect(abroadNow("consulate in Papua New Guinea", resumed)).toBeNull();
    expect(abroadNow("consulate interview in India", resumed)).toBeNull();
  });
});
