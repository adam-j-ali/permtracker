import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";

const rows = vi.hoisted(() => ({ real: false }));
vi.mock("@/components/share/ShareMyCasesButton", async () => {
  const { caseCards } = await vi.importActual<typeof import("@/lib/myCase/caseCards")>("@/lib/myCase/caseCards");
  return { useCaseCards: (cases: never[], today: string) => (rows.real ? caseCards(cases, today) : []), ShareMyCasesButton: () => <button type="button">Share my cases</button> };
});
const windows = vi.hoisted(() => ({ value: null as null | { step: string; from: string; to: string; source: string } }));
vi.mock("../useRoadWindow", () => ({ useRoadWindow: (_c: unknown, enabled = true) => (enabled ? windows.value : null) }));

import { MyCasesList } from "../MyCasesList";

const TODAY = "2026-12-13";

describe("the waiting side's cases", () => {
  it("shows each road with the step it's at, its number and buttons to open and edit it, the person's own first", () => {
    render(
      <MyCasesList
        today={TODAY}
        onShowAll={() => {}}
        cases={[
          { _id: "own", caseBasis: "employment", ebCategory: "EB-2", caseNumber: "G-100-26059-671463", pwdDeterminationDate: "2026-01-21" },
          { _id: "kid", householdRole: "child", caseBasis: "employment", ebCategory: "EB-2", i140ApprovalDate: "2026-05-01" },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Your cases" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your case" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your child's case" })).toBeInTheDocument();
    expect(screen.getByText("G-100-26059-671463")).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: /^Open your/ }).map((a) => [a.textContent?.trim(), a.getAttribute("href")]);
    expect(links).toEqual([
      ["Open your case", "/cases/own"],
      ["Open your child's case", "/cases/kid"],
    ]);
    const edits = screen.getAllByRole("link", { name: /^Edit your/ }).map((a) => a.getAttribute("href"));
    expect(edits).toEqual(["/cases/own?edit=1", "/cases/kid?edit=1"]);
    expect(screen.getByRole("link", { name: "Add a case" })).toHaveAttribute("href", "/cases/new");
  });

  it("answers where a road is and how long it's been there, and what's dated around it", () => {
    windows.value = { step: "i485", from: "2027-03-20", to: "2028-06-03", source: "posted", basis: "posted", postedOn: "2026-12-09" };
    render(
      <MyCasesList
        today={TODAY}
        onShowAll={() => {}}
        cases={[
          {
            _id: "own",
            caseStatus: "i485",
            caseBasis: "employment",
            ebCategory: "EB-2",
            greenCardPath: "adjustment",
            employerName: "Northwind Labs",
            i140ApprovalDate: "2026-01-14",
            i485FilingDate: "2026-06-03",
            i485ReceiptNumber: "EAC3512345678",
            eadApprovalDate: "2026-10-02",
            i485InterviewDate: "2027-01-21",
          },
        ]}
      />,
    );
    windows.value = null;
    const card = screen.getByRole("article", { name: "Your case" });
    expect(card.querySelector("p.font-heading")?.textContent).toBe("I-485");
    expect(card.textContent).toMatch(/193 days ago: I-485 filed\s*Jun 3, 2026\./);
    const fact = (term: string) => [...card.querySelectorAll("dt")].find((d) => d.textContent === term)?.closest("div")?.textContent;
    // When the step should end, in the home's words, with the days, where they're from and what kind of day they are.
    expect(card.textContent).toMatch(/I-485 decision, likely\s*March 2027 to June 2028/);
    expect(card.textContent).toMatch(/Mar 20, 2027 to Jun 3, 2028/);
    expect(card.textContent).toContain("USCIS's posted time (as of Dec 9, 2026): a time for most cases, not a set day");
    expect(fact("Coming up")).toMatch(/Interview.*Jan 21, 2027, in 39 days/);
    expect(fact("Latest")).toMatch(/Work permit approved.*Oct 2, 2026/);
    expect(fact("Next step")).toMatch(/Green card/);
    expect(fact("I-485 receipt number")).toMatch(/EAC3512345678/);
    // The employer reads as a name, never in the numbers' mono face, and both stay under the privacy mask.
    expect(within(card).getByText("Northwind Labs")).toHaveAttribute("data-private");
    expect(within(card).getByText("Northwind Labs").className).not.toMatch(/font-mono/);
    expect(within(card).getByText("EAC3512345678")).toHaveAttribute("data-private");
    // The road drawn under it marks the person's own step.
    const road = within(card).getByRole("list", { name: "Your case, step by step" });
    expect(within(road).getByText("I-485").closest("li")).toHaveAttribute("aria-current", "step");
  });

  it("keeps lime and \"You're here\" for the person's own road; a family member's says only what's its own", () => {
    const base = { caseStatus: "i140", caseBasis: "employment", ebCategory: "EB-2", i140FilingDate: "2026-08-28", i140ApprovalDate: "2026-09-11" };
    render(<MyCasesList today={TODAY} onShowAll={() => {}} cases={[{ _id: "own", ...base }, { _id: "sp", householdRole: "spouse", ...base }]} />);
    expect(screen.getAllByText("You're here")).toHaveLength(1);
    const spouse = screen.getByRole("article", { name: "Your spouse's case" });
    expect(within(spouse).queryByText("Next step")).toBeNull();
    expect(spouse.className).not.toMatch(/object-mine/);
    expect(within(spouse).getByRole("list", { name: "Your spouse's case, step by step" }).textContent).toMatch(/where it is now/);
    expect(within(spouse).getByRole("list").textContent).not.toMatch(/where you are/);
    expect(screen.getByRole("article", { name: "Your case" }).className).toMatch(/object-mine/);
  });

  it("says an estimate only under the step it's for", () => {
    windows.value = { step: "perm", from: "2027-01-11", to: "2027-04-19", source: "estimate" };
    render(
      <MyCasesList
        today={TODAY}
        onShowAll={() => {}}
        cases={[{ _id: "own", caseStatus: "i140", caseBasis: "employment", ebCategory: "EB-2", i140FilingDate: "2026-08-28" }]}
      />,
    );
    windows.value = null;
    expect(document.body.textContent).not.toMatch(/likely/i);
  });

  it("says on a form's row when it's likely decided, the cards after under their own heading", () => {
    rows.real = true;
    windows.value = { step: "i485", from: "2026-07-09", to: "2026-11-09", source: "reported" };
    try {
      render(
        <MyCasesList
          today={TODAY}
          onShowAll={() => {}}
          cases={[{ _id: "own", caseStatus: "i485", caseBasis: "employment", ebCategory: "EB-2", greenCardPath: "adjustment", i140ApprovalDate: "2026-01-14", i485FilingDate: "2026-03-02", eadFilingDate: "2026-03-02" }]}
        />,
      );
      const list = within(screen.getByRole("region", { name: "At a glance" })).getAllByRole("listitem");
      expect(list[0]).toHaveTextContent("I-485");
      expect(list[0]).toHaveTextContent("Was likely by Nov 9, 2026 Later than expected");
      expect(list[1]).toHaveTextContent("I-765");
      expect(list[1]).not.toHaveTextContent("Later than expected");
      expect(screen.getByRole("heading", { level: 2, name: "Each case, step by step" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 3, name: "Your case" })).toBeInTheDocument();
    } finally {
      rows.real = false;
      windows.value = null;
    }
  });

  it("names each road's kind when the person keeps two of their own", () => {
    render(
      <MyCasesList
        today={TODAY}
        onShowAll={() => {}}
        cases={[
          { _id: "job", caseStatus: "i140", caseBasis: "employment", ebCategory: "EB-2", i140FilingDate: "2026-08-28" },
          { _id: "fam", caseStatus: "i130", caseBasis: "family", i130FilingDate: "2026-02-01" },
        ]}
      />,
    );
    // Each card is headed by its road's kind, never two cards both called "Your case".
    expect(screen.getByRole("heading", { name: "Your green card through a job" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Your green card through family" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Your case" })).toBeNull();
  });

  it("names the green card road by its kind beside the person's own H-1B, and a sample never counts as a second case", () => {
    const road = { _id: "own", caseBasis: "employment", ebCategory: "EB-2", pwdDeterminationDate: "2026-01-21" };
    const { unmount } = render(<MyCasesList today={TODAY} onShowAll={() => {}} cases={[road, { _id: "visa", ownVisa: true, caseType: "h1b" }]} />);
    expect(screen.getByRole("heading", { level: 2, name: "Your green card through a job" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your H-1B" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Your case" })).toBeNull();
    unmount();
    render(<MyCasesList today={TODAY} onShowAll={() => {}} cases={[road, { ...road, _id: "s", isSample: true }]} />);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toContain("Your case");
  });
});
