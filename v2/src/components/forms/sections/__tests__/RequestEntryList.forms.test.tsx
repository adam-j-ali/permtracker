import { useEffect } from "react";
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { useFormContext } from "react-hook-form";
import { CaseFormProvider } from "../../CaseFormContext";
import { RequestEntryList } from "../RequestEntryList";
import type { CaseFormData, RFEEntry } from "@/lib/forms/case-form-schema";
import type { RfeEntryForm } from "@/lib/perm";

// An RFE list holds one form's requests (rfeForms.ts): the I-140 section's the petition's, the green card section's the
// I-485's. Neither shows, edits or drops the other's entries.

const petition: RFEEntry = { id: "rfe-petition", receivedDate: "2024-03-01", responseDueDate: "2024-05-27", createdAt: 1 };
const adjustment: RFEEntry = { id: "rfe-adjustment", receivedDate: "2024-09-02", responseDueDate: "2024-11-28", createdAt: 2, form: "I-485" };

/** The form's whole rfeEntries, as the save would send them. */
const probe: { read: () => RFEEntry[] } = { read: () => [] };
const read = () => probe.read();
function Probe() {
  const { getValues } = useFormContext<CaseFormData>();
  useEffect(() => {
    probe.read = () => getValues("rfeEntries");
  }, [getValues]);
  return null;
}

const renderList = (form: RfeEntryForm, rfeEntries: RFEEntry[]) =>
  render(
    <CaseFormProvider mode="edit" initialData={{ i140FilingDate: "2024-01-02", i485FilingDate: "2024-08-01", rfeEntries }}>
      <RequestEntryList kind="rfe" form={form} />
      <Probe />
    </CaseFormProvider>,
  );

describe("an RFE list for one form", () => {
  it("shows its own request only, and removing it keeps the other form's", () => {
    renderList("I-485", [petition, adjustment]);
    expect(screen.getAllByTestId("rfe-entry")).toHaveLength(1);
    expect(screen.getByLabelText("Received date")).toHaveValue("2024-09-02");

    fireEvent.click(screen.getByRole("button", { name: "Remove I-485 RFE" }));
    expect(read().map((e) => e.id)).toEqual(["rfe-petition"]);
  });

  it("writes an edit to its own entry, never the other form's", () => {
    renderList("I-140", [adjustment, petition]);
    fireEvent.change(screen.getByLabelText("Received date"), { target: { value: "2024-03-04" } });
    const [i485, i140] = read();
    expect(i140?.receivedDate).toBe("2024-03-04");
    expect(i485).toEqual(adjustment);
  });

  it("keeps the other list's edits on their entry after one list removes an entry before it", () => {
    render(
      <CaseFormProvider mode="edit" initialData={{ i140FilingDate: "2024-01-02", i485FilingDate: "2024-08-01", rfeEntries: [adjustment, petition] }}>
        <RequestEntryList kind="rfe" form="I-140" />
        <RequestEntryList kind="rfe" form="I-485" />
        <Probe />
      </CaseFormProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove I-485 RFE" }));
    fireEvent.change(screen.getByLabelText("Received date"), { target: { value: "2024-03-04" } });
    expect(read()).toEqual([{ ...petition, receivedDate: "2024-03-04" }]);
  });

  it("adds an entry naming the I-485 in the I-485 list, and one naming no form in the I-140 list", () => {
    const { unmount } = renderList("I-485", [petition]);
    // The I-140's open request doesn't hold up the I-485's: one open request per form.
    fireEvent.click(screen.getByRole("button", { name: "Add I-485 RFE or notice" }));
    expect(read()[0]).toEqual(petition);
    expect(read()[1]?.form).toBe("I-485");
    unmount();

    renderList("I-140", [adjustment]);
    fireEvent.click(screen.getByRole("button", { name: "Add RFE or notice" }));
    expect(read()[0]).toEqual(adjustment);
    expect(read()[1]).not.toHaveProperty("form");
  });

  it("one its form's decision ended isn't active, and doesn't hold up the next", () => {
    const { unmount } = renderList("I-485", [adjustment]);
    expect(screen.getByTestId("rfe-entry")).toHaveTextContent("Active I-485 RFE");
    expect(screen.getByRole("button", { name: "Add I-485 RFE or notice" })).toBeDisabled();
    unmount();
    render(
      <CaseFormProvider mode="edit" initialData={{ i485FilingDate: "2024-08-01", i485ApprovalDate: "2024-10-01", rfeEntries: [adjustment] }}>
        <RequestEntryList kind="rfe" form="I-485" />
      </CaseFormProvider>,
    );
    expect(screen.getByTestId("rfe-entry")).not.toHaveTextContent("Active");
    expect(screen.getByRole("button", { name: "Add I-485 RFE or notice" })).toBeEnabled();
  });
});
