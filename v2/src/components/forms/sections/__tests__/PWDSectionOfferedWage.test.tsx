import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { InCaseForm } from "../../../../../test-utils/form-section";
import { PWDSection } from "../PWDSection";

vi.mock("@/components/forms/DolNumberFinder", () => ({ DolNumberFinder: () => null }));

describe("the offered wage's box", () => {
  it("shows only once a case may keep it, and says when the offer is under the prevailing wage", () => {
    const { rerender } = render(<InCaseForm values={{ pwdWageAmount: 120000 }}><PWDSection /></InCaseForm>);
    expect(screen.queryByLabelText(/offered wage/i)).toBeNull();
    rerender(<InCaseForm values={{ pwdWageAmount: 120000, offeredWageAmount: 115000 }}><PWDSection offeredWageOpen /></InCaseForm>);
    expect(screen.getByLabelText(/offered wage/i)).toHaveValue(115000);
    expect(screen.getByRole("status")).toHaveTextContent("$5,000 a year under the prevailing wage.");
  });
});
