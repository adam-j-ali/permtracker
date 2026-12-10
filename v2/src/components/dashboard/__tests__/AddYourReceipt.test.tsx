import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

import { AddYourReceipt } from "../AddYourReceipt";

const useQuery = vi.fn();
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),
 useQuery: (...a: unknown[]) => useQuery(...a) }));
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

  it("is the part the waiting side's tour shows for adding a receipt or a PERM case", () => {
    useQuery.mockReturnValue({ verified: true, canWatch: true, email: "me@example.com", receipts: [], followed: [] });
    const { container } = render(<AddYourReceipt />);
    const target = container.querySelector("[data-tour='add-receipt']");
    expect(target).not.toBeNull();
    expect(target).toBe(container.querySelector("#add-receipt"));
  });

  // Found on the dev server (Dec 9 2026): a backend a release behind answers without `followed`, the read threw, and
  // the box the waiting side's tour points at vanished. It reads the list as the green card home does.
  it("still asks for the receipt when the answer comes from a backend a release behind, without its followed list", () => {
    useQuery.mockReturnValue({ verified: true, canWatch: true, email: "me@example.com", receipts: [] });
    render(<AddYourReceipt />);
    expect(screen.getByRole("heading", { name: "Add your USCIS receipt" })).toBeInTheDocument();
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
