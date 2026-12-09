import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("@/components/dashboard/AddToMyRoad", () => ({ AddToMyRoad: () => <p>add box</p> }));

import { MyCasesList } from "../MyCasesList";

describe("the waiting side's cases", () => {
  it("shows each road with the step it's at, its number and a way in, the person's own first", () => {
    render(
      <MyCasesList
        onShowAll={() => {}}
        cases={[
          { _id: "own", caseBasis: "employment", ebCategory: "EB-2", caseNumber: "G-100-26059-671463", pwdDeterminationDate: "2026-01-21" },
          { _id: "kid", householdRole: "child", caseBasis: "employment", ebCategory: "EB-2", i140ApprovalDate: "2026-05-01" },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Your cases" })).toBeInTheDocument();
    expect(screen.getByText("Your case")).toBeInTheDocument();
    expect(screen.getByText("Your child's case")).toBeInTheDocument();
    expect(screen.getByText("G-100-26059-671463")).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /Open the road/ }).map((a) => a.getAttribute("href"));
    expect(links).toEqual(["/cases/own", "/cases/kid"]);
    expect(screen.getByText("add box")).toBeInTheDocument();
  });
});
