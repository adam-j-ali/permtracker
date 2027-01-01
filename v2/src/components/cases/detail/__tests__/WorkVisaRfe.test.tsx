/** A person's own H-1B case adds, changes and removes the request for evidence on its petition where it's shown. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { PetitionRequests, WorkVisaRfe } from "../WorkVisaRfe";

const update = vi.fn();
let side: "waiting" | "managing" = "waiting";
vi.mock("convex/react", async (original) => ({ ...(await original<typeof import("convex/react")>()), useMutation: () => update, useQuery: () => undefined }));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({ useOnboardingOptional: () => ({ side }) }));

const H1B = { h1bFilingDate: "2026-02-02" };
const RFE = { id: "r1", form: "I-129", receivedDate: "2026-04-01", responseDueDate: "2026-06-24", createdAt: 1 };
const OTHER = { id: "p1", receivedDate: "2026-01-05", responseDueDate: "2026-03-30", createdAt: 1 };
const show = (caseData: object) => render(
    <>
      <WorkVisaRfe caseId="c1" kind="h1b" caseData={caseData} />
      <PetitionRequests caseId="c1" kind="h1b" caseData={caseData} />
    </>,
  );
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  side = "waiting";
  update.mockReset().mockResolvedValue(undefined);
});

describe("on the person's own case", () => {
  it("adds one a question at a time, the due day typed once and any other form's kept", async () => {
    show({ ...H1B, rfeEntries: [OTHER] });
    fireEvent.click(screen.getByRole("button", { name: "USCIS sent a request or a notice about the I-129" }));
    fireEvent.click(screen.getByText("A request for evidence"));
    type(/What day did the request come/, "2026-04-01");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    // April 1 plus 84 days and 3 for mail is Saturday, June 27, so Monday the 29th.
    expect(screen.getByText(/The day can't be later than June 29, 2026\./)).toBeInTheDocument();
    type(/When is the answer due/, "2026-06-24");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    const sent = update.mock.calls[0]![0];
    expect(sent.id).toBe("c1");
    expect(sent.rfeEntries).toEqual([OTHER, { id: expect.any(String), form: "I-129", receivedDate: "2026-04-01", responseDueDate: "2026-06-24", createdAt: expect.any(Number) }]);
  });

  it("questions a due day later than USCIS can give once, then keeps it", async () => {
    show({ ...H1B, rfeEntries: [RFE] });
    fireEvent.click(screen.getByRole("button", { name: /Answer due/ }));
    type(/When is the answer due/, "2026-07-24");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/USCIS can't give longer than June 29, 2026/)).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ id: "c1", rfeEntries: [{ ...RFE, responseDueDate: "2026-07-24" }] }));
  });

  it("removes one after asking, and leads to no case form", async () => {
    show({ ...H1B, rfeEntries: [RFE] });
    expect(screen.queryByRole("link")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove this request" }));
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ id: "c1", rfeEntries: [] }));
  });

  it("keeps an earlier one in sight and offers another once the newest is answered", () => {
    show({ ...H1B, rfeEntries: [{ ...RFE, id: "r0", receivedDate: "2026-02-20", responseDueDate: "2026-03-20", responseSubmittedDate: "2026-03-10" }, { ...RFE, responseSubmittedDate: "2026-05-01" }] });
    expect(screen.getByText("Earlier")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "USCIS sent a request or a notice about the I-129" })).toBeInTheDocument();
  });

  it("shows nothing before the petition is filed", () => {
    expect(show({}).container).toBeEmptyDOMElement();
  });
});

it("a case managed for a client still opens the case form's petition part", () => {
  side = "managing";
  show({ ...H1B, rfeEntries: [RFE] });
  expect(screen.getByRole("link", { name: "Edit the I-129 requests for evidence" })).toHaveAttribute("href", "/cases/c1/edit?field=h1bFilingDate");
});
