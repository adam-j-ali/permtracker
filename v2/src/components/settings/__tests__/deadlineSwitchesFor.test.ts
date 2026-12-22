import { describe, expect, it } from "vitest";

import { deadlineSwitchesFor } from "../NotificationPreferencesSection";

describe("the deadline reminder switches each side sees", () => {
  it("shows someone waiting on their own case only the deadlines that are theirs", () => {
    expect(deadlineSwitchesFor(true).map((t) => t.label)).toEqual(["I-140", "H-1B and H-2", "Work permit and travel document", "I-751"]);
  });

  it("shows a case manager every one", () => {
    const labels = deadlineSwitchesFor(false).map((t) => t.label);
    expect(labels).toEqual(expect.arrayContaining(["PWD expiration", "Recruitment", "ETA 9089", "RFI response", "I-140"]));
    expect(labels.length).toBe(8);
  });
});
