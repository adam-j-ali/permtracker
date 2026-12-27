// @vitest-environment jsdom
import { composeStories } from "@storybook/react";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { tourPhasesFor } from "@/lib/onboarding/constants";
import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";

import type { StepInquiry } from "@/lib/caseInquiry";

import { nvcOwnDay } from "@/lib/nvcOwnDay";

import { I140_REGULAR, I485_FIELD_OFFICE } from "../samples";
import { YourGreenCard } from "../YourGreenCard";
import * as stories from "../YourGreenCard.stories";

const save = vi.hoisted(() => vi.fn(async () => null));
vi.mock("convex/react", async (real) => ({ ...(await real<typeof import("convex/react")>()), useMutation: () => save, useQuery: () => undefined }));
vi.mock("next/navigation", async (real) => ({ ...(await real<typeof import("next/navigation")>()), useRouter: () => ({ replace: vi.fn(), push: vi.fn() }) }));

const { WaitingAtDol, RegularI140, I485AtFieldOffice, ConsulatePaused, SampleOnly } = composeStories(stories);

/** Text whose program names sit in KeepWhole spans: matched on the whole element's text. */
const whole = (text: string, root: HTMLElement = document.body) =>
  within(root).getAllByText((_, el) => el?.textContent === text && !Array.from(el.children).some((c) => c.textContent === text))[0]!;

/**
 * "Your green card" for four sample people: each opens with where the person is and for how long, lights their step on
 * the road with the next step's window under it, lists their numbers with the one line that places each, and says what's
 * next and what they follow. A part with nothing to say (no step to do now) isn't drawn.
 */
/** The card a heading names, inside "How you compare". */
const card = (name: string) => within(screen.getByRole("region", { name: "How you compare" })).getByRole("heading", { name }).closest("article")!;

