import { getFunctionName } from "convex/server";
import { act, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { api } from "@convex/_generated/api";
import type { Doc, Id } from "@convex/_generated/dataModel";
import { createAuthenticatedContext, createTestContext } from "../../../../test-utils/convex";
import { renderWithProviders } from "../../../../test-utils/render-utils";
import { CaseForm } from "../CaseForm";

/**
 * The edit form saves over the real `cases.update`, on a case that changed after the form opened (a second tab, the
 * extension, the assistant, a status update). What the person didn't touch must stay as the case now holds it.
 */
const server = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("convex/react", () => {
  const none = vi.fn();
  return {
    useMutation: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "cases:update" ? server.update : none),
    useQuery: () => undefined,
  };
});
const said = vi.hoisted(() => [] as string[]);
vi.mock("@/lib/toast", async (original) => {
  const say = (m: string) => void said.push(m);
  return { ...(await original<typeof import("@/lib/toast")>()), toast: { success: say, info: say, error: say, warning: say } };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => "/cases/x/edit" }));

type Row = Record<string, unknown>;
const BASE = { employerName: "Acme Corp", beneficiaryIdentifier: "J.D.", positionTitle: "Engineer" };
const FILED = {
  pwdFilingDate: "2025-01-06",
  pwdDeterminationDate: "2025-06-02",
  sundayAdFirstDate: "2025-07-06",
  sundayAdSecondDate: "2025-07-13",
  jobOrderStartDate: "2025-07-01",
  jobOrderEndDate: "2025-08-04",
  noticeOfFilingStartDate: "2025-07-01",
  noticeOfFilingEndDate: "2025-07-18",
  eta9089FilingDate: "2025-10-01",
};
const RFI = { id: "rfi-1", title: "Ads", receivedDate: "2025-11-03", responseDueDate: "2025-12-03", createdAt: 1 };
const NOTE = { id: "note-1", content: "Called the employer", createdAt: 1, status: "pending" as const };

async function opened(fields: Row) {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t);
  const id = (await user.mutation(api.cases.create, { ...BASE, ...fields } as never)) as Id<"cases">;
  const read = async () => (await user.query(api.cases.get, { id })) as unknown as Row & Doc<"cases">;
  server.update.mockImplementation((args: Row) => user.mutation(api.cases.update, args as never));
  const elsewhere = (args: Row) => user.mutation(api.cases.update, { id, ...args } as never);
  const asForm = (doc: Row) => ({ ...doc, recruitmentApplicantsCount: Number(doc.recruitmentApplicantsCount ?? 0) });
  const onSuccess = vi.fn();
  const el = (doc: Row) => <CaseForm mode="edit" caseId={id} initialData={asForm(doc) as never} onSuccess={onSuccess} onCancel={vi.fn()} />;
  const view = renderWithProviders(el(await read()));
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  const type = (name: string, value: string) => {
    const box = view.container.querySelector(`[name="${name}"]`);
    if (!box) throw new Error(`no ${name} box`);
    fireEvent.change(box, { target: { value } });
  };
  const save = async () => {
    fireEvent.submit(view.container.querySelector("form")!);
    await waitFor(() => expect(onSuccess).toHaveBeenCalled(), { timeout: 5000 });
    const { id: _id, ...sent } = server.update.mock.lastCall![0] as Row;
    return sent;
  };
  /** The page's own live read of the case, reaching the open form. */
  const refresh = async () => view.rerender(el(await read()));
  return { read, elsewhere, type, save, refresh };
}

