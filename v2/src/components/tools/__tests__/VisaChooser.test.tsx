import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const capture = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ analytics: { capture } }));
import { fireEvent, render, screen } from "@testing-library/react";

import { chooseCategories, type Answers } from "@/lib/visaChooser";
import { VisaChooser } from "../VisaChooser";

/** The rules are pinned in `lib/visaChooser.test.ts`; these pin the screens, what the reader sees and can reach. */

const SPONSOR: Record<Answers["sponsor"], string> = {
  employer: "A US employer offering me a job",
  self: "Nobody, I'd file for myself",
  family: "A US citizen or green card holder in my family",
  investment: "My own investment in a US business",
};
const JOB: Record<Answers["job"], RegExp> = {
  advanced: /^A master's or higher/,
  bachelors: /^A bachelor's degree$/,
  "two-years": /^At least two years/,
  "under-two": /^Less than two years/,
};
const QUAL: Record<Answers["qualification"], RegExp> = {
  advanced: /^A master's degree or doctorate$/,
  bachelors5: /^A bachelor's plus five years/,
  bachelors: /^A bachelor's degree$/,
  "two-years": /^Two or more years/,
  "under-two": /^Less than that$/,
};
const TICK: Record<"acclaim" | "researcher" | "multinational" | "exceptional" | "nationalInterest", RegExp> = {
  acclaim: /one of the top people in my field/,
  researcher: /researcher or professor known outside my country/,
  multinational: /worked abroad as a manager or executive/,
  exceptional: /skill is well above most people's/,
  nationalInterest: /work matters to the US as a whole/,
};

const next = () => fireEvent.click(screen.getByRole("button", { name: /^(Next|See the answer)/ }));

/** Answers each screen in turn, as a reader would, and opens the answer. */
function walk(a: Answers) {
  fireEvent.click(screen.getByLabelText(SPONSOR[a.sponsor]));
  next();
  if (a.sponsor === "employer") {
    fireEvent.click(screen.getByLabelText(JOB[a.job]));
    next();
  }
  fireEvent.click(screen.getByLabelText(QUAL[a.qualification]));
  next();
  for (const k of Object.keys(TICK) as Array<keyof typeof TICK>) if (a[k]) fireEvent.click(screen.getByLabelText(TICK[k]));
  next();
}

const answers = (over: Partial<Answers>): Answers => ({
  sponsor: "employer",
  job: "bachelors",
  qualification: "bachelors",
  acclaim: false,
  researcher: false,
  multinational: false,
  exceptional: false,
  nationalInterest: false,
  ...over,
});

const fetchSpy = vi.fn(() => Promise.resolve(new Response("{}")));

