import { describe, expect, it } from "vitest";
import { weekOfMoves } from "../employerWeek";

describe("weekOfMoves", () => {
  it("covers seven days, and never the record's first sightings", () => {
    expect(weekOfMoves("2026-12-22")).toEqual({ from: "2026-12-16", to: "2026-12-22" });
    expect(weekOfMoves("2026-09-02")).toEqual({ from: "2026-08-30", to: "2026-09-02" });
  });
});
