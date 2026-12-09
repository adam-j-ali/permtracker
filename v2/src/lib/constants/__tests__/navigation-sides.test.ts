import { describe, expect, it } from "vitest";

import { AUTHENTICATED_NAV_LINKS, WAITING_NAV_LINKS } from "../navigation";

describe("the signed-in header on each side", () => {
  it("leads the waiting side to the same pages, under its own names", () => {
    expect(WAITING_NAV_LINKS.map((l) => l.href)).toEqual(AUTHENTICATED_NAV_LINKS.map((l) => l.href));
    expect(WAITING_NAV_LINKS[0]).toEqual({ href: "/dashboard", label: "Your green card" });
  });
});
