// @vitest-environment jsdom
/**
 * A receipt picked from the person's saved ones in the block search box is kept in this tab, so the block's list marks
 * its row, and the address opened carries the block alone.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/navigationProgress", () => ({ pushWithProgress: (_r: unknown, href: string) => push(href) }));
vi.mock("@/components/search/useOwnNumbers", async (actual) => ({
  ...(await actual<typeof import("@/components/search/useOwnNumbers")>()),
  useOwnNumbers: () => ({ cases: [], receipts: [{ number: "IOE0900000001", label: "" }] }),
}));

const { BlockSearch } = await import("../BlockSearch");

describe("a saved receipt picked in the block search", () => {
  beforeEach(() => sessionStorage.clear());

  it("is remembered for the block's list, and never put in the address", () => {
    render(<BlockSearch />);
    fireEvent.focus(screen.getByRole("textbox"));
    fireEvent.click(screen.getByRole("link", { name: /IOE0900000001/ }));
    expect(sessionStorage.getItem("your-receipt")).toBe("IOE0900000001");
    expect(push).toHaveBeenCalledWith("/uscis-receipt-blocks/IOE09000");
  });
});
