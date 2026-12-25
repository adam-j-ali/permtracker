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
    expect(states(l)).toBe("received:seen biometrics:seen interview:ahead decision:ahead");
    expect(l.at).toBeCloseTo(1 / 3);
    expect(l.said).toBe("Biometrics, at stop 2 of 4");
  });

  it("stands between two stops for an evidence request, which isn't a stop", () => {
    const l = at("I-140", RECEIVED, ["Request for Additional Evidence Was Sent", "rfe"]);
    expect(states(l)).toBe("received:seen decision:ahead");
    expect(l.at).toBe(0.5);
    expect(l.said).toBe("Evidence request, between received and decision");
  });

  it("never calls a stop done that we didn't see", () => {
    expect(states(at("I-485", ["Case Was Approved", "approved"]))).toBe("received:seen biometrics:unseen interview:unseen decision:seen");
    expect(at("I-485", ["Case Was Approved", "approved"]).at).toBe(1);
  });

  it("adds a stop the form doesn't usually have when the case had it", () => {
    expect(states(at("I-130", RECEIVED, ["Interview Was Scheduled", "waiting"]))).toBe("received:seen interview:seen decision:ahead");
    expect(states(at(null, RECEIVED))).toBe("received:seen decision:ahead");
  });
});
