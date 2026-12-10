import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { CountCasesAsk } from "../CountCasesAsk";

const useQuery = vi.fn();
const answer = vi.fn().mockResolvedValue(null);
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: (...a: unknown[]) => useQuery(...a),
  useMutation: () => answer,
}));
vi.mock("@convex/_generated/api", () => ({
  api: { users: { countCasesAsk: "users:countCasesAsk", answerCountCasesAsk: "users:answerCountCasesAsk" } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

afterEach(() => {
  useQuery.mockReset();
  answer.mockClear();
});

describe("CountCasesAsk", () => {
  it("shows nothing until the server says to ask", () => {
    useQuery.mockReturnValue(undefined);
    const { container } = render(<CountCasesAsk />);
    expect(container).toBeEmptyDOMElement();
    useQuery.mockReturnValue(false);
    const again = render(<CountCasesAsk />);
    expect(again.container).toBeEmptyDOMElement();
  });

  it("asks once, saying what's shared, what isn't, and the effect on a relative", () => {
    useQuery.mockReturnValue(true);
    render(<CountCasesAsk />);
    expect(screen.getByRole("heading", { name: /count your cases in the public wait times/i })).toBeInTheDocument();
    expect(screen.getByText(/never your case, name, employer or case number/i)).toBeInTheDocument();
    expect(screen.getByText(/a family-based case can hold a relative/i)).toBeInTheDocument();
    expect(screen.getByText(/a client.s case is the client.s/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /how it.s handled/i })).toHaveAttribute("href", "/privacy#counted-cases");
  });

  it("Yes and Not now each send the person's answer", async () => {
    useQuery.mockReturnValue(true);
    render(<CountCasesAsk />);
    fireEvent.click(screen.getByRole("button", { name: /yes, count my cases/i }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith({ yes: true }));
    fireEvent.click(screen.getByRole("button", { name: /not now/i }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith({ yes: false }));
  });
});