describe("a case edited in two places at once", { timeout: 30000 }, () => {
  beforeEach(() => {
    server.update.mockReset();
    said.length = 0;
    vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("keeps a date, an RFI and a note added elsewhere while the form was open", async () => {
    const c = await opened(FILED);
    await c.elsewhere({ i140ServiceCenter: "TSC", retainedPriorityDate: "2020-02-03", rfiEntries: [RFI], notes: [NOTE], tags: ["urgent"] });
    c.type("internalCaseNumber", "A-77");
    const sent = await c.save();
    const after = await c.read();
    expect(after.internalCaseNumber).toBe("A-77");
    expect(after.retainedPriorityDate).toBe("2020-02-03");
    expect(after.rfiEntries).toMatchObject([{ id: "rfi-1", receivedDate: "2025-11-03" }]);
    expect(after.notes).toMatchObject([{ id: "note-1" }]);
    expect(after.tags).toEqual(["urgent"]);
    expect(sent).toEqual({ internalCaseNumber: "A-77" });
    // Nothing of theirs was replaced, so nothing is said about it.
    expect(said).toEqual(["Case updated"]);
  });

  it("sends the dates the form worked out from a changed one, and what was cleared", async () => {
    const c = await opened({ ...FILED, eta9089FilingDate: undefined, internalCaseNumber: "A-1" });
    const was = await c.read();
    c.type("jobOrderStartDate", "2025-07-21");
    c.type("internalCaseNumber", "");
    const sent = await c.save();
    expect(sent).toMatchObject({ jobOrderStartDate: "2025-07-21", internalCaseNumber: null });
    const after = await c.read();
    expect(after.jobOrderEndDate).not.toBe(was.jobOrderEndDate);
    expect(after.jobOrderEndDate).toBe(sent.jobOrderEndDate);
    expect(after.internalCaseNumber).toBeUndefined();
  });

  it("wins where the same field was changed in both, and says what it replaced", async () => {
    const c = await opened(FILED);
    await c.elsewhere({ internalCaseNumber: "THEIRS", eta9089FilingDate: "2025-10-08" });
    await c.refresh();
    c.type("internalCaseNumber", "MINE");
    c.type("eta9089FilingDate", "2025-10-15");
    await c.save();
    expect(await c.read()).toMatchObject({ internalCaseNumber: "MINE", eta9089FilingDate: "2025-10-15" });
    // The day it held is said; words are only named, as they can be a client's.
    expect(said.at(-1)).toBe(
      "This case was also changed somewhere else while you had it open. Your save replaced: Internal reference and ETA 9089 Filing Date (the value was Oct 8, 2025).",
    );
  });

  it("clears a day added elsewhere that can't stand beside the change", async () => {
    const c = await opened({ pwdFilingDate: "2025-01-06" });
    await c.elsewhere({ pwdDeterminationDate: "2025-06-02" });
    await c.refresh();
    c.type("pwdFilingDate", "2025-07-01");
    await c.save();
    const after = await c.read();
    expect(after.pwdFilingDate).toBe("2025-07-01");
    expect(after.pwdDeterminationDate).toBeUndefined();
    expect(after.pwdExpirationDate).toBeUndefined();
    expect(said.at(-1)).toContain("PWD Determination Date (the value was Jun 2, 2025)");
  });

  it("sends the stage a person sets by hand in the form, with its switch", async () => {
    const c = await opened(FILED);
    c.type("caseStatus", "closed");
    expect(await c.save()).toEqual({ caseStatus: "closed", progressStatus: "filed", progressStatusOverride: true });
    expect(await c.read()).toMatchObject({ caseStatus: "closed", progressStatusOverride: true });
  });

  it("leaves a stage set by hand elsewhere, when the form only worked its own out", async () => {
    const c = await opened({ pwdFilingDate: "2025-01-06" });
    await c.elsewhere({ caseStatus: "closed", progressStatus: "under_review", progressStatusOverride: true });
    c.type("pwdDeterminationDate", "2025-06-02");
    const sent = await c.save();
    expect(sent).not.toHaveProperty("caseStatus");
    expect(sent).not.toHaveProperty("progressStatus");
    expect(await c.read()).toMatchObject({ caseStatus: "closed", progressStatusOverride: true, pwdDeterminationDate: "2025-06-02" });
  });
});
