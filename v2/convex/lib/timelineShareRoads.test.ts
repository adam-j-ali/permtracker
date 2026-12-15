import { describe, expect, it } from "vitest";

import { stepsFor } from "./communityTimeline";
import { CASE_BASES, PERSONAL_ONLY_BASES } from "./perm/greenCard";
import { CASE_TYPES } from "./perm/workVisa";
import {
  SHARE_ROADS,
  roadFromParam,
  roadKindOf,
  roadParam,
  shareTimelineHref,
  timelineRoadOf,
  type TimelineRoad,
} from "./timelineShareRoads";

/**
 * The one table of which shared timeline each road kind fills. What must hold: every road kind has a row (a new kind
 * fails here until it has one); a road whose Privacy Policy line keeps it personal is never shared; each shared road's
 * boxes follow from its basis; and a link carries the road kind alone.
 */

describe("SHARE_ROADS, the one table", () => {
  it("has a row for every case basis and every work visa kind, and nothing else", () => {
    const kinds = [...CASE_BASES, ...CASE_TYPES.filter((t) => t !== "green-card")].sort();
    expect(Object.keys(SHARE_ROADS).sort()).toEqual(kinds);
  });

  it("never shares a road whose Privacy Policy line keeps it to the person's own case", () => {
    for (const basis of PERSONAL_ONLY_BASES) {
      expect("none" in SHARE_ROADS[basis], basis).toBe(true);
    }
  });

  it("shares the employment and family roads on their own basis, and no work visa", () => {
    expect(SHARE_ROADS.employment).toEqual({ basis: "employment" });
    expect(SHARE_ROADS.family).toEqual({ basis: "family" });
    for (const kind of ["h1b", "h2a", "h2b"] as const) expect("none" in SHARE_ROADS[kind], kind).toBe(true);
  });

  it("gives each shared road its own petition: the I-140 on employment, the I-130 on family, on either path", () => {
    for (const route of ["adjustment", "consular"]) {
      const employment = stepsFor(route, "employment").map((f) => f.id);
      const family = stepsFor(route, "family").map((f) => f.id);
      expect(employment, route).toContain("i140FiledOn");
      expect(employment, route).not.toContain("i130FiledOn");
      expect(family, route).toContain("i130FiledOn");
      expect(family, route).not.toContain("i140FiledOn");
    }
    expect(stepsFor("consular", "employment").map((f) => f.id)).not.toContain("i485FiledOn");
  });
});

describe("a saved case's road", () => {
  it("reads the kind from the case type first, then its basis", () => {
    expect(roadKindOf({})).toBe("employment");
    expect(roadKindOf({ caseBasis: "family" })).toBe("family");
    expect(roadKindOf({ caseType: "h1b", caseBasis: "employment" })).toBe("h1b");
    expect(roadKindOf({ caseType: "green-card", caseBasis: "o1" })).toBe("o1");
  });

  it("takes the case's path and its row's basis, and none for a road the table doesn't share", () => {
    expect(timelineRoadOf({ greenCardPath: "consular" })).toEqual({ route: "consular", basis: "employment" });
    expect(timelineRoadOf({ caseBasis: "family" })).toEqual({ route: null, basis: "family" });
    expect(timelineRoadOf({ caseType: "h1b" })).toBeNull();
    expect(timelineRoadOf({ caseBasis: "asylum" })).toBeNull();
  });
});

describe("the link to the share form", () => {
  it("carries the road kind alone, and opens the form", () => {
    expect(shareTimelineHref()).toBe("/green-card-timelines#share");
    expect(shareTimelineHref({ basis: "employment", route: null })).toBe("/green-card-timelines?road=employment#share");
    expect(shareTimelineHref({ basis: "family", route: "consular", perm: true })).toBe("/green-card-timelines?road=family-consular#share");
    expect(shareTimelineHref({ basis: null, route: "adjustment" })).toBe("/green-card-timelines?road=adjustment#share");
  });

  it("reads back every road it writes, and nothing it doesn't know", () => {
    const roads: TimelineRoad[] = [];
    for (const basis of ["employment", "family", null] as const) {
      for (const route of ["adjustment", "consular", null] as const) roads.push({ basis, route });
    }
    for (const road of roads) {
      const p = roadParam(road);
      expect(roadFromParam(p), p).toEqual(p ? road : null);
    }
    for (const bad of ["G-100-25324-425560", "employment-employment", "o1", "employment-x", "<script>"]) {
      expect(roadFromParam(bad), bad).toBeNull();
    }
  });
});
