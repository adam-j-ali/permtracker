import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The pages either side keep the index's own order, and a withheld name is never one of them. */
const siblings = vi.fn();
vi.mock("@/lib/db/groups", () => ({
  GROUP_PATH: { city: "/perm-cities", industry: "/perm-industries", country: "/perm-countries" },
  groupSiblings: (...a: unknown[]) => siblings(...a),
}));
vi.mock("@/lib/privacy/withheld", () => ({ scrubWithheldText: (s: string) => s.replace("Hidden Place", "A place") }));

const { GroupNeighbours } = await import("../GroupNeighbours");

const group = (slug: string, label: string) => ({ slug, key: slug.toUpperCase(), label });
const show = async (slug: string) => render(await GroupNeighbours({ kind: "country", slug, groupKey: slug.toUpperCase() }));
const links = () => screen.queryAllByRole("link").map((a) => [a.getAttribute("href"), a.textContent?.trim()]);

beforeEach(() => siblings.mockReset());

describe("the pages before and after a group's", () => {
  it("follow the list as it's read, busiest first, and come round at the end", async () => {
    siblings.mockResolvedValue([group("india", "India"), group("china", "China"), group("mexico", "Mexico"), group("brazil", "Brazil")]);
    await show("china");
    expect(links()).toEqual([["/perm-countries/india", "India"], ["/perm-countries/mexico", "Mexico"]]);
  });

  it("skip a name that's withheld, its address too", async () => {
    siblings.mockResolvedValue([group("india", "India"), group("hidden-place", "Hidden Place"), group("china", "China"), group("mexico", "Mexico")]);
    const { container } = await show("china");
    expect(links()[0]).toEqual(["/perm-countries/india", "India"]);
    expect(container.innerHTML).not.toMatch(/hidden-place|Hidden Place|A place/);
  });

  it("aren't drawn when the read fails or the list is too short", async () => {
    siblings.mockRejectedValue(new Error("fetch failed"));
    await show("china");
    siblings.mockResolvedValue([group("india", "India"), group("china", "China")]);
    await show("china");
    expect(links()).toEqual([]);
  });
});
