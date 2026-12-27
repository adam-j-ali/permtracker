// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetConsulateList } from "@/lib/search/consulateList";

import { SearchPalette } from "../SearchPalette";

/** Consulates in the site search (Batch 5, Nov 25 2026): typing a consulate's city finds its page. */

const CONSULATES = [
  { label: "Mumbai: immigrant visas", href: "/consular-posts/mumbai", keywords: "Mumbai consulate embassy" },
  { label: "Montreal: immigrant visas", href: "/consular-posts/montreal", keywords: "Montreal consulate embassy" },
  { label: "Monrovia: immigrant visas", href: "/consular-posts/monrovia", keywords: "Monrovia Liberia consulate embassy" },
  { label: "Ulaanbaatar: immigrant visas", href: "/consular-posts/ulaanbaatar", keywords: "Ulaanbaatar Mongolia consulate embassy" },
];
const noop = () => {};

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) =>
      String(url) === "/consulates.json"
        ? Promise.resolve(new Response(JSON.stringify(CONSULATES)))
        : new Promise<Response>(() => {}),
    ),
  );
});
afterEach(() => {
  resetConsulateList();
  vi.unstubAllGlobals();
});

describe("consulates in the site search", () => {
  it("finds a consulate's page by its city", async () => {
    const user = userEvent.setup();
    render(<SearchPalette open onOpenChange={noop} />);
    await user.type(screen.getByRole("combobox"), "mumbai");
    expect(await screen.findByRole("option", { name: "Mumbai: immigrant visas" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Montreal: immigrant visas" })).toBeNull();
  });

  it.each(["Mongolia", "Mongolia embassy"])("puts the country's own consulate first for %s, once", async (line) => {
    const user = userEvent.setup();
    render(<SearchPalette open onOpenChange={noop} />);
    await user.type(screen.getByRole("combobox"), line);
    await screen.findByRole("option", { name: "Ulaanbaatar: immigrant visas" });
    const names = screen.getAllByRole("option").map((o) => o.textContent);
    expect(names[0]).toBe("Ulaanbaatar: immigrant visas");
    expect(names.filter((n) => n?.includes("Ulaanbaatar"))).toHaveLength(1);
  });

  it("puts every consulate of a country with several first, one the list hasn't loaded included", async () => {
    const user = userEvent.setup();
    render(<SearchPalette open onOpenChange={noop} />);
    await user.type(screen.getByRole("combobox"), "US consulate India");
    await screen.findByRole("option", { name: "Mumbai: immigrant visas" });
    const first = screen.getAllByRole("option").slice(0, 5).map((o) => o.textContent).join(" | ");
    for (const city of ["Mumbai", "New Delhi", "Chennai", "Hyderabad", "Kolkata"]) expect(first).toContain(city);
  });

  it("lists no consulates before anything is typed", async () => {
    render(<SearchPalette open onOpenChange={noop} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("option", { name: /immigrant visas/ })).toBeNull();
  });
});
