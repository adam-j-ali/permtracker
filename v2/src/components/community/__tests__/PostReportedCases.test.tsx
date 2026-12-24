import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PostReportedCase } from "@/lib/reportedCases";
import { PostReportedCases, postCaseCells } from "../PostReportedCases";

const ONE: PostReportedCase = {
  sources: ["reddit"], category: "EB-2", priorityDate: "2024-05-01", nvcComplete: "2025-02-03", scheduledDate: null,
  interviewDate: "2025-06-03", visaDate: null, outcome: "221g", maybeRepeats: 0,
};

describe("the cases people reported at a consulate", () => {
  it("prints a row a case, in its own dates, and says how a case without a visa day stands", () => {
    expect(postCaseCells(ONE)).toEqual(["EB-2", "May 1, 2024", "Feb 3, 2025", "Not given", "Jun 3, 2025", "Held, 221(g)", "Reddit"]);
    render(<PostReportedCases cases={[ONE, { ...ONE, interviewDate: null, category: null }]} builtAt={null} postName="Mumbai" />);
    expect(screen.getByRole("heading", { name: "Cases people reported here" })).toBeInTheDocument();
    expect(screen.getByText(/2 immigrant visa cases at Mumbai, reported by the people themselves\. 1 gave an interview day\./)).toBeInTheDocument();
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).queryAllByRole("link")).toHaveLength(0);
  });

  it("draws nothing for a consulate nobody has reported in public", () => {
    const { container } = render(<PostReportedCases cases={[]} builtAt={null} postName="Mumbai" />);
    expect(container).toBeEmptyDOMElement();
  });
});