beforeEach(() => {
  capture.mockClear();
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  window.history.replaceState(null, "", "/tools/which-green-card");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("VisaChooser, one question a screen", () => {
  it("opens on the first question alone, with its progress and no answer or caution yet", () => {
    render(<VisaChooser />);
    expect(screen.queryByText(/isn.t legal advice/)).not.toBeInTheDocument();
    expect(screen.getByText("Question 1 of 4")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Who would sponsor you?" })).toBeInTheDocument();
    expect(screen.queryByText("What do you hold?")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Back/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
  });

  it("nudges instead of moving on when nothing is picked, then moves focus to the next question's legend, and Back to the last", () => {
    render(<VisaChooser />);
    next();
    expect(screen.getByRole("status")).toHaveTextContent("Pick one to go on.");
    expect(screen.getByText("Question 1 of 4")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(SPONSOR.employer));
    next();
    expect(screen.getByText("Question 2 of 4")).toBeInTheDocument();
    expect(document.activeElement).toHaveTextContent("What does the job require at minimum?");
    expect(document.activeElement?.tagName).toBe("LEGEND");
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(document.activeElement).toHaveTextContent("Who would sponsor you?");
    // The answer given is still picked.
    expect(screen.getByLabelText(SPONSOR.employer)).toBeChecked();
  });

  it("skips the job question when nobody sponsors, so the quiz is three questions", () => {
    render(<VisaChooser />);
    fireEvent.click(screen.getByLabelText(SPONSOR.self));
    expect(screen.getByText("Question 1 of 3")).toBeInTheDocument();
    next();
    expect(screen.getByRole("group", { name: "What do you hold?" })).toBeInTheDocument();
  });

  it.each([
    ["an employer's advanced-degree job and a national interest", answers({ job: "advanced", qualification: "advanced", exceptional: true, nationalInterest: true })],
    ["a self-petitioner with acclaim and a national interest", answers({ sponsor: "self", qualification: "bachelors5", acclaim: true, nationalInterest: true })],
  ])("reaches the same answer as the rules for %s", (_name, a) => {
    const expected = chooseCategories(a);
    render(<VisaChooser />);
    walk(a);
    const heading = screen.getByRole("heading", { level: 2 });
    expect(heading).toHaveTextContent(expected.fits.length === 1 ? "One category could fit you" : `${expected.fits.length} categories could fit you`);
    expect(document.activeElement).toBe(heading);
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      ...expected.fits.map((f) => f.name),
      ...(expected.workVisa ? [expected.workVisa.title] : []),
    ]);
  });

  it("counts the screen a quiz was left on, once, only after an answer was picked and never after a finish", () => {
    const { unmount } = render(<VisaChooser />);
    // Passed by without an answer: leaving sends nothing.
    window.dispatchEvent(new Event("pagehide"));
    expect(fetchSpy).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(SPONSOR.employer));
    next();
    window.dispatchEvent(new Event("pagehide"));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/c/quiz/left");
    expect(JSON.parse(String(init.body))).toEqual({ screen: "job" });
    // Once a run: a second pagehide and the unmount send nothing more.
    window.dispatchEvent(new Event("pagehide"));
    unmount();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("counts a quiz left by moving to another page of the site, and nothing once it finished", () => {
    const first = render(<VisaChooser />);
    fireEvent.click(screen.getByLabelText(SPONSOR.self));
    first.unmount();
    expect(JSON.parse(String((fetchSpy.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ screen: "sponsor" });
    fetchSpy.mockClear();
    const second = render(<VisaChooser />);
    walk(answers({ sponsor: "self", qualification: "advanced" }));
    second.unmount();
    expect(fetchSpy.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual(["/c/quiz/result"]);
  });

  it("counts a finished quiz once a run, by its result and opening page, and again after Start again", () => {
    window.history.replaceState(null, "", "/tools/which-green-card?from=perm");
    render(<VisaChooser sponsor="self" />);
    // The self-petition page opens it with its own answer picked.
    expect(screen.getByLabelText(SPONSOR.self)).toBeChecked();
    walk(answers({ sponsor: "self", qualification: "advanced", nationalInterest: true }));
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith("skip_check_result", { from: "perm", skip: true, fits: ["EB2NIW"] });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/c/quiz/result");
    // The answers ride along, each counted on its own on the server; the job isn't asked without an employer.
    expect(JSON.parse(String(init.body))).toEqual({
      fits: ["EB2NIW"],
      from: "perm",
      answers: { sponsor: "self", job: null, qualification: "advanced", statements: ["nationalInterest"] },
    });
    // Back to the last question and on again is the same run.
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    next();
    expect(capture).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /Start again/ }));
    expect(document.activeElement).toHaveTextContent("Who would sponsor you?");
    walk(answers({ sponsor: "self", qualification: "advanced" }));
    expect(capture).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String((fetchSpy.mock.calls[1] as unknown as [string, RequestInit])[1].body))).toEqual({
      fits: [],
      from: "perm",
      answers: { sponsor: "self", job: null, qualification: "advanced", statements: [] },
    });
  });

  it("counts an unknown opening page as direct", () => {
    window.history.replaceState(null, "", "/tools/which-green-card?from=elsewhere");
    render(<VisaChooser />);
    walk(answers({}));
    const [, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      fits: ["EB3"],
      from: "direct",
      answers: { sponsor: "employer", job: "bachelors", qualification: "bachelors", statements: [] },
    });
  });
});

describe("VisaChooser's answer", () => {
  it("links each category to its bulletin line and, for EB-2 and EB-3, the people ahead, for the chosen country", () => {
    render(<VisaChooser />);
    walk(answers({}));
    fireEvent.change(screen.getByLabelText("Country of chargeability"), { target: { value: "india" } });
    expect(screen.getByRole("link", { name: /This line in the bulletin/ })).toHaveAttribute("href", "/visa-bulletin/categories/eb3-india");
    expect(screen.getByRole("link", { name: /People ahead in it/ })).toHaveAttribute("href", "/tools/i485-queue-position?category=EB3&country=india");
    expect(screen.getByText(/isn.t legal advice/)).toBeInTheDocument();
  });

  it("links the national interest waiver to how long it takes at USCIS, and offers no people-ahead link for EB-1", () => {
    render(<VisaChooser />);
    walk(answers({ sponsor: "self", qualification: "advanced", acclaim: true, nationalInterest: true }));
    expect(screen.getAllByRole("link", { name: /How long USCIS takes/ })).toHaveLength(1);
    expect(screen.getByRole("link", { name: /How long USCIS takes/ })).toHaveAttribute("href", "/niw-processing-time");
    expect(screen.getAllByRole("link", { name: /People ahead in it/ })).toHaveLength(1);
  });

  it("explains the two routes left when nobody sponsors and nothing fits", () => {
    render(<VisaChooser />);
    walk(answers({ sponsor: "self" }));
    expect(screen.getByRole("heading", { name: "No employment category matches these answers" })).toBeInTheDocument();
    // The note keeps program names whole (KeepWhole spans), so it's read by its paragraph's whole text.
    expect([...document.querySelectorAll("p")].some((p) => /EB-1A and the national interest waiver/.test(p.textContent ?? ""))).toBe(true);
    expect(screen.getByRole("link", { name: /Find an employer that sponsors/ })).toHaveAttribute("href", "/sponsor-finder");
  });

  it("shows each fit's line for the chosen country from the newest bulletin: a date, current, or unavailable", () => {
    render(<VisaChooser bulletin={{ month: "2026-12", finalAction: { EB3: { worldwide: "01APR24", india: "U" } } }} />);
    walk(answers({}));
    expect(screen.getByText(/Its line for .*December 2026 bulletin/)).toBeInTheDocument();
    expect(screen.getByText("Apr 1, 2024")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Country of chargeability"), { target: { value: "india" } });
    expect(screen.getByText("Unavailable")).toBeInTheDocument();
  });
});
