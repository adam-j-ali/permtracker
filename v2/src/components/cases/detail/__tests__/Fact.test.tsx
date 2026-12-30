/** A value on a case manager's page is changed where it's shown, through the case's own save. */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { Fact, FactButtons } from "../Fact";
import { calculateI140FilingDeadline } from "@/lib/perm";

const update = vi.fn();
vi.mock("convex/react", () => ({ useMutation: () => update }));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const caseData = { _id: "case1", caseStatus: "eta9089", progressStatus: "filed", eta9089FilingDate: "2025-10-01" } as never;
const cert = (
  <Fact caseData={caseData} field="eta9089CertificationDate" label="Certification date">
    <div>-</div>
  </Fact>
);

describe("a fact on the case page", () => {
  beforeEach(() => void update.mockReset().mockResolvedValue(null));

  it("opens its box, says what else moves, saves both and gives the focus back", async () => {
    render(cert);
    fireEvent.click(screen.getByRole("button", { name: "Edit Certification date" }));
    const box = await screen.findByLabelText("Certification date");
    expect(box).toHaveFocus();
    fireEvent.change(box, { target: { value: "2026-06-15" } });
    expect(screen.getByRole("status")).toHaveTextContent("ETA 9089 Expiration Date will be");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ id: "case1", eta9089CertificationDate: "2026-06-15", eta9089ExpirationDate: calculateI140FilingDeadline("2026-06-15") }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Edit Certification date" })).toHaveFocus());
  });

  it("sends nothing the form would refuse, and says why", async () => {
    render(cert);
    fireEvent.click(screen.getByRole("button", { name: "Edit Certification date" }));
    fireEvent.change(await screen.findByLabelText("Certification date"), { target: { value: "2025-09-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(update).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).not.toBeEmptyDOMElement();
  });

  it("keeps the typed value when the save fails, and Escape leaves without saving", async () => {
    update.mockRejectedValue(new Error("Server Error"));
    render(<FactButtons caseData={caseData} facts={[{ field: "sundayAdNewspaper", label: "Newspaper", kind: "text" }]} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit Newspaper" }));
    fireEvent.change(await screen.findByLabelText("Newspaper"), { target: { value: "Daily Example" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("That didn't save."));
    expect(screen.getByLabelText("Newspaper")).toHaveValue("Daily Example");
    fireEvent.keyDown(screen.getByLabelText("Newspaper"), { key: "Escape" });
    expect(screen.getByRole("button", { name: "Edit Newspaper" })).toHaveFocus();
    expect(update).toHaveBeenCalledTimes(1);
  });
});
