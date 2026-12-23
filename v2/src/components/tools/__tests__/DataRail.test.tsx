import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

import { DataRail, GROUP_ICONS } from "../DataRail";
import { GROUPS, MENU_BESIDE, MENU_ROAD, ROAD_STEP, SECTIONS } from "@/lib/siteMap";

const at = vi.hoisted(() => ({ path: "/perm-employers" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePathname: () => at.path,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

/**
 * The rail's group headings carry an icon and a page count, and the collapsed
 * rail is a strip of group squares that opens the rail at the group chosen
 * (Oct 7 2026). The desktop rail and the phone panel both render the groups,
 * so ids carry where they are.
 */
describe("the data rail", () => {
  it("gives every group an icon", () => {
    for (const g of GROUPS) expect(GROUP_ICONS[g], g).toBeTypeOf("object");
  });

  it("names each group with its page count, the road's steps by their number as the menu does, the rest by their icon", () => {
    const { container } = render(<DataRail />);
    const rail = container.querySelector("#data-rail-desktop") as HTMLElement;
    for (const g of GROUPS) {
      // A data page's sections (an address with a # on a page of the same step) sit under the page and aren't pages of
      // their own; a calculator keeps its row wherever it lives.
      const inGroup = SECTIONS.filter((s) => s.group === g);
      const pages = new Set(inGroup.filter((s) => !s.tool && !s.href.includes("#")).map((s) => s.href));
      const n = inGroup.filter((s) => s.tool || !s.href.includes("#") || !pages.has(s.href.split("#")[0]!)).length;
      const step = ROAD_STEP[g];
      // A consulate is step 6's second way: "or Consulate" under "6 I-485", never a second 6 (Dec 2 2026).
      const name = g === "Consulate" ? `or ${g}` : g;
      const head = within(rail).getByRole("button", { name: `${step ? `Step ${step}: ` : ""}${name}, ${n} pages` });
      if (g === "Consulate") expect(head.textContent?.replace(/\s+/g, " ").trim(), g).toMatch(/^or Consulate \d+$/);
      else if (step) expect(head.textContent, g).toContain(String(step));
      else expect(head.querySelector("svg"), g).not.toBeNull();
    }
  });

  it("draws the phone panel's rows the first time it opens, never up front", () => {
    // The desktop rail carries every link in the HTML; the phone copy was ~45 KB of duplicates.
    const { container } = render(<DataRail />);
    const panel = container.querySelector("#data-rail-panel") as HTMLElement;
    const desktop = container.querySelector("#data-rail-desktop") as HTMLElement;
    expect(panel.querySelectorAll("a")).toHaveLength(0);
    expect(desktop.querySelectorAll("a").length).toBeGreaterThan(10);
    fireEvent.click(screen.getByRole("button", { name: "Open data sections" }));
    expect(panel.querySelectorAll("a").length).toBeGreaterThan(10);
    // Closed again, the rows stay drawn, so reopening is instant.
    fireEvent.click(screen.getByRole("button", { name: "Close data sections" }));
    expect(panel.querySelectorAll("a").length).toBeGreaterThan(10);
  });

  it("uses each id once, across the desktop rail and the phone panel", () => {
    const { container } = render(<DataRail />);
    fireEvent.click(screen.getByRole("button", { name: "Open data sections" }));
    const ids = [...container.querySelectorAll("[id]")].map((e) => e.id);
    expect(ids.length).toBeGreaterThan(10);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("collapses to a strip of Overview and every group, the current one marked", () => {
    render(<DataRail />);
    fireEvent.click(screen.getByRole("button", { name: "Collapse data sections" }));
    expect(screen.getByRole("link", { name: "Where every step stands" })).toBeTruthy();
    for (const g of GROUPS) {
      const step = ROAD_STEP[g];
      const name = `${step ? `Step ${step}: ` : ""}${g}${g === "Employers and firms" ? " (this page's group)" : ""}`;
      expect(screen.getByRole("button", { name })).toBeTruthy();
    }
    // Focus moved to the toggle that replaced the one clicked.
    expect(document.activeElement?.id).toBe("rail-expand");
  });

  it("opens the rail at the group chosen in the strip, with focus on its heading", () => {
    render(<DataRail />);
    fireEvent.click(screen.getByRole("button", { name: "Collapse data sections" }));
    fireEvent.click(screen.getByRole("button", { name: "Step 3: PERM" }));
    const head = document.getElementById("rail-head-perm") as HTMLElement;
    expect(head).not.toBeNull();
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(head);
  });
});

/**
 * Seen in captures on Nov 10 2026: two names in the rail were cut off at 1280 wide ("Green card timeline and pl…"),
 * "Check my case" was pinned beside the case box on the case page itself, and on a phone the rail's opener tab, a
 * 44px square fixed over the page, hid the first letters of each line that scrolled under it. The first fix let the
 * tab scroll away with the page, and the owner missed it at once (Nov 12 2026): it stays on the screen, and it's
 * narrow enough on a phone to sit in the page's margin.
 */
describe("the data rail's rows", () => {
  afterEach(() => {
    at.path = "/perm-employers";
  });

  it("heads the road's steps and the groups beside it as the menu does, each heading once", () => {
    const { container } = render(<DataRail />);
    const rail = container.querySelector("#data-rail-desktop") as HTMLElement;
    const labels = [...rail.querySelectorAll(".rail-label")].map((p) => p.textContent);
    expect(labels).toEqual(["The road, step by step", "Beside the road"]);
    // The road's first step follows its heading, and the first group beside the road follows its own.
    const road = rail.querySelector(".rail-label")!;
    expect(road.nextElementSibling?.textContent).toContain(MENU_ROAD[0]);
    expect(rail.querySelectorAll(".rail-label")[1]!.nextElementSibling?.textContent).toContain(MENU_BESIDE[0]);
  });

  it("lists a page's sections under it, then the step's other pages, then its calculators (Dec 2 2026)", () => {
    at.path = "/perm-queue";
    const { container } = render(<DataRail />);
    const list = container.querySelector("#rail-perm") as HTMLElement;
    const rows = [...list.querySelectorAll("a")].map((a) => ({
      label: a.textContent?.trim() ?? "",
      sub: a.classList.contains("rail-sub"),
    }));
    const at_ = (label: string) => rows.findIndex((r) => r.label === label);
    const board = at_("PERM backlog");
    // The board's sections follow it, one indent in.
    for (const [i, label] of ["PERM processing times", "Today's decisions", "Filed each day"].entries()) {
      expect(at_(label), label).toBe(board + 1 + i);
      expect(rows[at_(label)]!.sub, label).toBe(true);
    }
    // Pages stay pages, and the calculators close the step.
    expect(rows.filter((r) => !r.sub).map((r) => r.label).slice(-2)).toEqual(["PERM timeline calculator", "RFI and audit deadline"]);
    expect(rows[board]!.sub).toBe(false);
    // The decided PERM cases stay in the PERM step here, though the header's menu names one case search (Dec 9 2026).
    expect(list.querySelector('a[href="/perm-cases"]')).not.toBeNull();
  });
});

describe("the data rail, as a reader meets it", () => {
  afterEach(() => {
    at.path = "/perm-employers";
  });

  it("wraps a long page name instead of cutting it off", () => {
    at.path = "/perm-case-status";
    const { container } = render(<DataRail />);
    const rail = container.querySelector("#data-rail-desktop") as HTMLElement;
    const long = within(rail).getByRole("link", { name: "Green card timeline and planner" });
    const label = [...long.querySelectorAll("span")].find((s) => s.textContent === "Green card timeline and planner");
    expect(label).toBeDefined();
    expect(label?.className).not.toMatch(/\btruncate\b/);
  });

  it("pins the case lookup under the list on every page, and on the lookup's own page it takes the reader to the box", () => {
    // It was taken out of the rail on the case page (Nov 10 2026), because a link there opens the page it's on.
    // Nothing a reader uses is removed to fix a flaw in it: it stays, and there it moves to the page's case box.
    const elsewhere = render(<DataRail />);
    const rail = elsewhere.container.querySelector("#data-rail-desktop") as HTMLElement;
    // It goes to the homepage's one box, which takes any number (a PERM case, a wage request, an LCA, a USCIS receipt)
    // or a name, so someone holding a receipt isn't sent to the PERM lookup.
    expect(within(rail).getByRole("link", { name: /Check my case/ }).getAttribute("href")).toBe("/#wheres-my-case");
    expect(rail).not.toHaveTextContent(/when DOL moves it/);
    elsewhere.unmount();

    // Arrange: the case page, with its case box in the page's main part.
    at.path = "/perm-case-status";
    const onLookup = render(
      <>
        <DataRail />
        <main>
          <input name="case" aria-label="Your PERM case number" />
        </main>
      </>,
    );
    const railThere = onLookup.container.querySelector("#data-rail-desktop") as HTMLElement;
    // No link to the page the reader is on.
    expect(within(railThere).queryByRole("link", { name: /Check my case/ })).toBeNull();

    // Act
    fireEvent.click(within(railThere).getByRole("button", { name: /Check my case/ }));

    // Assert
    expect(document.activeElement).toBe(screen.getByLabelText("Your PERM case number"));
  });

  it("does the same from the phone panel, and shuts the panel so the box is in view", () => {
    at.path = "/perm-case-status";
    const { container } = render(
      <>
        <DataRail />
        <main>
          <input name="case" aria-label="Your PERM case number" />
        </main>
      </>,
    );
    const opener = screen.getByRole("button", { name: "Open data sections" });
    fireEvent.click(opener);
    const panel = container.querySelector("#data-rail-panel") as HTMLElement;

    fireEvent.click(within(panel).getByRole("button", { name: /Check my case/ }));

    expect(document.activeElement).toBe(screen.getByLabelText("Your PERM case number"));
    expect(screen.getByRole("button", { name: "Open data sections" }).getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps the phone tab on the screen, shut or open, under the header's measured height", () => {
    render(<DataRail />);
    const tab = screen.getByRole("button", { name: "Open data sections" });
    expect(tab.className.split(/\s+/)).toContain("fixed");
    expect(tab.className.split(/\s+/)).not.toContain("absolute");
    expect(tab.style.top).toContain("--site-header-h");
    fireEvent.click(tab);
    const open = screen.getByRole("button", { name: "Close data sections" });
    expect(open.className.split(/\s+/)).toContain("fixed");
    expect(open.style.top).toContain("--site-header-h");
  });

  it("draws the tab inside a phone page's margin, and still gives a thumb 44px", () => {
    render(<DataRail />);
    const classes = screen.getByRole("button", { name: "Open data sections" }).className.split(/\s+/);
    // 28px wide with a 2px shadow: a phone page's first letter is 32px from the edge (the shell's 16px, the page's 16px).
    expect(classes).toContain("w-7");
    expect(classes).toContain("h-11");
    // From 640px the margins are 48px, and the tab is the full square.
    expect(classes).toContain("sm:w-11");
    // The other 16px of the target is there to tap and draws nothing.
    expect(classes).toEqual(expect.arrayContaining(["after:absolute", "after:inset-y-0", "after:left-full", "after:w-4", "sm:after:hidden"]));
    expect(classes).not.toContain("size-11");
  });
});
