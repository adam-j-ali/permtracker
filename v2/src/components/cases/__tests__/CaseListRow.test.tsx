// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import { CaseListRow } from "../CaseListRow";
import { cleanListColumns, toggleListColumn } from "../listColumns";
import type { CaseCardData } from "@convex/lib/caseListTypes";

function row(overrides?: Partial<CaseCardData>): CaseCardData {
  return {
    _id: "row-id" as any,
    employerName: "Acme Corp",
    positionTitle: "QA Engineer",
    caseStatus: "pwd",
    progressStatus: "working",
    isFavorite: false,
    isProfessionalOccupation: false,
    hasActiveRfi: false,
    hasActiveRfe: false,
    calendarSyncEnabled: false,
    dates: { created: Date.now(), updated: Date.now() },
    ...overrides,
  } as CaseCardData;
}

// The row's menu reads the app's mutations.
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));

describe("CaseListRow - a case without an employer", () => {
  it("is named 'Your case' rather than left blank", () => {
    renderWithProviders(<CaseListRow caseData={row({ employerName: "", beneficiaryIdentifier: "", positionTitle: "" })} />);
    expect(screen.getByRole("link", { name: "Your case" })).toBeInTheDocument();
  });
});

describe("CaseListRow", () => {
  it("shows an open case's progress chip", () => {
    renderWithProviders(<CaseListRow caseData={row()} />);
    expect(screen.getByText("Working on it")).toBeInTheDocument();
  });

  // Oct 30 2026: closed cases read "Working on it" and "Approved" in the list
  // while their cards said "Closed Jun 3, 2026: Recruitment window missed".
  it("says when and why a closed case closed, never its old progress chip", () => {
    renderWithProviders(
      <CaseListRow
        caseData={row({ caseStatus: "closed", closedAt: "2026-06-03", closedReason: "recruitment_window_missed" } as Partial<CaseCardData>)}
      />,
    );
    expect(screen.queryByText("Working on it")).not.toBeInTheDocument();
    expect(screen.getByText(/^Closed .*2026/)).toBeInTheDocument();
  });
});

// Dec 14 2026: the list showed no audit at all, and an open RFE only as "RFI/RFE" in a column a phone hides.
describe("CaseListRow - exceptions by the name", () => {
  it("flags an audit from DOL and an open RFE beside the name, and says neither twice", () => {
    renderWithProviders(
      <CaseListRow caseData={row({ liveStatus: "PENDING AUDIT RESPONSE", progressStatus: "rfi_rfe", hasActiveRfe: true })} />,
    );
    expect(screen.getByText("PENDING AUDIT RESPONSE")).toBeInTheDocument();
    expect(screen.getByText("RFE open")).toBeInTheDocument();
    expect(screen.queryByText("RFI/RFE")).not.toBeInTheDocument();
  });

  it("says nothing of a DOL status in its ordinary course", () => {
    renderWithProviders(<CaseListRow caseData={row({ liveStatus: "CERTIFIED" })} />);
    expect(screen.queryByText("CERTIFIED")).not.toBeInTheDocument();
  });

  it("keeps the flags out of the privacy mask, which covers the name alone", () => {
    renderWithProviders(<CaseListRow caseData={row({ hasActiveRfe: true })} />);
    expect(screen.getByText("RFE open").closest("[data-private]")).toBeNull();
  });
});

describe("CaseListRow - the privacy mask", () => {
  it("marks the case's name for the mask, never its progress", () => {
    renderWithProviders(<CaseListRow caseData={row()} />);
    expect(screen.getByRole("link", { name: "Acme Corp" }).closest("[data-private]")).not.toBeNull();
    expect(screen.getByText("Working on it").closest("[data-private]")).toBeNull();
  });
});

describe("CaseListRow - the dates a person picked", () => {
  const dates = { created: 1, updated: 1, recruitmentStart: "2026-09-01", recruitmentExpires: "2027-02-28" } as CaseCardData["dates"];

  it("shows none until they're picked", () => {
    renderWithProviders(<CaseListRow caseData={row({ dates })} />);
    expect(screen.queryByText("Recruitment began")).not.toBeInTheDocument();
  });

  it("shows each picked date the case has, and nothing for one it doesn't", () => {
    renderWithProviders(<CaseListRow caseData={row({ dates })} columns={["recruitmentStart", "recruitmentExpires", "etaWindowOpens"]} />);
    expect(screen.getByText("Recruitment began").parentElement).toHaveTextContent("Sep 1, 2026");
    expect(screen.getByText("Recruitment expires").parentElement).toHaveTextContent("Feb 28, 2027");
    expect(screen.queryByText(/window opens/)).not.toBeInTheDocument();
  });

  it("reads a saved pick safely, whatever storage holds", () => {
    expect(cleanListColumns(["etaWindowOpens", "gone", "recruitmentStart", "recruitmentStart"])).toEqual(["recruitmentStart", "etaWindowOpens"]);
    expect(cleanListColumns({ a: 1 })).toEqual([]);
    expect(toggleListColumn(["etaWindowOpens"], "etaWindowOpens")).toEqual([]);
  });
});
