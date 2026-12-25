import { describe, expect, it } from "vitest";

import { receiptLine } from "@/lib/receiptStages";
import { receiptRoad } from "@/lib/uscisSteps";

const at = (form: string | null, ...seen: [string, string][]) =>
  receiptLine(receiptRoad(seen.map(([status, grp], i) => ({ status, grp, firstSeen: `2026-1${i}-01`, lastSeen: `2026-1${i}-20`, uscOn: null }))), form)!;
const states = (l: ReturnType<typeof at>) => l.stages.map((s) => `${s.key}:${s.state}`).join(" ");
const RECEIVED: [string, string] = ["Case Was Received and A Receipt Notice Was Sent", "waiting"];

describe("where a receipt stands on its form's line", () => {
  it("stands on the stop it's at", () => {
    const l = at("I-485", RECEIVED, ["Case Was Updated To Show Fingerprints Were Taken", "waiting"]);
    expect(states(l)).toBe("received:seen biometrics:now interview:ahead decision:ahead");
    expect(l).toMatchObject({ now: "Biometrics", after: null });
  });

  it("stands between two stops for an evidence request, which isn't a stop", () => {
    const l = at("I-140", RECEIVED, ["Request for Additional Evidence Was Sent", "rfe"]);
    expect(states(l)).toBe("received:seen decision:ahead");
    expect(l).toMatchObject({ now: "Evidence request", after: "Received" });
  });

  it("never calls a stop done that we didn't see", () => {
    expect(states(at("I-485", ["Case Was Approved", "approved"]))).toBe("received:seen biometrics:unseen interview:unseen decision:now");
  });

  it("adds a stop the form doesn't usually have when the case had it", () => {
    expect(states(at("I-130", RECEIVED, ["Interview Was Scheduled", "waiting"]))).toBe("received:seen interview:now decision:ahead");
    expect(states(at(null, RECEIVED))).toBe("received:now decision:ahead");
  });

  it("names each of the card's statuses for what it is, and dates a stop only by USCIS's own day", () => {
    const l = at("I-485", RECEIVED, ["Case Was Approved", "approved"], ["Card Was Picked Up By The United States Postal Service", "approved"]);
    expect(l.now).toBe("Card in the mail");
    expect(at("I-485", ["Card Was Delivered To Me By The Post Office", "approved"]).now).toBe("Card delivered");
    expect(at("I-485", ["New Card Is Being Produced", "approved"]).now).toBe("Card made");
    expect(l.stages.find((s) => s.key === "decision")?.on).toBeNull();
  });
});
