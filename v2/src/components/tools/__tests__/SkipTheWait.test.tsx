// @vitest-environment jsdom
/** The "skip the wait?" door: where a wait shows, a way into the green card quiz, counted by the page it came from. */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));

const { SkipTheWait } = await import("../SkipTheWait");

describe("SkipTheWait", () => {
  it("opens the quiz with the page it came from, and counts the open", () => {
    render(<SkipTheWait from="perm" wait="about 16 months" />);
    expect(screen.getByRole("heading", { name: /skip the perm wait/i })).toBeTruthy();
    expect(document.body.textContent).toContain("PERM is taking about 16 months now.");
    const link = screen.getByRole("link", { name: /see which green card fits/i });
    expect(link.getAttribute("href")).toBe("/tools/which-green-card?from=perm");
    fireEvent.click(link);
    expect(capture).toHaveBeenCalledWith("skip_wait_open", { from: "perm" });
  });

  it("says the bulletin's own reason on the bulletin, with no wait figure", () => {
    render(<SkipTheWait from="bulletin" />);
    expect(screen.getByRole("heading", { name: /waiting for your date/i })).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/tools/which-green-card?from=bulletin");
  });
});
