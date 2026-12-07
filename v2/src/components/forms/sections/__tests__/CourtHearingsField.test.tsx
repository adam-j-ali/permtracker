/**
 * The case form's immigration court and hearings (convex/lib/courtHearings.ts): the court picked from the courts the
 * site's /immigration-courts pages list, and each hearing's day and kind, with no typed text, so no box invites an
 * A-number. The green card section shows them while the Privacy Policy names them (HEARING_DATES_OPEN).
 */
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CaseFormData, CourtHearingEntry } from "@/lib/forms/case-form-schema";
import { resetCourtList } from "@/lib/courtList";

const flag = vi.hoisted(() => ({ open: true }));
vi.mock("@convex/lib/courtHearings", async (importOriginal) => {
  const real = await importOriginal<typeof import("@convex/lib/courtHearings")>();
  return {
    ...real,
    get HEARING_DATES_OPEN() {
      return flag.open;
    },
  };
});

import { GreenCardSection } from "../GreenCardSection";

const COURTS = [
  { slug: "atlanta-georgia", name: "Atlanta, Georgia" },
  { slug: "miami-florida", name: "Miami, Florida" },
];

const onChange = vi.fn();
const onHearingsChange = vi.fn();
const renderSection = (values: Partial<CaseFormData>) =>
  render(<GreenCardSection values={values} onChange={onChange} onDateChange={vi.fn()} onHearingsChange={onHearingsChange} />);

const hearing = (date: string, kind: CourtHearingEntry["kind"] = "master", n = "a1"): CourtHearingEntry => ({
  id: `hearing-1765000000000-${n}`,
  date,
  kind,
});

/** The court list has loaded, so no update lands after the test. */
const courtsLoaded = () => screen.findByRole("option", { name: "Miami, Florida" });

beforeEach(() => {
  onChange.mockReset();
  onHearingsChange.mockReset();
  resetCourtList();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(COURTS), { status: 200 })));
});
afterEach(() => {
  flag.open = true;
  vi.unstubAllGlobals();
});

/** A case with no court yet: the block opens on the person's word. */
const openBlock = () => fireEvent.click(screen.getByRole("button", { name: "Add the court and its hearings" }));

describe("the green card section's immigration court", () => {
  it("asks nothing and reads no list until the person says the case is in court", async () => {
    renderSection({});
    expect(screen.getByText("Only if the case is in immigration court.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Immigration court")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    openBlock();
    expect(await screen.findByLabelText("Immigration court")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a hearing" })).toBeInTheDocument();
    await courtsLoaded();
  });

  it("picks the court from the site's court pages", async () => {
    renderSection({});
    openBlock();
    const court = (await screen.findByLabelText("Immigration court")) as HTMLSelectElement;
    await waitFor(() => expect(court.querySelectorAll("option").length).toBe(3));
    expect(String(vi.mocked(fetch).mock.calls[0]![0])).toBe("/immigration-courts.json");
    fireEvent.change(court, { target: { value: "miami-florida" } });
    expect(onChange).toHaveBeenCalledWith("immigrationCourt", "miami-florida");
  });

  it("keeps a stored court the list no longer holds on show", async () => {
    renderSection({ immigrationCourt: "old-court" });
    const court = (await screen.findByLabelText("Immigration court")) as HTMLSelectElement;
    await waitFor(() => expect(court.querySelectorAll("option").length).toBe(4));
    expect(court.value).toBe("old-court");
  });

  it("says when the courts couldn't be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 503 })));
    renderSection({});
    openBlock();
    expect(await screen.findByText(/couldn't be read just now/)).toBeInTheDocument();
  });

  it("adds a hearing with a new id, no day yet and the master calendar kind", async () => {
    renderSection({ courtHearings: [hearing("2027-02-01")] });
    await courtsLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Add a hearing" }));
    const list = onHearingsChange.mock.calls[0]![0] as CourtHearingEntry[];
    expect(list).toHaveLength(2);
    expect(list[0]).toEqual(hearing("2027-02-01"));
    expect(list[1]).toMatchObject({ date: "", kind: "master" });
    expect(list[1]!.id).toMatch(/^hearing-\d+-[a-z0-9]+$/);
  });

  it("changes a hearing's day and kind, and removes one", async () => {
    renderSection({ courtHearings: [hearing("2027-02-01"), hearing("2027-06-01", "individual", "b2")] });
    await courtsLoaded();
    const second = screen.getByRole("group", { name: "Hearing 2" });
    fireEvent.change(within(second).getByLabelText("Day of the hearing"), { target: { value: "2027-07-01" } });
    expect(onHearingsChange).toHaveBeenLastCalledWith([hearing("2027-02-01"), hearing("2027-07-01", "individual", "b2")]);
    fireEvent.change(within(second).getByLabelText("Kind of hearing"), { target: { value: "other" } });
    expect(onHearingsChange).toHaveBeenLastCalledWith([hearing("2027-02-01"), hearing("2027-06-01", "other", "b2")]);
    fireEvent.click(screen.getByRole("button", { name: "Remove hearing 1" }));
    expect(onHearingsChange).toHaveBeenLastCalledWith([hearing("2027-06-01", "individual", "b2")]);
  });

  it("offers the three kinds in plain words, and no box for typed text", async () => {
    renderSection({ courtHearings: [hearing("2027-02-01")] });
    await courtsLoaded();
    const kind = screen.getByLabelText("Kind of hearing") as HTMLSelectElement;
    expect([...kind.options].map((o) => o.text)).toEqual([
      "Master calendar hearing",
      "Individual hearing (merits)",
      "Other hearing",
    ]);
    const group = screen.getByRole("group", { name: "Hearing 1" });
    expect(within(group).queryByRole("textbox")).toBeNull();
    expect(screen.queryByText(/A-number/i)).toBeNull();
  });

  it("shows neither the court nor the hearings while the Privacy Policy doesn't name them", () => {
    flag.open = false;
    renderSection({ immigrationCourt: "miami-florida", courtHearings: [hearing("2027-02-01")] });
    expect(screen.queryByLabelText("Immigration court")).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a hearing" })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
