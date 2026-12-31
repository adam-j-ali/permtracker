import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StartPlan } from "@/components/employers/StartPlan";
import type { ProcessingTimesSnapshot } from "@/lib/db/processingTimes";

/** A wage request filed in June 2026 and read on September 30 waited 3 to 4 months; 336 days is 11 months. */
const times = {
  pwdAsOf: "2026-09-30",
  pwdQueues: [{ program: "PERM", oewsReceiptDate: "2026-06" }],
  permAsOf: "2026-10-05",
  permAverageDays: [{ determination: "Analyst Review", calendarDays: 336 }],
  permQueues: [],
} as unknown as ProcessingTimesSnapshot;

describe("StartPlan", () => {
  it("adds the wage request, recruitment and DOL's average, and dates both figures", () => {
    render(<StartPlan times={times} />);
    expect(screen.getByText(/Start about 16 to 18 months before you need the PERM certified/)).toHaveTextContent(
      "September 30, 2026 (wage requests) and October 5, 2026 (PERM)",
    );
    expect(screen.getByText("DOL's wage request: 3 to 4 months")).toBeInTheDocument();
    expect(screen.getByText("DOL's average PERM wait: 11 months")).toBeInTheDocument();
  });

  it("isn't drawn when either DOL figure is missing", () => {
    for (const missing of [null, { ...times, pwdQueues: [] }, { ...times, permAverageDays: [] }]) {
      const { container, unmount } = render(<StartPlan times={missing} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });
});
