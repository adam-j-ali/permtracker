/**
 * The share form's asylum road: its own questions and no others, what's sent, and a green card timeline this browser
 * already holds left as it was. Off, no form offers it.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ open: true }));
vi.mock("@convex/lib/asylumTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("@convex/lib/asylumTimeline")>();
  return Object.defineProperty({ ...real }, "ASYLUM_TIMELINES_OPEN", { enumerable: true, get: () => gate.open });
});

import { roadFromParam } from "@convex/lib/timelineShareRoads";

import { ShareTimeline } from "../ShareTimeline";

const OWN = "pt-timeline-key";
const ASYLUM = "pt-asylum-timeline-key";
const GREEN_KEY = "a".repeat(64);
const ASYLUM_KEY = "b".repeat(64);
const GREEN = { category: "eb2-niw", route: "adjustment", i140FiledOn: "2025-01-10", public: true };
const SAVED = { category: "asylum", i589FiledOn: "2024-01-10", asylumOffice: "newark", public: false };
const stored: Record<string, object> = {};
const calls: { url: string; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  gate.open = true;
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

const form = (asylum = true) => render(<ShareTimeline asylum={asylum} sharePath="/green-card-timelines" shareLabel="the green card timelines" />);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const day = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const sent = () => calls.filter((c) => c.url.includes("/timeline/save")).map((c) => c.body);
const text = () => document.body.textContent ?? "";

/** From the first question to the last screen, every answer given. */
function answerAll() {
  press(/^Asylum/);
  day("I-589 filed", "2024-01-10");
  press("Next");
  day("Fingerprints taken", "2024-02-01");
  press("Next");
  day("Asylum interview", "2026-03-05");
  press("Next");
  day("Asylum office decision", "2026-04-02");
  press("Referred to an immigration judge");
  press("Next");
  fireEvent.change(screen.getByLabelText("Which asylum office has the case?"), { target: { value: "newark" } });
  press("Next");
}

describe("the asylum road", () => {
  it("opens empty, asks its own questions alone, and sends its own fields alone", async () => {
    form();
    answerAll();
    expect(text()).toContain("never listed, even without your name");
    for (const gone of ["Country of chargeability", "PERM case number", "Whose case this is", "Show my timeline in the public lists", "Anything else to add?"]) {
      expect(text(), gone).not.toContain(gone);
    }
    press("Save my timeline");
    await waitFor(() => expect(sent()).toHaveLength(1));
    const { key, ...body } = sent()[0]!;
    expect(body).toEqual({
      category: "asylum", i589FiledOn: "2024-01-10", asylumBiometricsOn: "2024-02-01", asylumInterviewOn: "2026-03-05",
      asylumDecidedOn: "2026-04-02", asylumOutcome: "referred", asylumOffice: "newark", public: false,
    });
    await screen.findByText("Copy my edit code");
    expect(window.localStorage.getItem(ASYLUM)).toBe(key);
    expect(window.localStorage.getItem(OWN)).toBeNull();
    expect(text()).not.toContain("Make a picture");
    expect(text()).not.toContain("Copy the link to");
  });

  it("refuses a day out of order on its own screen, and drops the decision with its day", () => {
    form();
    press(/^Asylum/);
    day("I-589 filed", "2024-01-10");
    press("Next");
    press("Not yet");
    day("Asylum interview", "2024-01-09");
    press("Next");
    expect(screen.getByRole("alert").textContent).toMatch(/"Asylum interview" is before "I-589 filed"/);
    day("Asylum interview", "2026-03-05");
    press("Next");
    day("Asylum office decision", "2026-04-02");
    press("Denied");
    press("I don't know");
    press("Next");
    expect(text()).not.toContain("What the office decided");
  });

  it("leaves a green card timeline this browser saved as it was", async () => {
    window.localStorage.setItem(OWN, GREEN_KEY);
    stored[GREEN_KEY] = GREEN;
    form();
    await screen.findByText("Your timeline");
    press("Change Based on");
    press(/^Asylum/);
    day("I-589 filed", "2024-01-10");
    for (let i = 0; i < 8 && screen.queryByRole("button", { name: /^(Next|Done)$/ }); i++) press(/^(Next|Done)$/);
    press("Save my timeline");
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]!.key).not.toBe(GREEN_KEY);
    expect(sent()[0]).not.toHaveProperty("i140FiledOn");
    await waitFor(() => expect(window.localStorage.getItem(ASYLUM)).toBe(sent()[0]!.key));
    expect(window.localStorage.getItem(OWN)).toBe(GREEN_KEY);
  });

  it("opens the saved one of the kind picked", async () => {
    window.localStorage.setItem(OWN, GREEN_KEY);
    window.localStorage.setItem(ASYLUM, ASYLUM_KEY);
    stored[GREEN_KEY] = GREEN;
    stored[ASYLUM_KEY] = SAVED;
    form();
    await screen.findByText("Your timeline");
    expect(text()).toContain("EB-2 with a national interest waiver");
    press("Change Based on");
    press(/^Asylum/);
    await screen.findByText("Newark, NJ", { selector: "span *" });
    press("Save changes");
    await waitFor(() => expect(sent()).toHaveLength(1));
    expect(sent()[0]).toEqual({ key: ASYLUM_KEY, ...SAVED });
  });

  it("opens on asylum from its link, and never opens an asylum timeline where the form doesn't offer one", async () => {
    window.localStorage.setItem(ASYLUM, ASYLUM_KEY);
    stored[ASYLUM_KEY] = SAVED;
    window.history.replaceState(null, "", "/green-card-timelines?road=asylum");
    const linked = form();
    await screen.findByText("Your timeline");
    expect(calls.map((c) => c.body.key)).toEqual([ASYLUM_KEY]);
    linked.unmount();
    window.history.replaceState(null, "", "/green-card-timelines");
    window.localStorage.setItem(OWN, ASYLUM_KEY);
    form(false);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(screen.getByText("Add your dates")).toBeTruthy();
    expect(text()).not.toContain("Asylum");
  });

  it("is offered nowhere while it's off", () => {
    gate.open = false;
    form();
    expect(text()).toContain("What is your green card based on?");
    expect(text()).not.toContain("Asylum");
    expect(roadFromParam("asylum")).toBeNull();
  });
});
