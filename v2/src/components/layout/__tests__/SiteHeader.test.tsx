// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

const pathname = vi.hoisted(() => ({ value: "/perm-employers" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/search/SiteSearch", () => ({ SiteSearch: () => null }));

import SiteHeader from "../SiteHeader";
import { forgetSignedIn, markSignedIn } from "@/lib/search/ownNumbers";
import { DATA_MENU_FOOTER, HEADER_PAGES, LEARN_PAGES, MENU_BESIDE, MENU_EXTRA, MENU_ROAD, ROAD_STEP, SECTIONS } from "@/lib/siteMap";

/**
 * The public header (U1, Dec 1 2026): the one search box, the five top tasks, Sign in and Menu. Menu holds every page
 * in the road's order and is drawn only while it's open, so a page carries a handful of header links, not a hundred.
 */
const menuButton = () => document.querySelector<HTMLButtonElement>('header button[aria-controls="site-menu"]')!;

describe("SiteHeader", () => {
  it("names the top tasks in the road's order, then For professionals, Sign in and Menu, and nothing else", () => {
    pathname.value = "/";
    render(<SiteHeader />);
    const main = screen.getByRole("navigation", { name: "Main" });
    const names = within(main).getAllByRole("link").map((a) => a.textContent);
    // The lookup first, then the road's steps as a case takes them (Dec 2 2026), then the employers beside the road
    // and the professionals' page (wide screens show it; the menu has it at every width).
    expect(names).toEqual(["Case status", "Wage requests", "PERM backlog", "USCIS and visas", "Employers", "For professionals"]);
    expect(within(main).getByRole("link", { name: "For professionals" })).toHaveAttribute("href", "/for-attorneys");
    for (const p of Object.values(HEADER_PAGES)) expect(within(main).getByRole("link", { name: p.name })).toHaveAttribute("href", p.href);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    // The gear: every alert and email, named as its page (Dec 2 2026).
    expect(screen.getByRole("link", { name: "Email preferences" })).toHaveAttribute("href", "/email-preferences");
    // No sign-up in the header (owner, Oct 27 2026): /for-attorneys carries it.
    expect(screen.queryByRole("link", { name: "Sign up" })).toBeNull();
    expect(menuButton()).toHaveTextContent("Menu");
  });

  it("says My account, in the bar and the phone menu, in a browser whose reader is signed in", () => {
    pathname.value = "/";
    markSignedIn();
    try {
      render(<SiteHeader />);
      fireEvent.click(menuButton());
      expect(screen.getAllByRole("link", { name: "My account" }).map((a) => a.getAttribute("href"))).toEqual(["/dashboard", "/dashboard"]);
      expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    } finally {
      forgetSignedIn();
    }
  });

  it("draws the menu only while it's open: a closed header carries nine links at most", () => {
    pathname.value = "/";
    const { container } = render(<SiteHeader />);
    expect(container.querySelector("#site-menu")).toBeNull();
    // The logo, six top links, the email preferences gear and Sign in (Dec 2 2026); the open menu holds the rest.
    expect(container.querySelectorAll("header a[href]").length).toBeLessThanOrEqual(9);
  });

  it("lists every part of the site in the road's order, shows one part's pages at a time, and closes with Escape", () => {
    pathname.value = "/";
    const { container } = render(<SiteHeader />);
    const button = menuButton();
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const wide = screen.getByRole("navigation", { name: "Every page" });
    // The parts down the left: the reader's case, the steps numbered in the road's order (the I-485 and a consulate as
    // one step 6), the groups beside the road, then Learn (Dec 2 2026: every page at once ran past the screen).
    const parts = [...wide.querySelectorAll<HTMLButtonElement>('button[aria-controls="menu-pages"]')];
    const names = parts.map((b) => (b.textContent ?? "").replace(/^\d\s*/, "").trim());
    const road = MENU_ROAD.filter((g) => g !== "Consular processing").map((g) => (g === "I-485" ? "Step 6: I-485 or consular processing" : `Step ${ROAD_STEP[g]}: ${g}`));
    expect(names).toEqual(["Your case", ...road, ...MENU_BESIDE, "Learn"]);
    expect(new Set(road.map((r) => r.match(/Step (\d)/)![1])).size).toBe(road.length);
    // One part open at a time; together they reach every page.
    expect(parts.filter((b) => b.getAttribute("aria-expanded") === "true")).toHaveLength(1);
    const seen = new Set<string>();
    for (const b of parts) {
      fireEvent.click(b);
      for (const a of wide.querySelectorAll<HTMLAnchorElement>("#menu-pages a[href]")) seen.add(a.getAttribute("href")!);
    }
    for (const s of SECTIONS.filter((x) => x.menu !== false)) expect(seen.has(s.href), s.href).toBe(true);
    for (const p of LEARN_PAGES) expect(seen.has(p.href), p.href).toBe(true);
    // One case search in the menu (Dec 9 2026): "Search every case". The decided PERM cases, a preset of it, are in
    // the PERM step's sidebar and rail.
    expect(seen.has("/case-search")).toBe(true);
    expect(seen.has("/perm-cases")).toBe(false);
    for (const p of [...DATA_MENU_FOOTER, ...MENU_EXTRA]) expect(wide.querySelector(`a[href="${p.href}"]`), p.href).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(container.querySelector("#site-menu")).toBeNull();
    // Escape hands focus back to the button that opened the menu, never to the page.
    expect(button).toHaveFocus();
  });

  it("marks the bar link for a page and the pages under it", () => {
    pathname.value = "/perm-queue/2026-04";
    render(<SiteHeader />);
    const main = screen.getByRole("navigation", { name: "Main" });
    expect(within(main).getByRole("link", { name: "PERM backlog" })).toHaveAttribute("aria-current", "page");
    expect(within(main).getByRole("link", { name: "Case status" })).not.toHaveAttribute("aria-current");
  });

  it("marks Menu as where you are on a data page the bar doesn't name", () => {
    pathname.value = "/tools/i140-trends";
    render(<SiteHeader />);
    expect(menuButton().className).toContain("border-primary-text");
    pathname.value = "/pwd-cases";
    render(<SiteHeader />);
    expect(document.querySelectorAll('header button[aria-controls="site-menu"]')[1]!.className).toContain("border-transparent");
  });

  it("opens the phone menu on one screen: the top tasks, the steps as tiles that open their pages, Sign in last", () => {
    pathname.value = "/tools/i140-trends";
    render(<SiteHeader />);
    fireEvent.click(menuButton());
    let sheet = screen.getByRole("navigation", { name: "Menu" });
    for (const name of ["Case status", "Wage requests", "PERM backlog", "USCIS and visas", "Employers", "For professionals", "Email preferences", "Sign in"]) {
      expect(within(sheet).getByRole("link", { name }), name).toBeTruthy();
    }
    const rows = within(sheet).getAllByRole("button").map((b) => (b.textContent ?? "").replace(/^\d\s*/, "").trim());
    const road = MENU_ROAD.filter((g) => g !== "Consular processing").map((g) => (g === "I-485" ? "Step 6: I-485 or consular processing" : `Step ${ROAD_STEP[g]}: ${g}`));
    expect(rows).toEqual(["Your case", ...road, "Beside the road", "Learn", "All data and calculators"]);
    // No page links beyond the top tasks until a step is opened: the menu fits a phone's screen. Sign in comes last.
    const links = within(sheet).getAllByRole("link");
    expect(links).toHaveLength(8);
    expect(links.at(-1)).toHaveTextContent("Sign in");
    const i140 = within(sheet).getByRole("button", { name: /I-140/ });
    expect(i140.className).toContain("border-primary");
    fireEvent.click(i140);
    sheet = screen.getByRole("navigation", { name: "Menu" });
    expect(within(sheet).getByRole("link", { name: /I-140 processing time/ })).toBeTruthy();
    const back = within(sheet).getByRole("button", { name: /Back to the menu/ });
    expect(back).toHaveFocus();
    fireEvent.click(back);
    const phone = () => screen.getByRole("navigation", { name: "Menu" });
    expect(within(phone()).getByRole("button", { name: /I-140/ })).toHaveFocus();
    // Beside the road opens every group's pages under its own name, three taps from home like each step's.
    fireEvent.click(within(phone()).getByRole("button", { name: "Beside the road" }));
    for (const g of MENU_BESIDE) expect(within(phone()).getByText(g), g).toBeTruthy();
    for (const x of SECTIONS.filter((x) => (MENU_BESIDE as readonly string[]).includes(x.group))) {
      expect(phone().querySelector(`a[href="${x.href}"]`), x.href).not.toBeNull();
    }
    fireEvent.click(within(phone()).getByRole("button", { name: /Back/ }));
    fireEvent.click(within(phone()).getByRole("button", { name: /I-485 or consular processing/ }));
    expect(within(phone()).getByText("Consular processing")).toBeTruthy();
  });

  // Every form's processing time sits under the I-140 group's own page of them all, yet belongs to its own step.
  it.each([
    ["/uscis-processing-times/i-485", "Step 6: I-485 or consular processing"],
    ["/uscis-processing-times/i-589", "Beside the road"],
    ["/uscis-processing-times/i-140", "Step 4: I-140"],
  ])("marks the one part of the menu that holds %s", (at, part) => {
    pathname.value = at;
    render(<SiteHeader />);
    fireEvent.click(menuButton());
    const sheet = screen.getByRole("navigation", { name: "Menu" });
    const marked = within(sheet).getAllByRole("button").filter((b) => b.className.includes("border-primary"));
    expect(marked.map((b) => b.textContent?.trim().replace(/^\d\s*/, ""))).toEqual([part]);
  });

  // Oct 26 2026: on /for-attorneys, two phone visitors tapped "For attorneys" in the menu three times each. The same
  // page changes no route, so the menu stayed open over it and the tap did nothing they could see.
  it("closes the menu when its link is the page already open, and marks that row", () => {
    pathname.value = "/for-attorneys";
    render(<SiteHeader />);
    const button = menuButton();
    fireEvent.click(button);
    const sheet = screen.getByRole("navigation", { name: "Menu" });
    const here = within(sheet).getByRole("link", { name: "For professionals" });
    expect(here).toHaveAttribute("aria-current", "page");
    fireEvent.click(here);
    expect(screen.queryByRole("navigation", { name: "Menu" })).toBeNull();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("dims the page behind the phone menu, and a tap on the dimmed page closes it", () => {
    pathname.value = "/";
    render(<SiteHeader />);
    const button = menuButton();
    fireEvent.click(button);
    const backdrop = screen.getByTestId("mobile-menu-backdrop");
    expect(backdrop).toHaveAttribute("aria-hidden", "true");
    expect(backdrop.className).toContain("bg-black/50");
    fireEvent.click(backdrop);
    expect(screen.queryByRole("navigation", { name: "Menu" })).toBeNull();
    expect(screen.queryByTestId("mobile-menu-backdrop")).toBeNull();
    expect(button).toHaveAttribute("aria-expanded", "false");
  });

  it("closes the menu when one of its links is tapped", () => {
    pathname.value = "/perm-employers";
    render(<SiteHeader />);
    const button = menuButton();
    fireEvent.click(button);
    const wide = screen.getByRole("navigation", { name: "Every page" });
    fireEvent.click(wide.querySelector('a[href="/sponsor-finder"]')!);
    expect(button).toHaveAttribute("aria-expanded", "false");
  });
});
