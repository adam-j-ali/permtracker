/**
 * The embedded receipt box keeps the number to itself: it goes only to our page in a new tab, never into the frame's
 * address or the browser's storage.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/embed/uscis-receipt" }));
vi.mock("@/components/embed/EmbedRuntime", () => ({ EmbedRuntime: () => null }));
vi.mock("@/components/ui/refresh-when-stale", () => ({ RefreshWhenStale: () => null }));

const { default: Embed } = await import("../page");

describe("the USCIS receipt embed", () => {
  it("opens the answer in a new tab and keeps the typed number out of its address, storage and analytics", () => {
    const set = vi.spyOn(Storage.prototype, "setItem");
    const before = window.location.href;
    const { container } = render(<Embed />);
    const box = screen.getByRole("textbox", { name: "Your USCIS receipt number" });
    fireEvent.change(box, { target: { value: "IOE0000000001" } });
    const form = box.closest("form")!;
    expect(form.getAttribute("target")).toBe("_blank");
    expect(form.getAttribute("rel")).toBe("noopener");
    expect(form.getAttribute("action")).toBe("/uscis-case-status");
    expect(box.closest("[data-ph-no-capture]")).not.toBeNull();
    expect(window.location.href).toBe(before);
    expect(set).not.toHaveBeenCalled();
    expect(container.textContent).toContain("the day we saw it");
  });
});
