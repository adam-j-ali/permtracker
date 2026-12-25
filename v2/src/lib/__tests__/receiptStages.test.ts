import { describe, expect, it } from "vitest";

import { receiptRoad } from "@/lib/uscisSteps";

import { roadSpan, roadStops, stepName, stopsAhead } from "../receiptStages";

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

describe("roadStops", () => {
  const visit = (status: string, grp: string, first: string, last: string) => ({ status, grp, firstSeen: first, lastSeen: last, uscOn: null });
  const names = (stops: ReturnType<typeof roadStops>) => stops.map((s) => `${s.state} ${s.name}`);

  it("puts received first even when we never saw it, and leaves out a stop it passed unseen", () => {
    const road = receiptRoad([
      visit("Interview Was Scheduled", "waiting", "2026-11-18", "2026-12-03"),
      visit("USCIS Is currently Processing the Case", "waiting", "2026-12-05", "2026-12-05"),
      visit("Case Was Approved", "approved", "2026-12-07", "2026-12-20"),
    ]);
    const stops = roadStops(road, "I-485", "2026-03");
    expect(names(stops)).toEqual(["done Received", "done Interview", "done Being processed", "now Approved", "ahead Card"]);
    expect(stops.map((s) => s.quiet)).toEqual([false, false, true, false, false]);
    expect(stops[0]).toMatchObject({ when: "About March 2026" });
    expect(stops[3]).toMatchObject({ ended: true, gap: null });
    expect(roadSpan(road, "2026-03")).toBe("About 9 months from received to approved");
  });

  it("never gives days for a filing we know only by its month", () => {
    const road = receiptRoad([visit("Case Was Received and A Receipt Notice Was Sent", "waiting", "2026-11-26", "2026-12-20")]);
    expect(roadStops(road, "I-140", "2026-10")[0]).toMatchObject({ when: "About October 2026", state: "now", gap: "About 2 months so far" });
    expect(roadStops(road, "I-140", null)[0]).toMatchObject({ when: "Seen since Nov 26, 2026", gap: null });
  });

  it("ends a denied case with nothing ahead", () => {
    const road = receiptRoad([visit("Case Was Denied", "denied", "2026-12-01", "2026-12-20")]);
    expect(names(roadStops(road, "I-485"))).toEqual(["done Received", "now Denied"]);
  });
});
