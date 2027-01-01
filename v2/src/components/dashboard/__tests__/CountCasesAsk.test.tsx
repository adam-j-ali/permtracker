import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { PUBLIC_FIGURES_VERSION } from "@convex/lib/policyConsent";
import { CountCasesAsk } from "../CountCasesAsk";

const useQuery = vi.fn();
const answer = vi.fn().mockResolvedValue(null);
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: (...a: unknown[]) => useQuery(...a),
  useMutation: () => answer,
}));
vi.mock("@convex/_generated/api", () => ({
  api: { users: { caseCounting: "users:caseCounting", countCasesAsk: "users:countCasesAsk", answerCountCasesAsk: "users:answerCountCasesAsk" } },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

afterEach(() => {
  useQuery.mockReset();
  answer.mockClear();
});

/** The server's two answers: whether every fact counts yet, and whether to ask. */
const server = (ask: boolean | undefined, facts = true) =>
  useQuery.mockImplementation((q: string) => (q === "users:caseCounting" ? { on: false, facts } : ask));

describe("CountCasesAsk", () => {
  it("shows nothing until the server says to ask", () => {
    server(undefined);
    const { container } = render(<CountCasesAsk />);
    expect(container).toBeEmptyDOMElement();
    server(false);
    const again = render(<CountCasesAsk />);
    expect(again.container).toBeEmptyDOMElement();
  });

  it("shows nothing while the policy naming the facts isn't live", () => {
    server(true, false);
    expect(render(<CountCasesAsk />).container).toBeEmptyDOMElement();
  });

  it("asks once, in the words the policy was approved with", () => {
    server(true);
    render(<CountCasesAsk />);
    expect(screen.getByRole("heading", { name: "Count your cases in the wait times?" })).toBeInTheDocument();
    expect(
      screen.getByText(/Your steps, dates, country and office make our wait times more accurate for people like you\. Never a name, employer or case number\. You can switch this off in Settings\./),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "What counts" })).toHaveAttribute("href", "/privacy#counted-cases");
  });

  it("Yes and No thanks each send the person's answer", async () => {
    server(true);
    render(<CountCasesAsk />);
    fireEvent.click(screen.getByRole("button", { name: /count them/i }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith({ yes: true, version: PUBLIC_FIGURES_VERSION }));
    fireEvent.click(screen.getByRole("button", { name: /no thanks/i }));
    await waitFor(() => expect(answer).toHaveBeenCalledWith({ yes: false, version: PUBLIC_FIGURES_VERSION }));
  });
});
