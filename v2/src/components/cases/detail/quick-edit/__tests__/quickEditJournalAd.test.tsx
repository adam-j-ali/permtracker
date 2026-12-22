// @vitest-environment jsdom
/** The quick edit on a case whose second ad is a professional journal's: named for what it is, any day after the wage determination. */
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));

import type { NextUpCaseData } from "../../next-up-section.utils";
import { QuickEditFields } from "../QuickEditFields";

const base = {
  _id: "x", caseStatus: "recruitment", progressStatus: "working", isProfessionalOccupation: true,
  pwdDeterminationDate: "2026-07-20", pwdExpirationDate: "2027-06-30", sundayAdFirstDate: "2026-09-13", sundayAdSecondDate: "2026-09-09",
} as unknown as NextUpCaseData;
const open = (c: NextUpCaseData) => render(<QuickEditFields actionName="Place Sunday ads" caseId={"x" as never} caseData={c} />);

describe("quick edit of the second ad", () => {
  it("names a professional journal ad and takes any day", () => {
    open({ ...base, sundayAdSecondInJournal: true });
    expect(screen.getByText("Professional journal ad")).toBeInTheDocument();
    expect(screen.queryByText("Second Sunday ad")).toBeNull();
    expect(screen.getByText(/^Any day after/)).toBeInTheDocument();
  });
  it("stays the second Sunday ad without the choice", () => {
    open(base);
    expect(screen.getByText("Second Sunday ad")).toBeInTheDocument();
    expect(screen.queryByText("Professional journal ad")).toBeNull();
  });
});
