/**
 * Quick Stats draws each real figure on its first paint, never a 0 stand-in.
 *
 * An earlier count-up reset to 0 when the case data arrived after its observer
 * had disconnected, so a live case could read "0 days left" on a wage
 * determination good for another nine months (Sep 28 2026).
 */
import { describe, it, expect } from "vitest";
import { screen } from "@testing-library/react";
import { addDays, format } from "date-fns";
import { renderWithProviders } from "../../../../../test-utils/render-utils";
import { QuickStatsPanel } from "../QuickStatsPanel";
import type { CaseDetailData } from "../case-detail-types";

const iso = (d: Date) => format(d, "yyyy-MM-dd");

describe("QuickStatsPanel", () => {
  it("shows the days left on the wage determination, not 0", () => {
    const caseData = {
      _id: "case-1",
      createdAt: addDays(new Date(), -40).getTime(),
      pwdFilingDate: iso(addDays(new Date(), -120)),
      pwdDeterminationDate: iso(addDays(new Date(), -45)),
      pwdExpirationDate: iso(addDays(new Date(), 200)),
    } as unknown as CaseDetailData;

    const { container } = renderWithProviders(<QuickStatsPanel caseData={caseData} />);

    const values = [...container.querySelectorAll(".stat-val")].map((el) => Number(el.textContent));
    // PWD expiry (199 or 200 depending on the hour) and days since the PWD
    // was filed (120), not days since the case was added here (40).
    expect(values[0]).toBeGreaterThanOrEqual(199);
    expect(values[1]).toBe(120);
    expect(screen.getByText("PWD expires")).toBeInTheDocument();
    expect(screen.getByText("days since PWD filed")).toBeInTheDocument();
  });

  it("counts a PERM case brought here at its I-140 from the petition, never a dash for a wage request it never had", () => {
    const caseData = { _id: "c", createdAt: Date.now(), caseStatus: "consular", i140FilingDate: "2025-12-01", i140ApprovalDate: "2026-09-18" } as unknown as CaseDetailData;
    const { container } = renderWithProviders(<QuickStatsPanel caseData={caseData} />);
    expect(Number(container.querySelector(".stat-val")!.textContent)).toBe(291);
    expect(screen.getByText("I-140 filed")).toBeInTheDocument();
    expect(screen.getByText("days since the I-140 was filed")).toBeInTheDocument();
    expect(screen.queryByText("PWD expires")).toBeNull();
  });

  it("stops a filing's count at its decision", () => {
    const at = (extra: object) => {
      const { container, unmount } = renderWithProviders(
        <QuickStatsPanel caseData={{ _id: "c", createdAt: Date.now(), pwdFilingDate: "2024-01-01", pwdDeterminationDate: "2024-06-01", eta9089FilingDate: "2025-01-01", ...extra } as unknown as CaseDetailData} />,
      );
      const first = Number(container.querySelector(".stat-val")!.textContent);
      unmount();
      return first;
    };
    expect(at({ eta9089CertificationDate: "2025-04-11" })).toBe(100);
    expect(at({ eta9089DenialDate: "2025-04-11" })).toBe(100);
    expect(at({ eta9089DenialDate: "2025-04-11", eta9089ReconsiderationDate: "2025-04-20" })).toBeGreaterThan(400);
  });

  // Dec 14 2026: once recruitment began inside the PWD's validity, the central deadline list drops the expiry, and
  // the panel fell back to 0: "0 days left" on a determination good for another 200 days, in the warning colour.
  it("still counts the PWD's days left once recruitment began inside it, never 0", () => {
    const caseData = {
      _id: "case-2",
      createdAt: addDays(new Date(), -200).getTime(),
      pwdFilingDate: iso(addDays(new Date(), -300)),
      pwdDeterminationDate: iso(addDays(new Date(), -180)),
      pwdExpirationDate: iso(addDays(new Date(), 200)),
      jobOrderStartDate: iso(addDays(new Date(), -160)),
      jobOrderEndDate: iso(addDays(new Date(), -130)),
      sundayAdFirstDate: iso(addDays(new Date(), -155)),
      sundayAdSecondDate: iso(addDays(new Date(), -148)),
      noticeOfFilingStartDate: iso(addDays(new Date(), -159)),
      noticeOfFilingEndDate: iso(addDays(new Date(), -145)),
      isProfessionalOccupation: false,
    } as unknown as CaseDetailData;

    const { container } = renderWithProviders(<QuickStatsPanel caseData={caseData} />);

    const first = container.querySelector(".stat-val");
    expect(Number(first?.textContent)).toBeGreaterThanOrEqual(199);
    expect(screen.getByText("PWD expires")).toBeInTheDocument();
  });
});