describe("Your green card", () => {
  it("opens with the step and how long, and lights it on the road with what's next", () => {
    render(<I485AtFieldOffice />);
    expect(screen.getByRole("heading", { level: 1, name: "Your case" })).toBeInTheDocument();
    expect(whole("You're at the I-485, 210 days in.")).toBeInTheDocument();
    expect(whole("Next: your interview or approval, likely February to May 2027.")).toBeInTheDocument();
  });

  it("lists each number with its status, since when, and the line that places it", () => {
    render(<I485AtFieldOffice />);
    const numbers = screen.getByRole("region", { name: "Your numbers" });
    const row = within(numbers).getByText(EXAMPLE_ONLINE_RECEIPT, { selector: "summary *" }).closest("details")!;
    expect(within(row).getByRole("link", { name: /^Look it up/ })).toHaveAttribute("href", "/uscis-case-status");
    // Several numbers are a list of shut rows; one number alone stands open.
    expect(row).not.toHaveAttribute("open");
    expect(within(numbers).getAllByText(/Case Was Transferred And A New Office Has Jurisdiction/).length).toBeGreaterThan(0);
    expect(whole("USCIS has decided at least half the I-485s filed through March (52%). Yours was filed in May.", numbers)).toBeInTheDocument();
    // The receipt's road folds away, closed, with how many statuses it holds.
    const road = within(numbers).getByText("Its timeline: 3 statuses");
    expect(road.closest("details")).not.toHaveAttribute("open");
  });

  it("with no alert on, points at the numbers that could email instead of saying to add one", () => {
    const off = I485_FIELD_OFFICE.numbers.map((n) => ({ ...n, alert: "off" as const }));
    const { rerender } = render(<YourGreenCard data={{ ...I485_FIELD_OFFICE, numbers: off, alerts: [] }} />);
    const alerts = () => screen.getByRole("region", { name: "Your alerts" });
    expect(within(alerts()).getByRole("link", { name: "Go to your numbers" })).toHaveAttribute("href", "#your-numbers");
    expect(alerts()).not.toHaveTextContent("Nothing yet");
    rerender(<YourGreenCard data={{ ...I485_FIELD_OFFICE, numbers: [], alerts: [] }} />);
    expect(alerts()).toHaveTextContent("Nothing yet");
  });

  it("opens the only number a person holds, and heads each case's numbers when they hold more than one", () => {
    const [first] = I485_FIELD_OFFICE.numbers;
    const { rerender } = render(<YourGreenCard data={{ ...I485_FIELD_OFFICE, numbers: [first!] }} />);
    const numbers = () => screen.getByRole("region", { name: "Your numbers" });
    expect(numbers().querySelector("details[data-fold='number']")).toHaveAttribute("open");
    expect(within(numbers()).queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
    const on = (key: string, caseId: string, title: string) => ({ ...first!, key, caseId, whose: { title, named: false } });
    rerender(<YourGreenCard data={{ ...I485_FIELD_OFFICE, numbers: [on("a", "s", "Your spouse's case"), on("b", "m", "Your green card through a job")] }} roadKey="m" />);
    const boxes = [...numbers().querySelectorAll("[data-numbers-of]")].map((b) => b.querySelector("h3, h4")!.textContent);
    expect(boxes).toEqual(["Your green card through a job", "Your spouse's case"]);
  });

  it("says what's next in order, people like you with every source named, and what the person follows", () => {
    render(<RegularI140 />);
    const next = screen.getByRole("region", { name: "What's next" });
    expect(within(next).getAllByRole("listitem")).toHaveLength(2);
    const peers = card("People like you");
    // Every kind of source in its own row, named as the site names it, open on the page.
    for (const name of ["The agency", "Our count", "People's reports"]) expect(within(peers).getByText(name)).toBeInTheDocument();
    const agency = within(peers).getByText((_, el) => el?.tagName === "DD" && /8 in 10 EB-2/.test(el.textContent ?? ""));
    expect(agency.closest("details")).toBeNull();
    expect(within(screen.getByRole("region", { name: "Your alerts" })).getByText("By email and Telegram")).toBeInTheDocument();
  });

  it("under the journey map, heads the answer card only when there's an answer, and leaves no heading level out", () => {
    const quiet = { ...I485_FIELD_OFFICE, nowLine: null, nowWindow: null, places: [], inquiries: [] };
    const { rerender } = render(<YourGreenCard data={quiet} headingAs="h2" mapAbove />);
    expect(screen.queryByRole("heading", { name: "Your case" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Your numbers" })).toBeInTheDocument();
    rerender(<YourGreenCard data={{ ...quiet, nowLine: "Your priority date is current in the December 2026 bulletin." }} headingAs="h2" mapAbove />);
    expect(screen.getByRole("heading", { level: 2, name: "Your case" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 3, name: "Your numbers" })).toBeInTheDocument();
  });

  it("leaves out a part with nothing to say", () => {
    render(<WaitingAtDol />);
    expect(screen.queryByRole("region", { name: "To do now" })).not.toBeInTheDocument();
    render(<ConsulatePaused />);
    expect(screen.getAllByText(/Your interview letter/).length).toBeGreaterThan(0);
  });

  it("hides people like you for a home that holds a receipt but no month to place it in, as before", () => {
    render(<YourGreenCard data={{ ...I140_REGULAR, peers: null }} />);
    expect(screen.queryByRole("heading", { name: "People like you" })).not.toBeInTheDocument();
  });

  it("offers the silent updates of the receipts still waiting: on the one receipt, or once for several", () => {
    const decided = ["approved", "denied", "withdrawn", "closed", "revoked", "rejected"];
    const one = I485_FIELD_OFFICE.numbers.find((n) => n.kind === "receipt" && !decided.includes(n.grp ?? ""))!;
    const { rerender } = render(<YourGreenCard data={{ ...I485_FIELD_OFFICE, numbers: [one, { ...one, key: "second" }] }} />);
    expect(screen.getByRole("link", { name: "Read their silent updates from your USCIS account" })).toHaveAttribute("href", "/uscis-account-reader");
    expect(screen.queryByRole("link", { name: /Read its silent updates/ })).not.toBeInTheDocument();
    rerender(<YourGreenCard data={{ ...I485_FIELD_OFFICE, numbers: [one] }} />);
    expect(screen.getByRole("link", { name: "Read its silent updates from your USCIS account" })).toHaveAttribute("href", "/uscis-account-reader");
    rerender(<YourGreenCard data={{ ...I485_FIELD_OFFICE, numbers: [{ ...one, grp: "approved" }] }} />);
    expect(screen.queryByRole("link", { name: /silent updates/ })).not.toBeInTheDocument();
  });

  it("marks the person's own side of the people-like-you bar, and a decided case on the decided side", () => {
    const side = (standing: "waiting" | "ahead" | "decided" | null) => {
      cleanup();
      render(<YourGreenCard data={{ ...I140_REGULAR, peers: { ...I140_REGULAR.peers!, share: 0.6, standing } }} />);
      return card("People like you").querySelector("[data-peer-side]")?.getAttribute("data-peer-side") ?? null;
    };
    expect(side("waiting")).toBe("waiting");
    expect(side("ahead")).toBe("decided");
    expect(side("decided")).toBe("decided");
    expect(side(null)).toBeNull();
  });

  it("folds the alerts behind their count, naming each one Your numbers doesn't show", () => {
    const at = { phone: false, telegram: false, href: "/settings?tab=notifications" };
    const number = I140_REGULAR.numbers[0]!.number;
    const alerts = [
      { ...at, label: `Receipt ${number}`, email: true },
      { ...at, label: "Acme", email: false },
    ];
    render(<YourGreenCard data={{ ...I140_REGULAR, alerts }} />);
    const region = screen.getByRole("region", { name: "Your alerts" });
    const line = region.querySelector("summary")!;
    expect(line.textContent).toBe("One alert on, one not on yet, also for Acme");
    expect(line.closest("details")).not.toHaveAttribute("open");
    expect(within(region).getByRole("link", { name: "Acme" })).toBeInTheDocument();
  });

  it("names two of the other alerts in the folded line and counts the rest in words", () => {
    const at = { email: true, phone: false, telegram: false, href: "/settings?tab=notifications" };
    const alerts = ["Acme", "Globex", "Initech", "Umbrella"].map((label) => ({ ...at, label }));
    render(<YourGreenCard data={{ ...I140_REGULAR, alerts }} />);
    const line = screen.getByRole("region", { name: "Your alerts" }).querySelector("summary")!;
    expect(line.textContent).toBe("Four alerts on, for Acme; Globex; and two more");
  });

  it("says how to turn alerts on when the person follows nothing yet", () => {
    render(<YourGreenCard data={{ ...I140_REGULAR, alerts: [] }} />);
    const alerts = screen.getByRole("region", { name: "Your alerts" });
    expect(within(alerts).getByRole("link", { name: "Your alert settings" })).toHaveAttribute("href", "/settings?tab=notifications");
  });
});

describe("Your green card: whether a pending USCIS step can be asked about yet", () => {
  const I485_LATER: StepInquiry = {
    step: "i485",
    form: "I-485",
    kind: "answer",
    answer: { kind: "later", cutoff: "2025-03-05", from: "2027-12-04", days: 356 },
    offices: [{ office: "FOD", label: "All Field Offices" }],
    published: "2026-12-09",
  };
  const words = "Your I-485 is under normal processing times. If you do not receive any correspondence by December 4, 2027,";

  it("says it in the I-485's own panel under the road", () => {
    // Act: the person's own step, the I-485, opens on its own.
    render(<YourGreenCard data={{ ...I485_FIELD_OFFICE, inquiries: [I485_LATER] }} />);
    // Assert
    const line = screen.getByTestId("inquiry-i485");
    expect(line.closest("#road-step-panel")).not.toBeNull();
    expect(line.textContent).toContain(words);
  });

  it("says it in the card under the journey map, which draws no road of its own", () => {
    render(<YourGreenCard data={{ ...I485_FIELD_OFFICE, inquiries: [I485_LATER] }} mapAbove />);
    const line = screen.getByTestId("inquiry-i485");
    expect(line.closest("section")).toHaveAttribute("aria-label", "Where you are");
    expect(line.textContent).toContain(words);
  });

  it("says nothing with nothing to say", () => {
    render(<YourGreenCard data={I485_FIELD_OFFICE} />);
    expect(screen.queryByTestId(/^inquiry-/)).toBeNull();
  });
});

/**
 * Dec 9 2026: the home gave a window only to a pending I-485's next step. Now the person's own step says when it should
 * end, each step ahead says when and what that rests on (or what to add for a date), the person's place in DOL's line
 * and in the green card line has its own part, and each number says where its days sit against the usual.
 */
describe("Your green card, dated", () => {
  it("says under the National Visa Center's answer whether it's getting slower, and links its page", () => {
    const week = (asOf: string, reviewedThrough: string, reviewLagDays: number) => ({ asOf, createdThrough: asOf, reviewedThrough, creationLagDays: 0, reviewLagDays });
    const readings = [week("2026-12-21", "2026-10-08", 74), week("2026-11-23", "2026-09-14", 70)];
    const nvc = nvcOwnDay({ caseStatus: "consular", greenCardPath: "consular", ds260SubmittedDate: "2026-11-10" }, readings, "2026-12-24")!;
    render(<YourGreenCard data={{ ...I140_REGULAR, nowLine: nvc.line, nowWindow: null, nvc }} />);
    expect(screen.getByText("4 days slower than a month ago")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try another day, and see every week" })).toHaveAttribute("href", "/nvc-processing-times#yours");
  });

  it("says under the person's step when it should end, then what comes next", () => {
    render(<WaitingAtDol />);
    expect(whole("Likely decided around Jan 12, 2027, between Dec 18, 2026 and Feb 9, 2027.")).toBeInTheDocument();
    expect(whole("Next: I-140, likely April to August 2027.")).toBeInTheDocument();
  });

  it("places the person in DOL's line and in the green card line, each figure with what it rests on, dated", () => {
    render(<WaitingAtDol />);
    const place = screen.getByRole("region", { name: "How you compare" });
    const dol = within(place).getByRole("heading", { name: "DOL's PERM line" }).closest("article")!;
    // DOL's analyst queue, drawn month by month as the case page draws it.
    expect(within(dol).getByText("Cases ahead of yours, by the month they were filed")).toBeInTheDocument();
    // How many are ahead is the answer card's figure: never printed a second time over the chart.
    expect(within(dol).queryByText("cases ahead of yours in line", { exact: false })).not.toBeInTheDocument();
    expect(whole("Counted from our check of DOL's case records on Dec 8, 2026. DOL decides about 620 cases a day.", dol)).toBeInTheDocument();
    expect(within(dol).getByRole("link", { name: "Your case's estimate, in full" })).toHaveAttribute("href", "/cases/sample-perm");
    const line = within(place).getByRole("heading", { name: "Visa availability, EB-2 India" }).closest("article")!;
    expect(within(line).getByText("41,000 to 58,000")).toBeInTheDocument();
    expect(within(line).getByRole("link", { name: "Visa availability, in full" })).toHaveAttribute("href", "/tools/i485-queue-position");
  });

  it("asks once, in place, for the fact a line and the next steps both want, and draws no empty card", async () => {
    render(<YourGreenCard data={I140_REGULAR} roadKey="c1" />);
    expect(within(screen.getByRole("region", { name: "How you compare" })).queryByRole("heading", { name: "Visa availability" })).not.toBeInTheDocument();
    const next = screen.getByRole("region", { name: "What's next" });
    // Its box loads when a case needs it.
    expect(await within(next).findAllByRole("combobox", {}, { timeout: 20_000 })).toHaveLength(1);
    fireEvent.click(within(next).getByRole("button", { name: "Save" }));
    expect(within(next).getByText("Choose one first.")).toBeInTheDocument();
    fireEvent.change(within(next).getByRole("combobox", { name: "Your country of birth" }), { target: { value: "IN" } });
    fireEvent.click(within(next).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ id: "c1", countryOfBirth: "IN" }));
    expect(await within(next).findByText("Saved to your case.")).toBeInTheDocument();
    expect(within(next).getByRole("heading", { name: "What's next" })).toHaveFocus();
  });

  it("adds the day the first form was filed on the case itself, and offers no button while it isn't in yet", () => {
    const lines = ["Your priority date is the day your I-140 is filed. Once that date is on your case, this shows whether your date is current."];
    const home = (asks: "filed" | "later") => <YourGreenCard data={{ ...I140_REGULAR, places: [{ ...I140_REGULAR.places![0]!, lines, asks }] }} roadKey="c1" />;
    const { rerender } = render(home("filed"));
    const next = screen.getByRole("region", { name: "What's next" });
    expect(whole(lines[0]!, next)).toBeInTheDocument();
    expect(within(next).getByRole("link", { name: "Add the date" })).toHaveAttribute("href", "/cases/c1?edit=1");
    rerender(home("later"));
    expect(whole(lines[0]!, next)).toBeInTheDocument();
    expect(within(next).queryByRole("link", { name: "Add the date" })).not.toBeInTheDocument();
  });

  it("says when each step ahead is likely, else how long it usually takes, else what it depends on", () => {
    render(<WaitingAtDol />);
    const next = screen.getByRole("region", { name: "What's next" });
    expect(whole("USCIS's medians and its 80% figure", next)).toBeInTheDocument();
    cleanup();
    render(<RegularI140 />);
    const undated = screen.getByRole("region", { name: "What's next" });
    expect(whole("Depends on your country of birth", undated)).toBeInTheDocument();
    expect(whole("Usually 6 to 8 months", undated)).toBeInTheDocument();
    expect(whole("USCIS's employment-based medians, the last four quarters", undated)).toBeInTheDocument();
    // A sample has no case to save to, so it asks for nothing.
    expect(within(undated).queryByRole("button", { name: "Save" })).not.toBeInTheDocument();
  });

  it("sets each number's own days against the usual for its form, the usual dated", () => {
    render(<WaitingAtDol />);
    const numbers = screen.getByRole("region", { name: "Your numbers" });
    expect(
      whole("238 days in, short of the 250 to 300 days that 8 in 10 of the PERM cases DOL decided on Dec 8, 2026 had waited.", numbers),
    ).toBeInTheDocument();
  });

  it("gives the sample no place in line: its dates aren't the person's", () => {
    render(<SampleOnly />);
    expect(screen.queryByRole("region", { name: "How you compare" })).not.toBeInTheDocument();
  });
});

/**
 * Dec 8 2026: a new account waiting on its own case holds only the sample case, and its dashboard opened on the case
 * manager's parts. Its home now draws the sample's road, says plainly it's a sample, and shows where each thing of the
 * person's own will go and how to add it.
 */
describe("Your green card, for a new account holding only the sample case", () => {
  it("marks the home as a sample and says whose road it is", () => {
    render(<SampleOnly />);
    expect(screen.getByRole("heading", { level: 1, name: "Your case" })).toBeInTheDocument();
    expect(screen.getByText("Sample")).toBeInTheDocument();
    expect(whole("The sample case is at recruitment, 40 days in.")).toBeInTheDocument();
    expect(screen.queryByText(/You're at/)).not.toBeInTheDocument();
    // The road's own words say it's the sample's too.
    expect(screen.getAllByRole("list", { name: "The sample case, step by step" }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Where the sample case is").length).toBeGreaterThan(0);
    expect(screen.queryByText("Where your case is")).not.toBeInTheDocument();
  });

  it("marks the sample in the site's ink, never lime: lime is the action and the picked option", () => {
    render(<SampleOnly />);
    expect(screen.getByText("Sample").className).not.toMatch(/\bbg-primary\b/);
  });

  it("offers one way to make it theirs: a case number, any kind, on the page that adds a case", () => {
    render(<SampleOnly />);
    const numbers = screen.getByRole("region", { name: "Your numbers" });
    expect(within(numbers).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(numbers).getByRole("link", { name: "Add a case number" })).toHaveAttribute("href", "/cases/new");
  });

  it("shows where alerts and people like them will be, and how to get there", () => {
    render(<SampleOnly />);
    const alerts = screen.getByRole("region", { name: "Your alerts" });
    expect(within(alerts).getByRole("link", { name: "Your alert settings" })).toHaveAttribute("href", "/settings?tab=notifications");
    // People like you shows only with its figures: no empty card asking for a receipt.
    expect(screen.queryByRole("heading", { name: "People like you" })).not.toBeInTheDocument();
  });

  it("offers its own short tour on a sample home, and only there", () => {
    const onTour = vi.fn();
    render(<SampleOnly onTour={onTour} />);
    fireEvent.click(screen.getByRole("button", { name: "Take a short tour" }));
    expect(onTour).toHaveBeenCalledTimes(1);
    cleanup();
    render(<I485AtFieldOffice onTour={onTour} />);
    expect(screen.queryByRole("button", { name: "Take a short tour" })).not.toBeInTheDocument();
  });

  it("marks the parts the waiting side's tour points at", () => {
    const { container } = render(<SampleOnly />);
    const onTour = tourPhasesFor("waiting").flatMap((p) => p.steps.map((s) => s.element));
    // "Add a case" is the page's own button; people like you is drawn only with its figures, which a sample has none of.
    for (const sel of ["[data-tour='gc-road']", "[data-tour='gc-numbers']"]) {
      expect(onTour).toContain(sel);
      expect(container.querySelector(sel), sel).not.toBeNull();
    }
  });
});
