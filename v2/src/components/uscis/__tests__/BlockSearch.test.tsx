// @vitest-environment jsdom
/**
 * A receipt picked from the person's saved ones in the block search box is held in the page's memory, so the block's list
 * marks its row; the browser's storage stays empty and the address opened carries the block alone.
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
const { rememberedReceipt, rememberReceipt } = await import("@/lib/yourReceipt");

describe("a saved receipt picked in the block search", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    rememberReceipt("");
  });

  it("is remembered for the block's list, and never put in the address", () => {
    render(<BlockSearch />);
    fireEvent.focus(screen.getByRole("textbox"));
    fireEvent.click(screen.getByRole("link", { name: /IOE0900000001/ }));
    expect(rememberedReceipt()).toBe("IOE0900000001");
    expect(sessionStorage.length).toBe(0);
    expect(localStorage.length).toBe(0);
    expect(push).toHaveBeenCalledWith("/uscis-receipt-blocks/IOE09000");
  });
});
