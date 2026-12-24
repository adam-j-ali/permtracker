import { describe, expect, it } from "vitest";

import { deadlineSwitchesFor } from "../NotificationPreferencesSection";

describe("the deadline reminder switches each side sees", () => {
  it("shows someone waiting on their own case only the deadlines that are theirs", () => {
    expect(deadlineSwitchesFor(true, false).map((t) => t.label)).toEqual(["I-140 and RFE responses", "H-1B and H-2", "Work permit and travel document", "I-751", "Court hearings", "Asylum interviews"]);
  });

  it("shows a case manager every one", () => {
    const labels = deadlineSwitchesFor(false, false).map((t) => t.label);
    expect(labels).toEqual(expect.arrayContaining(["PWD expiration", "Recruitment", "ETA 9089", "RFI response", "I-140 and RFE responses"]));
    expect(labels.length).toBe(10);
  });

  it("shows either side the N-400's only once its first day may be reminded", () => {
    for (const waiting of [true, false]) {
      expect(deadlineSwitchesFor(waiting, false).map((t) => t.label)).not.toContain("N-400");
      expect(deadlineSwitchesFor(waiting, true).map((t) => t.label)).toContain("N-400");
    }
  });

  it("shows either side the OPT days only once they may be reminded", () => {
    for (const waiting of [true, false]) {
      expect(deadlineSwitchesFor(waiting, false).map((t) => t.label)).not.toContain("OPT and STEM OPT");
      expect(deadlineSwitchesFor(waiting, false, true).map((t) => t.label)).toContain("OPT and STEM OPT");
    }
  });

  it("shows either side the visa status only once a case may keep one", () => {
    for (const waiting of [true, false]) {
      expect(deadlineSwitchesFor(waiting, false).map((t) => t.label)).not.toContain("Visa status");
      expect(deadlineSwitchesFor(waiting, false, false, true).map((t) => t.label)).toContain("Visa status");
    }
  });

  it("shows either side the National Visa Center only once its notice can come", () => {
    for (const waiting of [true, false]) {
      expect(deadlineSwitchesFor(waiting, false).map((t) => t.label)).not.toContain("National Visa Center");
      expect(deadlineSwitchesFor(waiting, false, false, false, true).map((t) => t.label)).toContain("National Visa Center");
    }
  });
});
