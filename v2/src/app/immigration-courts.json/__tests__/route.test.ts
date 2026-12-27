import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/eoirCourts", () => ({ getEoirCourts: vi.fn() }));

import { getEoirCourts } from "@/lib/db/eoirCourts";
import type { EoirCourt, EoirDoc } from "@/lib/eoirCourts";

import * as route from "../route";

/**
 * /immigration-courts.json: the courts a saved case's court is picked from, each by its page's address segment,
 * its name and EOIR's code, so the case form and the court pages name a court the same way.
 */
const figures = { received_by_fy: {}, completed_by_fy: { "2026": 5 }, median_days: null, outcomes: { removal: 0, protection: 0, relief: 0, voluntary_departure: 0, terminated: 0, other: 0 }, in_absentia: null, represented_share: null, asylum: null };
const court = (code: string, name: string, pending: number): EoirCourt => ({ code, name, city: "", state: "", pending, ...figures });

function doc(courts: EoirCourt[]): EoirDoc {
  return {
    as_of: "2026-11-01",
    source: { page: "", url: "", bytes: 0, last_modified: "", folder: "" },
    fy: 2026,
    national: { ...figures, pending: 0, decisions: 0 },
    courts,
  };
}

describe("/immigration-courts.json", () => {
  beforeEach(() => {
    vi.mocked(getEoirCourts).mockReset();
  });

  it("lists each court with a page by its address segment and name, in name order", async () => {
    vi.mocked(getEoirCourts).mockResolvedValue(doc([court("MIA", "MIAMI, FLORIDA", 900), { ...court("ATL", "ATLANTA, GEORGIA", 50), street: "180 TED TURNER DRIVE SW", city: "ATLANTA", state: "GA", zip: "30303", phone: "4045549400" }, court("TST", "TEST COURT", 5)]));
    const res = await route.GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(await res.json()).toEqual([
      { slug: "atlanta-georgia", name: "Atlanta, Georgia", code: "ATL", pending: 50, medianDays: null, medianFy: 2026, asylum: figures.asylum, phone: "4045549400", address: "180 Ted Turner Drive SW, Atlanta, GA 30303" },
      { slug: "miami-florida", name: "Miami, Florida", code: "MIA", pending: 900, medianDays: null, medianFy: 2026, asylum: figures.asylum, phone: null, address: null },
    ]);
  });

  it("answers 503 when the courts can't be read, never an empty list", async () => {
    vi.mocked(getEoirCourts).mockRejectedValue(new Error("down"));
    expect((await route.GET()).status).toBe(503);
    vi.mocked(getEoirCourts).mockResolvedValue(null);
    expect((await route.GET()).status).toBe(503);
  });

  it("exports its handler and its refresh setting only", () => {
    expect(Object.keys(route).sort()).toEqual(["GET", "revalidate"]);
  });
});
