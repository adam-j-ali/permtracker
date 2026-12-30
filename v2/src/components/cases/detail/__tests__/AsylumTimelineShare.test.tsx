/** A person's own asylum case filling the share form: only what they tick, and nothing sent before Save. */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ open: true }));
vi.mock("@convex/lib/asylumTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("@convex/lib/asylumTimeline")>();
  return Object.defineProperty({ ...real }, "ASYLUM_FROM_CASE_OPEN", { enumerable: true, get: () => gate.open });
});

import { AsylumTimelineShare } from "../AsylumTimelineShare";

const CASE = {
  _id: "case-id", userId: "account-id", caseBasis: "asylum", i589FilingDate: "2024-01-10", asylumBiometricsDate: "2024-02-01",
  asylumInterviewDate: "2026-03-05", asylumDecisionDate: "2026-04-02", asylumOfficeOutcome: "referred", asylumOffice: "newark",
  i589ReceiptNumber: "IOE0000000012", judgeOutcome: "granted",
};
const KEY = "b".repeat(64);
const calls: { url: string; body: Record<string, unknown> }[] = [];
let saved: Record<string, unknown> | null = null;

beforeEach(() => {
  gate.open = true;
  calls.length = 0;
  saved = null;
  window.localStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
    calls.push({ url, body: JSON.parse(init.body) as Record<string, unknown> });
    return new Response(JSON.stringify(url.includes("/timeline/mine")
      ? { ok: true, mine: saved ? { input: saved, caseNumber: null, status: "approved", permFiledOn: null, permCertifiedOn: null } : null }
      : { ok: true, status: "approved", message: "Saved." }), { status: 200 });
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const box = (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement;
const sent = () => calls.filter((c) => c.url.includes("/timeline/save")).map((c) => c.body);
const text = () => document.body.textContent ?? "";

describe("sharing from a saved asylum case", () => {
  it("starts with nothing ticked, and every fact of the case masked when the screen is shared", () => {
    render(<AsylumTimelineShare caseData={CASE} />);
    const boxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(boxes).toHaveLength(6);
    expect(boxes.some((b) => b.checked)).toBe(false);
    for (const said of ["Jan 10, 2024", "Referred to an immigration judge"]) expect(screen.getByText(said).closest("[data-private]"), said).not.toBeNull();
    press("Fill the form");
    expect(screen.getByRole("alert").textContent).toBe("Tick at least one day to copy.");
    expect(calls).toEqual([]);
  });

  it("fills the form with the ticked facts, sends nothing until Save, then only those", async () => {
    render(<AsylumTimelineShare caseData={CASE} />);
    fireEvent.click(box(/I-589 filed/));
    fireEvent.click(box(/Asylum interview/));
    press("Fill the form");
    const save = await screen.findByRole("button", { name: "Save my timeline" });
    expect((await screen.findByText("Mar 5, 2026")).closest("[data-private]")).not.toBeNull();
    // The button they pressed is gone: the focus is on the form.
    expect(document.activeElement).toBe(screen.getByRole("group", { name: "Check what was copied" }));
    for (const left of ["Feb 1, 2024", "Apr 2, 2026", "Referred"]) expect(text(), left).not.toContain(left);
    // Its menu lists every office, so its own answer is what's read.
    expect(document.querySelector<HTMLSelectElement>("select[id$='-asylumOffice']")?.value).toBe("");
    expect(calls).toEqual([]);
    fireEvent.click(save);
    await waitFor(() => expect(sent()).toHaveLength(1));
    const { key, ...body } = sent()[0]!;
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(body).toEqual({ category: "asylum", i589FiledOn: "2024-01-10", asylumInterviewOn: "2026-03-05", public: false });
  });

  it("takes back what's unticked: the decision goes with its day, and a changed pick leaves the form", async () => {
    render(<AsylumTimelineShare caseData={CASE} />);
    expect(box(/What the office decided/).disabled).toBe(true);
    press("Tick all");
    expect(box(/What the office decided/).checked).toBe(true);
    fireEvent.click(box(/Asylum office decision/));
    expect(box(/What the office decided/).checked).toBe(false);
    press("Fill the form");
    // The form's script is fetched on that press, and it fills from the case once it has mounted.
    await screen.findByText("Feb 1, 2024");
    press("Change what's copied");
    expect(document.activeElement).toBe(box(/I-589 filed/));
    fireEvent.click(box(/Fingerprints/));
    press("Fill the form");
    await screen.findByText("Mar 5, 2026");
    fireEvent.click(await screen.findByRole("button", { name: "Save my timeline" }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(Object.keys(sent()[0]!).sort()).toEqual(["asylumInterviewOn", "asylumOffice", "category", "i589FiledOn", "key", "public"]);
  });

  it("puts what they just ticked over this browser's older answer, and saves to that same timeline", async () => {
    window.localStorage.setItem("pt-asylum-timeline-key", KEY);
    saved = { category: "asylum", i589FiledOn: "2024-01-09", asylumBiometricsOn: "2024-02-03", public: false };
    render(<AsylumTimelineShare caseData={CASE} />);
    fireEvent.click(box(/I-589 filed/));
    press("Fill the form");
    await waitFor(() => expect(text()).toContain("Feb 3, 2024"));
    expect(text()).toContain("Jan 10, 2024");
    fireEvent.click(await screen.findByRole("button", { name: /^(Save|Update)/ }));
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({ key: KEY, i589FiledOn: "2024-01-10", asylumBiometricsOn: "2024-02-03", public: false });
  });

  it("isn't there with the switch off, or on a case that isn't asylum", () => {
    gate.open = false;
    const { container, rerender } = render(<AsylumTimelineShare caseData={CASE} />);
    expect(container.textContent).toBe("");
    gate.open = true;
    rerender(<AsylumTimelineShare caseData={{ ...CASE, caseBasis: "family" }} />);
    expect(within(container).queryByRole("checkbox")).toBeNull();
  });

  it("is on the person's own case page alone, never the one a case manager opens", () => {
    const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
    expect(read("src/components/cases/detail/MyCaseDetails.tsx")).toContain("{caseData.isSample === true ? null : <AsylumTimelineShare caseData={caseData} />}");
    for (const p of ["src/components/cases/detail/GreenCardTab.tsx", "src/app/(authenticated)/cases/[id]/CaseDetailPageClient.tsx"]) expect(read(p), p).not.toContain("AsylumTimelineShare");
  });
});
