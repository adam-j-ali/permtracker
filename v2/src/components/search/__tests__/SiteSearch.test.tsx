import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/funnelEvents", () => ({ trackPaletteOpened: vi.fn() }));
// The palette as it is while its code is on the way, then as it mounts: it shows what it was handed.
vi.mock("next/dynamic", () => ({
  default: () =>
    function Palette({ initialQuery }: { initialQuery?: string }) {
      return <output>{initialQuery}</output>;
    },
}));

import { SiteSearch } from "../SiteSearch";

describe("SiteSearch", () => {
  it("hands the palette what's typed in the header's box after the opening click", () => {
    render(<SiteSearch />);
    const box = screen.getByRole("searchbox");
    fireEvent.focus(box);
    for (const value of ["a", "ab", "abc"]) fireEvent.change(box, { target: { value } });
    expect(screen.getByRole("status").textContent).toBe("abc");
  });
});
