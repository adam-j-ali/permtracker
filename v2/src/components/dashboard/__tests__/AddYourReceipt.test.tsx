import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { AddYourReceipt } from "../AddYourReceipt";

const useQuery = vi.fn();
vi.mock("convex/react", () => ({ useQuery: (...a: unknown[]) => useQuery(...a) }));
vi.mock("@convex/_generated/api", () => ({ api: { caseReceipts: { mine: "caseReceipts:mine" } } }));
vi.mock("@/components/tools/UscisWatchForm", () => ({
  UscisWatchForm: ({ defaultEmail, source }: { defaultEmail?: string; source: string }) => (
    <form aria-label="Follow a receipt" data-email={defaultEmail} data-source={source} />
  ),
}));

afterEach(() => useQuery.mockReset());

describe("AddYourReceipt", () => {
  it("asks for the receipt with the account's address filled in, when the account has none", () => {
    useQuery.mockReturnValue({ verified: true, canWatch: true, email: "me@example.com", receipts: [], followed: [] });
    render(<AddYourReceipt />);
    expect(screen.getByRole("heading", { name: "Add your USCIS receipt" })).toBeInTheDocument();
    const form = screen.getByRole("form", { name: "Follow a receipt" });
    expect(form).toHaveAttribute("data-email", "me@example.com");
    expect(form).toHaveAttribute("data-source", "dashboard-own-case");
  });

  it("shows nothing while it loads", () => {
    useQuery.mockReturnValue(undefined);
    expect(render(<AddYourReceipt />).container).toBeEmptyDOMElement();
  });

  it("stays, shorter, once there's a receipt: the green card home's Add link lands on it (Dec 8 2026)", () => {
    useQuery.mockReturnValue({ verified: true, canWatch: true, email: "me@example.com", receipts: [], followed: [{ receipt: "IOE0000000001", watch: {} }] });
    const { container } = render(<AddYourReceipt />);
    expect(screen.getByRole("heading", { name: "Add another USCIS receipt" })).toBeInTheDocument();
    expect(container.querySelector("#add-receipt")).not.toBeNull();
    expect(screen.queryByText(/top of your I-797 notice/)).toBeNull();
  });
});
