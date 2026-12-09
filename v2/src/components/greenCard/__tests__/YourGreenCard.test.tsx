// @vitest-environment jsdom
import { composeStories } from "@storybook/react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { tourPhasesFor } from "@/lib/onboarding/constants";
import { EXAMPLE_ONLINE_RECEIPT } from "@/lib/uscis/exampleReceipts";

import { I140_REGULAR } from "../samples";
import { YourGreenCard } from "../YourGreenCard";
import * as stories from "../YourGreenCard.stories";

const { WaitingAtDol, RegularI140, I485AtFieldOffice, ConsulatePaused, SampleOnly } = composeStories(stories);

/** Text whose program names sit in KeepWhole spans: matched on the whole element's text. */
const whole = (text: string, root: HTMLElement = document.body) =>
  within(root).getAllByText((_, el) => el?.textContent === text && !Array.from(el.children).some((c) => c.textContent === text))[0]!;

/**
 * "Your green card" for four sample people: each opens with where the person is and for how long, lights their step on
 * the road with the next step's window under it, lists their numbers with the one line that places each, and says what's
 * next and what they follow. A part with nothing to say (no step to do now) isn't drawn.
 */
describe("Your green card", () => {
  it("opens with the step and how long, and lights it on the road with what's next", () => {
    render(<I485AtFieldOffice />);
    expect(screen.getByRole("heading", { level: 1, name: "Your green card" })).toBeInTheDocument();
    expect(whole("You're at the I-485, 210 days in.")).toBeInTheDocument();
    expect(whole("Next: your interview or approval, likely February to May 2027.")).toBeInTheDocument();
  });

  it("lists each number with its status, since when, and the line that places it", () => {
    render(<I485AtFieldOffice />);
    const numbers = screen.getByRole("region", { name: "Your numbers" });
    expect(within(numbers).getByRole("link", { name: EXAMPLE_ONLINE_RECEIPT })).toHaveAttribute("href", "/uscis-case-status");
    expect(within(numbers).getAllByText(/Case Was Transferred And A New Office Has Jurisdiction/).length).toBeGreaterThan(0);
    expect(whole("USCIS has decided at least half the I-485s filed through March (52%). Yours was filed in May.", numbers)).toBeInTheDocument();
    // The receipt's road folds away, closed, with how many statuses it holds.
    const road = within(numbers).getByText("Its road so far: 3 statuses");
    expect(road.closest("details")).not.toHaveAttribute("open");
  });

  it("says what's next in order, people like you with every source named, and what the person follows", () => {
    render(<RegularI140 />);
    const next = screen.getByRole("region", { name: "What's next" });
    expect(within(next).getAllByRole("listitem")).toHaveLength(2);
    const peers = screen.getByRole("region", { name: "People like you" });
    // Every kind of source in its own row, named as the site names it, open on the page.
    for (const name of ["The agency", "Our count", "People's reports"]) expect(within(peers).getByText(name)).toBeInTheDocument();
    const agency = within(peers).getByText((_, el) => el?.tagName === "DD" && /8 in 10 EB-2/.test(el.textContent ?? ""));
    expect(agency.closest("details")).toBeNull();
    expect(within(screen.getByRole("region", { name: "Your alerts" })).getByText("By email and Telegram")).toBeInTheDocument();
  });

  it("leaves out a part with nothing to say", () => {
    render(<WaitingAtDol />);
    expect(screen.queryByRole("region", { name: "To do now" })).not.toBeInTheDocument();
    render(<ConsulatePaused />);
    expect(screen.getAllByText(/Your interview letter/).length).toBeGreaterThan(0);
  });

  it("hides people like you for a home that holds a receipt but no month to place it in, as before", () => {
    render(<YourGreenCard data={{ ...I140_REGULAR, peers: null }} />);
    expect(screen.queryByRole("region", { name: "People like you" })).not.toBeInTheDocument();
  });

  it("says how to turn alerts on when the person follows nothing yet", () => {
    render(<YourGreenCard data={{ ...I140_REGULAR, alerts: [] }} />);
    const alerts = screen.getByRole("region", { name: "Your alerts" });
    expect(within(alerts).getByRole("link", { name: "Your alert settings" })).toHaveAttribute("href", "/settings#notifications");
  });
});

