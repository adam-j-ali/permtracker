// @vitest-environment jsdom
/** The quick edit on a case whose second ad is a professional journal's: named for what it is, any day after the wage determination. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const update = vi.hoisted(() => vi.fn());
vi.mock("convex/react", () => ({ useMutation: () => update }));

import type { NextUpCaseData } from "../../next-up-section.utils";
import { QuickEditFields } from "../QuickEditFields";

const base = {
  _id: "x", caseStatus: "recruitment", progressStatus: "working", isProfessionalOccupation: true,
  pwdDeterminationDate: "2026-07-20", pwdExpirationDate: "2027-06-30", sundayAdFirstDate: "2026-09-13", sundayAdSecondDate: "2026-09-09",
} as unknown as NextUpCaseData;
const open = (c: NextUpCaseData) => render(<QuickEditFields actionName="Place Sunday ads" caseId={"x" as never} caseData={c} />);

beforeEach(() => update.mockReset().mockResolvedValue(null));

describe("quick edit of the second ad", () => {
  // September 16 2026 is a Wednesday.
  const typeWednesday = (label: string) => {
    fireEvent.change(screen.getByLabelText(new RegExp(label)), { target: { value: "2026-09-16" } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));
  };
  it("saves a journal ad's weekday", async () => {
    open({ ...base, sundayAdSecondInJournal: true });
    typeWednesday("Professional journal ad");
    await waitFor(() => expect(update).toHaveBeenCalledWith(expect.objectContaining({ id: "x", sundayAdSecondDate: "2026-09-16" })));
  });
  it("still refuses a weekday for a second Sunday ad", () => {
    open(base);
    typeWednesday("Second Sunday ad");
    expect(update).not.toHaveBeenCalled();
  });
  it("names a professional journal ad and takes any day", () => {
    open({ ...base, sundayAdSecondInJournal: true });
    expect(screen.getByText("Professional journal ad")).toBeInTheDocument();
    expect(screen.queryByText("Second Sunday ad")).toBeNull();
    expect(screen.getByText(/^Any day after/)).toBeInTheDocument();
  });
  it("empties a date that others hang on, and what hung on it", () => {
    open(base);
    fireEvent.change(screen.getByLabelText(/First Sunday ad/), { target: { value: "" } });
    expect(screen.getByLabelText(/First Sunday ad/)).toHaveValue("");
    expect(screen.getByLabelText(/Second Sunday ad/)).toHaveValue("");
  });
  it("stays the second Sunday ad without the choice", () => {
    open(base);
    expect(screen.getByText("Second Sunday ad")).toBeInTheDocument();
    expect(screen.queryByText("Professional journal ad")).toBeNull();
  });
});
