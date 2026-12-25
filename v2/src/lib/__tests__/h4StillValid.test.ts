import { describe, expect, it } from "vitest";

import { h4StillValid } from "@/lib/h4";

const day = (iso: string) => iso;
const listed = { proposedPublished: null, finalPublished: null, effectiveOn: null, aStage: "Long-Term Actions", aNextDate: "To Be Determined", aPublished: "2026-07-03" };

describe("whether the H-4 work permit is still allowed", () => {
  it("says yes while DHS only lists a plan to end it, with the list's day", () => {
    expect(h4StillValid(listed, day)).toBe(
      "Yes. An eligible H-4 spouse can still ask for one, under 8 CFR 214.2(h)(9)(iv). DHS's list of planned rules of 2026-07-03 includes ending it, as a long-term action with no date set.",
    );
    expect(h4StillValid({ ...listed, aStage: "Proposed Rule Stage", aNextDate: "02/00/2027" }, day)).toMatch(/includes ending it, among its rules\.$/);
  });

  it("says yes after a proposal, and names its day", () => {
    expect(h4StillValid({ ...listed, proposedPublished: "2027-02-01" }, day)).toContain("DHS proposed ending it on 2027-02-01, and nothing changes unless a final rule takes effect.");
  });

  it("never says yes once a final rule is published, and says nothing without the record", () => {
    const final = h4StillValid({ ...listed, proposedPublished: "2027-02-01", finalPublished: "2027-09-01", effectiveOn: "2027-11-01" }, day)!;
    expect(final).not.toContain("Yes");
    expect(final).toContain("published a final rule on the H-4 work permit on 2027-09-01, in effect from 2027-11-01");
    expect(h4StillValid(null, day)).toBeNull();
  });
});
