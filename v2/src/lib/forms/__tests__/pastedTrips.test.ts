import { describe, expect, it } from "vitest";

import { readPastedTrips } from "../pastedTrips";

describe("readPastedTrips", () => {
  it("reads two dates a line, in any written form", () => {
    const r = readPastedTrips("Left\tBack\n2025-01-03\t2025-01-20\nMarch 3, 2025 - 9 April 2025");
    expect(r.trips).toEqual([
      { left: "2025-01-03", returned: "2025-01-20" },
      { left: "2025-03-03", returned: "2025-04-09" },
    ]);
    expect(r.unread).toEqual([]);
  });

  it("asks which comes first when nothing in the paste says", () => {
    expect(readPastedTrips("03/04/2025 05/06/2025")).toMatchObject({ needsOrder: true, trips: [] });
    expect(readPastedTrips("03/04/2025 05/06/2025", "day-first").trips).toEqual([{ left: "2025-04-03", returned: "2025-06-05" }]);
    expect(readPastedTrips("03/04/2025 05/06/2025", "month-first").trips).toEqual([{ left: "2025-03-04", returned: "2025-05-06" }]);
  });

  it("takes the order from a part over 12, and asks when the paste gives both", () => {
    expect(readPastedTrips("03/04/2025 25/04/2025").trips).toEqual([{ left: "2025-04-03", returned: "2025-04-25" }]);
    expect(readPastedTrips("04/25/2025 25/06/2025").needsOrder).toBe(true);
  });

  it("pairs CBP arrivals and departures, newest first", () => {
    const r = readPastedTrips("1 2025-05-20 Arrival JFK\n2 2025-05-02 Departure JFK\n3 2025-02-11 Arrival SFO\n4 2025-02-11 Departure SFO\n5 2024-01-01 Arrival LAX");
    expect(r.trips).toEqual([
      { left: "2025-02-11", returned: "2025-02-11" },
      { left: "2025-05-02", returned: "2025-05-20" },
    ]);
    expect(r.unread.map((u) => u.why)).toEqual(["No departure before this arrival"]);
  });

  it("names what it can't read", () => {
    const r = readPastedTrips("02/30/2025 03/15/2025\n2025-03-10 2025-03-01\n2025-01-01 Japan\n3/4/25 3/9/25", "month-first");
    expect(r.trips).toEqual([]);
    expect(r.unread).toHaveLength(4);
  });
});
