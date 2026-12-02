// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const at = vi.hoisted(() => ({ path: "/pwd-cases" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  usePathname: () => at.path,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { SectionMenu } from "../SectionMenu";
import { GROUPS, SECTIONS } from "@/lib/siteMap";

/**
 * A data page's step under the trail (U1, Dec 1 2026), in place of the 82-link rail: the step's number and name, and
 * the step's few pages, the open one marked.
 */
describe("the section menu", () => {
  it("names the step with its number on the road, and lists only its pages, the open one marked", () => {
    at.path = "/pwd-cases";
    render(<SectionMenu />);
    const nav = screen.getByRole("navigation", { name: "Wage request: this step's pages" });
    expect(nav).toHaveTextContent(/^1\s*Wage request, step 1 of 7/);
    const links = within(nav).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(SECTIONS.filter((s) => s.group === "Wage request").map((s) => s.href));
    expect(within(nav).getByRole("link", { name: "Wage requests" })).toHaveAttribute("aria-current", "page");
    // A calculator says so to a screen reader, and carries the calculator mark.
    expect(within(nav).getByRole("link", { name: /^Wage request wait\s*\(calculator\)$/ })).not.toHaveAttribute("aria-current");
  });

  it("lists the data pages before the calculators", () => {
    at.path = "/tools/i140-calculator";
    render(<SectionMenu />);
    const hrefs = within(screen.getByRole("navigation")).getAllByRole("link").map((a) => a.getAttribute("href")!);
    const tool = new Set(SECTIONS.filter((s) => s.tool).map((s) => s.href));
    const firstTool = hrefs.findIndex((h) => tool.has(h));
    expect(firstTool).toBeGreaterThan(0);
    expect(hrefs.slice(firstTool).every((h) => tool.has(h))).toBe(true);
  });

  it("marks the page a detail page sits under, without calling it the page open", () => {
    at.path = "/perm-employers/adobe-inc";
    render(<SectionMenu />);
    const parent = screen.getByRole("link", { name: "Employers" });
    expect(parent).not.toHaveAttribute("aria-current");
    expect(parent).toHaveAttribute("data-open");
    expect(parent.className).toContain("border-primary-text");
  });

  it("gives no number to a group beside the road", () => {
    at.path = "/perm-employers";
    render(<SectionMenu />);
    expect(screen.getByRole("navigation")).not.toHaveTextContent(/step \d of/);
  });

  it("shows nothing off the data pages, on the Data hub, and for a calculator with no step", () => {
    for (const p of ["/", "/faq", "/tools", "/tools/not-a-real-calculator"]) {
      at.path = p;
      const { container, unmount } = render(<SectionMenu />);
      expect(container.innerHTML, p).toBe("");
      unmount();
    }
  });

  it("stays short on every step: ten pages at most", () => {
    for (const g of GROUPS) expect(SECTIONS.filter((s) => s.group === g).length, g).toBeLessThanOrEqual(10);
  });
});
