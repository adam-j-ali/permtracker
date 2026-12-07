import { describe, expect, it } from "vitest";

import { archivedReadings, captureUrl, rawCaptureUrl } from "../dolArchive";

const snap = (permAsOf: string, pwdAsOf: string | null, frontier = "2024-01") => ({
  permAsOf,
  pwdAsOf,
  permQueues: [{ queue: "Analyst Review", priorityDate: frontier, raw: "x" }],
  permAverageDays: [],
  pwdQueues: [],
  pwdPermBacklog: [],
  pwdReviews: [],
  sourceUrl: "https://flag.dol.gov/processingtimes",
});

describe("the Internet Archive's copies of DOL's page", () => {
  it("cites the capture a person can open, and fetches its original bytes", () => {
    expect(captureUrl("20240601000000")).toBe("https://web.archive.org/web/20240601000000/https://flag.dol.gov/processingtimes");
    expect(rawCaptureUrl("20240601000000")).toBe("https://web.archive.org/web/20240601000000id_/https://flag.dol.gov/processingtimes");
  });

  it("keeps one reading per pair of DOL dates, from the first capture that showed it, citing it", () => {
    const got = archivedReadings(
      [
        { ts: "20240601000000", snap: snap("2024-05-01", "2024-04-15") },
        { ts: "20240605000000", snap: snap("2024-05-01", "2024-04-15") },
        { ts: "20240610000000", snap: snap("2024-05-01", "2024-05-30") },
        { ts: "20240701000000", snap: snap("2024-06-28", null) },
      ],
      null,
    );
    expect(got.map((r) => [r.permAsOf, r.pwdAsOf, r.capturedAt])).toEqual([
      ["2024-05-01", "2024-04-15", Date.UTC(2024, 5, 1)],
      ["2024-05-01", "2024-05-30", Date.UTC(2024, 5, 10)],
      ["2024-06-28", "", Date.UTC(2024, 6, 1)],
    ]);
    expect(JSON.parse(got[0]!.json).archivedFrom).toBe(captureUrl("20240601000000"));
  });

  it("never stands in for a reading of our own: nothing from our first own DOL date on", () => {
    const got = archivedReadings([{ ts: "20260820000000", snap: snap("2026-08-20", "2026-08-15") }, { ts: "20260801000000", snap: snap("2026-07-31", "2026-07-30") }], "2026-08-20");
    expect(got.map((r) => r.permAsOf)).toEqual(["2026-07-31"]);
  });

  it("leaves out a reading dated far from the capture that showed it: DOL's January year slip", () => {
    // DOL printed "1/05/2025" on its page in January 2026 (the Archive's Jan 7 2026 copy) and corrected it a week later.
    const got = archivedReadings(
      [
        { ts: "20260107202859", snap: snap("2025-01-05", "2025-01-05", "2024-08") },
        { ts: "20260114203113", snap: snap("2026-01-05", "2026-01-05", "2024-08") },
        { ts: "20250114203040", snap: snap("2025-01-01", null, "2023-09") },
      ],
      null,
    );
    expect(got.map((r) => r.permAsOf)).toEqual(["2025-01-01", "2026-01-05"]);
  });
});
