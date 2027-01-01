/**
 * The share form's roads for a form shared on its own, and the list their rows draw. Off, no form offers one.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ open: true, status: true, other: true }));
vi.mock("@convex/lib/formTimelineSwitches", async (importOriginal) => {
  const real = await importOriginal<typeof import("@convex/lib/formTimelineSwitches")>();
  return Object.defineProperties({ ...real }, {
    AFTER_CARD_TIMELINES_OPEN: { enumerable: true, get: () => gate.open },
    STATUS_TIMELINES_OPEN: { enumerable: true, get: () => gate.status },
    OTHER_FORM_TIMELINES_OPEN: { enumerable: true, get: () => gate.other },
  });
});

import { roadFromParam } from "@convex/lib/timelineShareRoads";

import { FormTimelines } from "../FormTimelines";
import { ShareTimeline } from "../ShareTimeline";

const GREEN_KEY = "a".repeat(64);
const N400_KEY = "c".repeat(64);
const stored: Record<string, object> = {};
const calls: { url: string; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  gate.open = gate.status = gate.other = true;
  calls.length = 0;
  for (const k of Object.keys(stored)) delete stored[k];
  window.localStorage.clear();
  window.history.replaceState(null, "", "/green-card-timelines");
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { body: string }) => {
    const body = JSON.parse(init.body) as Record<string, unknown>;
    calls.push({ url, body });
    const input = stored[body.key as string];
    const reply = url.includes("/timeline/mine")
      ? { ok: true, mine: input ? { input, caseNumber: null, status: "approved", permFiledOn: null, permCertifiedOn: null } : null }
      : { ok: true, status: "approved", message: "Saved." };
    return new Response(JSON.stringify(reply), { status: 200 });
  }));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const form = (props: Partial<React.ComponentProps<typeof ShareTimeline>> = { asylum: true }) =>
  render(<ShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" {...props} />);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const day = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sent = () => calls.filter((c) => c.url.includes("/timeline/save")).map((c) => c.body);
const text = () => document.body.textContent ?? "";

describe("an N-400 shared on its own", () => {
  it("asks its own questions alone, sends its own fields alone, and keeps a key of its own", async () => {
    form();
    press(/^Form N-400/);
    day("N-400 filed", "2025-01-10");
    press("Next");
    // A day on a screen of its own is refused there too, in words.
    day("Biometrics taken", "2025-01-01");
    press("Next");
    expect(screen.getByRole("alert").textContent).toContain('"Biometrics taken" is before "Filed"');
    day("Biometrics taken", "2025-02-01");
    press("Next");
    day("Interview held", "2026-03-05");
    press("Next");
    day("Approved", "2026-03-04");
    press("Next");
    expect(screen.getByRole("alert").textContent).toContain('"Approved" is before "Interview held"');
    day("Approved", "2026-03-05");
    press("Next");
    day("Oath of citizenship", "2026-04-02");
    press("Next");
    fireEvent.change(screen.getByLabelText("Which USCIS office has the N-400?"), { target: { value: "NEW" } });
    press("Next");
    for (const gone of ["Country of chargeability", "PERM case number", "Anything else to add?", "The month you filed"]) expect(text(), gone).not.toContain(gone);
    fireEvent.click(screen.getByRole("checkbox", { name: /Show my timeline in the public lists/ }));
    press("Save my timeline");
    await waitFor(() => expect(sent()).toHaveLength(1));
    const { key, ...body } = sent()[0]!;
    expect(body).toEqual({
      category: "n400", afterFiledOn: "2025-01-10", afterBiometricsOn: "2025-02-01", afterInterviewOn: "2026-03-05",
      afterApprovedOn: "2026-03-05", afterOathOn: "2026-04-02", afterOffice: "NEW", public: true,
      // This form said the row can name the office; a page from before it sends nothing.
      officeOnRow: true,
    });
    await screen.findByText("Copy the link to the N-400 page");
    expect(window.localStorage.getItem("pt-n400-timeline-key")).toBe(key);
    expect(window.localStorage.getItem("pt-timeline-key")).toBeNull();
    expect(text()).not.toContain("Make a picture");
  });

  it("carries no day over to an I-751, which has no oath", () => {
    form();
    press(/^Form N-400/);
    day("N-400 filed", "2025-01-10");
    press("Back");
    press(/^Form I-751/);
    expect((screen.getByLabelText("I-751 filed") as HTMLInputElement).value).toBe("");
    expect(screen.queryByLabelText("Oath of citizenship")).toBeNull();
  });
});

describe("a TPS or a DACA case shared on its own", () => {
  const save = async () => {
    fireEvent.click(screen.getByRole("checkbox", { name: /Show my timeline in the public lists/ }));
    press("Save my timeline");
    await waitFor(() => expect(sent()).toHaveLength(1));
    const { key: _key, ...body } = sent()[0]!;
    return body;
  };

  it("asks a TPS case its own questions, and sends its own fields alone", async () => {
    form();
    press(/^TPS \(Form I-821/);
    day("I-821 filed", "2025-01-10");
    press("Next");
    day("Biometrics taken", "2025-02-10");
    press("Next");
    day("Request for evidence dated", "2025-06-02");
    press("Next");
    day("Approved", "2026-02-03");
    press("Next");
    day("Work permit filed (I-765)", "2025-05-02");
    day("Work permit approved", "2025-05-01");
    press("Next");
    expect(screen.getByRole("alert").textContent).toContain('"Work permit approved" is before "Work permit filed (I-765)"');
    day("Work permit filed (I-765)", "2025-01-10");
    press("Next");
    press("First time");
    fireEvent.change(screen.getByLabelText("Which country is your TPS for?"), { target: { value: "SV" } });
    press("Next");
    for (const gone of ["Interview held", "Oath", "USCIS office has", "PERM case number"]) expect(text(), gone).not.toContain(gone);
    expect(await save()).toEqual({
      category: "tps", afterRound: "first", afterFiledOn: "2025-01-10", afterBiometricsOn: "2025-02-10", afterRfeOn: "2025-06-02", afterPermitFiledOn: "2025-01-10",
      afterPermitApprovedOn: "2025-05-01", afterApprovedOn: "2026-02-03", afterCountry: "SV", public: true,
    });
  });

  it("asks a DACA case no country and no filing day for a work permit that's filed with it", async () => {
    form({ road: { route: null, basis: "daca" } });
    day("I-821D filed", "2026-06-01");
    for (let i = 0; i < 3; i++) press("Next");
    day("Approved", "2026-08-03");
    press("Next");
    expect(screen.queryByLabelText("Work permit filed (I-765)")).toBeNull();
    day("Work permit approved", "2026-08-03");
    press("Next");
    press("Renewal");
    expect(text()).not.toContain("Which country is your TPS for?");
    expect(await save()).toEqual({ category: "daca", afterRound: "renewal", afterFiledOn: "2026-06-01", afterPermitApprovedOn: "2026-08-03", afterApprovedOn: "2026-08-03", public: true });
  });
});

describe("a form page's own box", () => {
  it("holds that form alone, and opens the one this browser saved", async () => {
    window.localStorage.setItem("pt-timeline-key", GREEN_KEY);
    window.localStorage.setItem("pt-n400-timeline-key", N400_KEY);
    stored[GREEN_KEY] = { category: "eb2", i140FiledOn: "2025-01-10", public: true };
    stored[N400_KEY] = { category: "n400", afterFiledOn: "2025-01-10", public: false };
    form({ road: { route: null, basis: "n400" } });
    await screen.findByText("Your timeline");
    expect(calls.map((c) => c.body.key)).toEqual([N400_KEY]);
    expect(text()).not.toContain("Which case are you sharing?");
  });

  it("tells the server a saved timeline's office can join its row only from the screen that says so", async () => {
    window.localStorage.setItem("pt-n400-timeline-key", N400_KEY);
    stored[N400_KEY] = { category: "n400", afterFiledOn: "2025-01-10", afterOffice: "NEW", public: true };
    form({ road: { route: null, basis: "n400" } });
    await screen.findByText("Your timeline");
    // It opens on its answers, past the question that says it.
    expect(document.querySelector('[data-row-says="office"]')!.closest("[hidden]")).toBeNull();
    press("Save changes");
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toMatchObject({ afterOffice: "NEW", officeOnRow: true });
    press("Back");
    fireEvent.submit(screen.getByRole("form", { name: "Your timeline" }));
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1]).not.toHaveProperty("officeOnRow");
  });

  it("says why a code for another kind doesn't open", async () => {
    stored[GREEN_KEY] = { category: "eb2", i140FiledOn: "2025-01-10", public: true };
    form({ road: { route: null, basis: "i751" } });
    fireEvent.change(screen.getByLabelText(/Paste its edit code/), { target: { value: GREEN_KEY } });
    press("Open the timeline");
    await screen.findByText("That code opens a green card timeline, and this form has I-751 ones.");
  });
});

describe("the list", () => {
  it("draws days from filing, and nothing until it's open", () => {
    const { container, rerender } = render(<FormTimelines form="i751" name="I-751" view={{ open: false, rows: [] }} />);
    expect(container.textContent).toBe("");
    rerender(<FormTimelines form="i751" name="I-751" view={{ open: true, rows: [{ steps: [{ id: "afterBiometricsOn", day: 22 }, { id: "afterApprovedOn", day: 813 }] }] }} />);
    expect(container.textContent).toContain("day 813");
    // The key names only the steps somebody gave.
    expect([...container.querySelectorAll('ul[aria-label="What each mark means"] li')].map((h) => h.textContent?.trim())).toEqual(["Filed", "Biometrics", "Approved"]);
  });
});

it("is offered nowhere while it's off", () => {
  gate.open = gate.status = gate.other = false;
  form();
  expect(text()).toContain("What is your case based on?");
  expect(text()).not.toMatch(/Form (I-751|N-400|I-821)|Another USCIS form/);
  expect(["i751", "n400", "tps", "daca"].map(roadFromParam)).toEqual([null, null, null, null]);
});

it("offers no TPS or DACA case while they're off, and the other two as before", () => {
  gate.status = false;
  form();
  expect(text()).toMatch(/Form I-751/);
  expect(text()).not.toMatch(/TPS|DACA/);
  expect(["tps", "daca"].map(roadFromParam)).toEqual([null, null]);
});