/**
 * Dec 9 2026: the home gave a window only to a pending I-485's next step. Now the person's own step says when it should
 * end, each step ahead says when and what that rests on (or what to add for a date), the person's place in DOL's line
 * and in the green card line has its own part, and each number says where its days sit against the usual.
 */
describe("Your green card, dated", () => {
  it("says under the person's step when it should end, then what comes next", () => {
    render(<WaitingAtDol />);
    expect(whole("Likely decided around Jan 12, 2027, between Dec 18, 2026 and Feb 9, 2027.")).toBeInTheDocument();
    expect(whole("Next: I-140, likely April to August 2027.")).toBeInTheDocument();
  });

  it("places the person in DOL's line and in the green card line, each figure with what it rests on, dated", () => {
    render(<WaitingAtDol />);
    const place = screen.getByRole("region", { name: "Your place in line" });
    const dol = within(place).getByRole("heading", { name: "DOL's PERM line" }).closest("article")!;
    // DOL's analyst queue, drawn month by month as the case page draws it.
    expect(within(dol).getByText("cases ahead of yours in line", { exact: false })).toBeInTheDocument();
    expect(whole("Counted from our check of DOL's case records on Dec 8, 2026. DOL decides about 620 cases a day.", dol)).toBeInTheDocument();
    expect(within(dol).getByRole("link", { name: "Your case's estimate, in full" })).toHaveAttribute("href", "/cases/sample-perm");
    const line = within(place).getByRole("heading", { name: "The green card line, EB-2 India" }).closest("article")!;
    expect(within(line).getByText("41,000 to 58,000")).toBeInTheDocument();
    expect(within(line).getByRole("link", { name: "The green card line, in full" })).toHaveAttribute("href", "/tools/green-card-line");
  });

  it("says what to add when a line can't place the person, with no figure", () => {
    render(<RegularI140 />);
    const line = within(screen.getByRole("region", { name: "Your place in line" })).getByRole("heading", { name: "The green card line" }).closest("article")!;
    expect(whole("Add your country of birth to the case, and this shows your place in the green card line.", line)).toBeInTheDocument();
  });

  it("says what each step ahead's window rests on, or why there's none", () => {
    render(<WaitingAtDol />);
    const next = screen.getByRole("region", { name: "What's next" });
    expect(whole("USCIS's medians and its 80% figure", next)).toBeInTheDocument();
    cleanup();
    render(<RegularI140 />);
    expect(whole("Add your country of birth to the case to date this step.", screen.getByRole("region", { name: "What's next" }))).toBeInTheDocument();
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
    expect(screen.queryByRole("region", { name: "Your place in line" })).not.toBeInTheDocument();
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
    expect(screen.getByRole("heading", { level: 1, name: "Your green card" })).toBeInTheDocument();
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

  it("offers the two ways to make it theirs: a USCIS receipt, or their PERM case", () => {
    render(<SampleOnly />);
    const numbers = screen.getByRole("region", { name: "Your numbers" });
    expect(within(numbers).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(numbers).getByRole("link", { name: "Add a USCIS receipt" })).toHaveAttribute("href", "/dashboard#add-receipt");
    expect(within(numbers).getByRole("link", { name: "Add your PERM case" })).toHaveAttribute("href", "/dashboard#add-receipt");
  });

  it("shows where alerts and people like them will be, and how to get there", () => {
    render(<SampleOnly />);
    const alerts = screen.getByRole("region", { name: "Your alerts" });
    expect(within(alerts).getByRole("link", { name: "Your alert settings" })).toHaveAttribute("href", "/settings#notifications");
    const peers = screen.getByRole("region", { name: "People like you" });
    expect(within(peers).getByRole("link", { name: "USCIS processing times" })).toHaveAttribute("href", "/uscis-processing-times");
    expect(within(peers).getByRole("link", { name: "Reported green card timelines" })).toHaveAttribute("href", "/green-card-timelines");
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

  it("marks every part the waiting side's tour points at", () => {
    const { container } = render(<SampleOnly />);
    const onHome = tourPhasesFor("waiting")
      .flatMap((p) => p.steps.map((s) => s.element))
      .filter((sel) => sel !== "[data-tour='add-receipt']");
    expect(onHome.length).toBeGreaterThanOrEqual(4);
    for (const sel of onHome) expect(container.querySelector(sel), sel).not.toBeNull();
  });
});
