import { describe, expect, it } from "vitest";

import { receiptRoad } from "@/lib/uscisSteps";

import { stepName, stopsAhead } from "../receiptStages";

/** The stops still ahead of a receipt: never one it has passed, and none once it's decided. */
const ahead = (form: string | null, ...statuses: [string, string][]) =>
  stopsAhead(receiptRoad(statuses.map(([status, grp], i) => ({ status, grp, firstSeen: `2026-11-${String(4 + i).padStart(2, "0")}`, lastSeen: `2026-11-${String(4 + i).padStart(2, "0")}`, uscOn: null }))), form).join(" ");

const RECEIVED: [string, string] = ["Case Was Received and A Receipt Notice Was Sent", "waiting"];

describe("stopsAhead", () => {
  it("lists a form's stops after the furthest one seen", () => {
    expect(ahead("I-485", RECEIVED)).toBe("biometrics interview decision");
    expect(ahead("I-485", RECEIVED, ["Biometrics Appointment Was Scheduled", "waiting"])).toBe("interview decision");
    expect(ahead("I-485", ["Interview Was Scheduled", "waiting"], ["Biometrics Appointment Was Scheduled", "waiting"])).toBe("decision");
    expect(ahead("I-765", RECEIVED)).toBe("biometrics decision");
    expect(ahead("I-140", RECEIVED)).toBe("decision");
    expect(ahead(null, RECEIVED)).toBe("decision");
  });

  it("lists none once a decision or a card shows", () => {
    expect(ahead("I-485", RECEIVED, ["Case Was Approved", "approved"])).toBe("");
    expect(ahead("I-485", ["New Card Is Being Produced", "approved"])).toBe("");
  });
});

describe("stepName", () => {
  it("names each of the card's statuses for what it is", () => {
    expect(stepName("card", "Card Was Picked Up By The United States Postal Service")).toBe("Card in the mail");
    expect(stepName("card", "Card Was Delivered To Me By The Post Office")).toBe("Card delivered");
    expect(stepName("card", "New Card Is Being Produced")).toBe("Card made");
  });
});
