import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const shared = vi.hoisted(() => ({ items: [] as { title: string }[] }));
vi.mock("@/components/cases/shared/SharedWithYouList", () => ({
  useSharedCases: () => shared.items,
  SharedWithYouView: ({ items }: { items: { title: string }[] }) => items.map((i) => <p key={i.title}>{i.title}</p>),
}));

import { NewUserEmptyState } from "../CasesEmptyStates";

describe("NewUserEmptyState", () => {
  beforeEach(() => {
    shared.items = [];
  });

  it("offers the import beside adding a case, so cases kept in a spreadsheet come in on day one", () => {
    const onImport = vi.fn();
    render(<NewUserEmptyState onAddCase={() => {}} isAddingCase={false} onImport={onImport} />);
    fireEvent.click(screen.getByRole("button", { name: "Import cases" }));
    expect(onImport).toHaveBeenCalled();
    expect(screen.getAllByRole("button", { name: /Add (case|your first case)/ }).length).toBeGreaterThan(0);
  });

  it("never says there are no cases beside one a law firm shares", () => {
    shared.items = [{ title: "Ashgrove Partners" }];
    render(<NewUserEmptyState onAddCase={() => {}} isAddingCase={false} />);
    expect(screen.getByText("Ashgrove Partners")).toBeInTheDocument();
    expect(screen.queryByText("No cases yet")).not.toBeInTheDocument();
  });
});
