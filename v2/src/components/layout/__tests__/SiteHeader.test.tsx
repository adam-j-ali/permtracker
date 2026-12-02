// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";

const pathname = vi.hoisted(() => ({ value: "/perm-employers" }));
vi.mock("next/navigation", () => ({ usePathname: () => pathname.value, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/search/SiteSearch", () => ({ SiteSearch: () => null }));

import SiteHeader from "../SiteHeader";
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

  it("draws the menu only while it's open: a closed header carries nine links at most", () => {
    pathname.value = "/";
    const { container } = render(<SiteHeader />);
    expect(container.querySelector("#site-menu")).toBeNull();
    // The logo, six top links, the email preferences gear and Sign in (Dec 2 2026); the open menu holds the rest.
    expect(container.querySelectorAll("header a[href]").length).toBeLessThanOrEqual(9);
  });

  it("opens every page in the road's order, the steps numbered, and closes with Escape", () => {
    pathname.value = "/";
    const { container } = render(<SiteHeader />);
    const button = menuButton();
    expect(button).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(button);
    expect(button).toHaveAttribute("aria-expanded", "true");
    const wide = screen.getByRole("navigation", { name: "Every page" });
    for (const s of SECTIONS) expect(wide.querySelector(`a[href="${s.href}"]`), s.href).not.toBeNull();
    for (const p of [...LEARN_PAGES, ...DATA_MENU_FOOTER, ...MENU_EXTRA]) expect(wide.querySelector(`a[href="${p.href}"]`), p.href).not.toBeNull();
    // The road's groups come in its order, each with its number; the groups beside it after them.
    const text = wide.textContent ?? "";
    const at = MENU_ROAD.map((g) => text.indexOf(`Step ${ROAD_STEP[g]}: ${g}`));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b));
    for (const g of MENU_BESIDE) expect(text.indexOf(g)).toBeGreaterThan(at.at(-1)!);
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
    pathname.value = "/tools/i140-calculator";
    render(<SiteHeader />);
    expect(menuButton().className).toContain("border-primary-text");
    pathname.value = "/pwd-cases";
    render(<SiteHeader />);
    expect(document.querySelectorAll('header button[aria-controls="site-menu"]')[1]!.className).toContain("border-transparent");
  });

  it("opens the phone menu as one sheet: the top tasks, then a fold per step, the step you're on open", () => {
    pathname.value = "/tools/i140-calculator";
    render(<SiteHeader />);
    fireEvent.click(menuButton());
    const sheet = screen.getByRole("navigation", { name: "Menu" });
    expect(within(sheet).getByRole("link", { name: "Case status" })).toHaveAttribute("href", "/perm-case-status");
    const folds = [...sheet.querySelectorAll("details")];
    const name = (d: HTMLDetailsElement) => (d.querySelector("summary")?.textContent ?? "").trim().replace(/^\d\s+/, "");
    expect(folds.map(name)).toEqual(["Your case", ...MENU_ROAD.map((g) => `Step ${ROAD_STEP[g]}: ${g}`), ...MENU_BESIDE, "Learn"]);
    expect(folds.filter((d) => d.open).map(name)).toEqual(["Step 4: I-140"]);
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
