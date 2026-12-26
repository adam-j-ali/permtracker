// @vitest-environment jsdom
/**
 * The step pages' one layout: its five parts always in one order, whatever order a page writes its slots in, and the
 * pick's controls writing every choice to the address, the figures and the pictures following the address.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { packSeries, type SeriesInput } from "@/lib/step/record";
import { PERM_STEP } from "@/lib/step/schemes";

const replace = vi.fn();
const push = vi.fn();
const address = vi.hoisted(() => ({ query: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(address.query),
  useRouter: () => ({ replace, push }),
  usePathname: () => "/perm-queue",
}));
vi.mock("@/components/entities/Chapters", () => ({ ChapterNav: () => null }));

const { StepPage } = await import("../StepPage");
const { StepPickPanel, StepPictures } = await import("../StepPick");

const TODAY = "2026-12-02";
const decided: SeriesInput = {
  key: "decided",
  width: 3,
  first: "2007-10-01",
  last: "2026-12-01",
  dayFrom: "2024-01-01",
  workdays: true,
  valueOn: (day) => {
    const wd = new Date(`${day}T12:00:00Z`).getUTCDay();
    return wd === 0 || wd === 6 ? [0, 0, 1] : [100, 5, 2];
  },
  soFar: { day: TODAY, asOf: Date.parse("2026-12-02T14:41:00Z"), values: [40, 1, 0], sameHour: [{ day: "2026-12-01", values: [35, 2, 1] }] },
};
const filed: SeriesInput = { ...decided, key: "filed", width: 1, first: "2019-10-01", workdays: false, valueOn: () => [30], soFar: null };
const records = [packSeries(decided), packSeries(filed)] as const;
const panel = () => render(<StepPickPanel scheme={PERM_STEP} records={records} today={TODAY} />);
// Every choice goes to the address through the browser's history, never a router navigation that loads the page again.
const replaceState = vi.spyOn(window.history, "replaceState");
const lastPatch = () => {
  const href = String(replaceState.mock.calls.at(-1)?.[2] ?? "");
  return new URLSearchParams(href.split("?")[1] ?? "");
};

beforeEach(() => {
  address.query = "";
  replace.mockClear();
  push.mockClear();
  replaceState.mockClear();
});

describe("StepPage", () => {
  it("places its five parts in one order, whatever order the slots are written in", () => {
    const { container } = render(
      <StepPage
        title="A step"
        lead="Its answer."
        end={<p>The end</p>}
        sources={<p>Sources part</p>}
        questions={<p>Questions part</p>}
        how={<p>How part</p>}
        pictures={<p>Pictures part</p>}
        pick={<p>Pick part</p>}
        now={<p>Now part</p>}
        yourCase={<p>Case part</p>}
      />,
    );
    const text = container.textContent ?? "";
    const order = ["Case part", "Now part", "Pick part", "Pictures part", "How part", "Questions part", "Sources part", "The end"].map((t) =>
      text.indexOf(t),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect([...container.querySelectorAll("[data-step-part]")].map((el) => el.getAttribute("data-step-part"))).toEqual([
      "your-case",
      "right-now",
      "pick",
      "pictures",
      "explanations",
    ]);
  });

  it("keeps its order when a search draws the case box and its list around the middle", () => {
    const { container } = render(
      <StepPage
        title="A step"
        lead="Its answer."
        yourCase={<p>Never drawn</p>}
        around={(middle) => (
          <>
            <p>Search part</p>
            {middle}
            <p>List part</p>
          </>
        )}
        now={<p>Now part</p>}
        pick={<p>Pick part</p>}
        pictures={<p>Pictures part</p>}
        how="h"
        questions="q"
        sources={<p>Sources part</p>}
      />,
    );
    const text = container.textContent ?? "";
    const order = ["Search part", "Now part", "Pick part", "Pictures part", "List part", "Sources part"].map((t) => text.indexOf(t));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(text).not.toContain("Never drawn");
    expect([...container.querySelectorAll("[data-step-part]")].map((el) => el.getAttribute("data-step-part"))).toEqual([
      "your-case",
      "right-now",
      "pick",
      "pictures",
      "explanations",
    ]);
  });

  it("folds the explanations at the foot, each under its own anchor", () => {
    const { container } = render(
      <StepPage title="t" lead="l" yourCase={null} now={null} pick={null} pictures={null} how="h" questions="q" sources="s" />,
    );
    for (const id of ["how", "questions", "sources"]) expect(container.querySelector(`#${id} details`), id).not.toBeNull();
    expect([...container.querySelectorAll("details summary")].map((s) => s.textContent?.trim())).toEqual([
      "How this works",
      "Questions",
      "Sources and dates",
    ]);
  });

  it("is the PERM board's layout, every old anchor kept", () => {
    const board = readFileSync(join(process.cwd(), "src/components/board/perm/PermBoard.tsx"), "utf8");
    expect(board).toContain("<StepPage");
    for (const id of ['id="months"', 'id="month-alert"', 'data-embed="perm-queue"']) expect(board).toContain(id);
    // #now is the strip's own (BoardParts.tsx); #today, #decisions, #filings and #wait are the sections' own.
    expect(readFileSync(join(process.cwd(), "src/components/board/perm/BoardParts.tsx"), "utf8")).toContain('id="now"');
  });
});

describe("StepPickPanel", () => {
  it("opens on the last whole month, compared with the month before, with a card for each measure", () => {
    panel();
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Nov 2026, compared with Oct 2026");
    expect(screen.getByRole("button", { name: "Month" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Previous" }).getAttribute("aria-pressed")).toBe("true");
    const cards = document.querySelectorAll("[data-measure]");
    expect([...cards].map((c) => c.getAttribute("data-measure"))).toEqual(["certified", "denied", "withdrawn", "filed"]);
    // Nov 2026 holds 19 working days and Oct 21, so the change is per working day.
    expect(cards[0]!.textContent).toContain("a working day");
    // Why a recent count still moves is said once under the cards, so a card holds two lines at most.
    expect(cards[3]!.textContent).not.toContain("still growing");
    expect(screen.getByText(/^Filed: still growing/)).toBeTruthy();
  });

  it("writes a grain, a period and a comparison to the address", () => {
    panel();
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(Object.fromEntries(lastPatch())).toMatchObject({ pick: "day", at: "2026-11-30" });
    fireEvent.click(screen.getByRole("button", { name: "A year before" }));
    expect(lastPatch().get("vs")).toBe("year");
    fireEvent.click(screen.getByRole("button", { name: /^Earlier/ }));
    expect(Object.fromEntries(lastPatch())).toMatchObject({ pick: "month", at: "2026-10" });
    expect(replace).not.toHaveBeenCalled();
  });

  it("reads a range from the address, turned around, and offers two dates", () => {
    address.query = "pick=range&at=2026-11-20..2026-11-02";
    panel();
    expect(screen.getByRole("status").textContent).toMatch(/backwards/);
    expect((screen.getByLabelText("The period: From") as HTMLInputElement).value).toBe("2026-11-02");
    expect((screen.getByLabelText("The period: To") as HTMLInputElement).value).toBe("2026-11-20");
  });

  it("sets today beside yesterday to the same time, and says so", () => {
    address.query = "pick=day&at=2026-12-02";
    panel();
    expect(document.body.textContent).toMatch(/counted to the same time/);
    expect(document.querySelector('[data-measure="certified"]')?.textContent).toContain("40");
  });

  it("says how many working days a count leaves out, so a short count never reads as the whole period", () => {
    const holed = packSeries({ ...decided, valueOn: (day) => (day >= "2026-11-02" && day <= "2026-11-03" ? null : [100, 5, 2]) });
    render(<StepPickPanel scheme={PERM_STEP} records={[holed, records[1]]} today={TODAY} />);
    expect(document.querySelector('[data-measure="certified"]')?.textContent).toContain("2 working days not counted");
    expect(document.querySelector('[data-measure="filed"]')?.textContent).not.toContain("not counted");
  });

  it("offers another period to pick when comparing with another", () => {
    address.query = "pick=month&at=2026-11&vs=other&other=2026-02";
    panel();
    expect((screen.getByLabelText("Compared with: Month") as HTMLSelectElement).value).toBe("2");
    expect(screen.getByRole("heading", { level: 3 }).textContent).toBe("Nov 2026, compared with Feb 2026");
  });

  it("says a weekend day is outside DOL's working week, and keeps what it decided", () => {
    address.query = "pick=day&at=2026-11-28";
    panel();
    expect(document.body.textContent).toMatch(/Nov 28, 2026 was a Saturday, outside DOL's working week/);
    // Every record is set beside the one day the heading names, the filings too.
    expect(document.body.textContent).toContain("Saturday, Nov 28, 2026 against Saturday, Nov 21, 2026, each counted whole.");
    expect(document.body.textContent).not.toMatch(/Filed:.*Nov 27/);
    expect(document.querySelector('[data-measure="withdrawn"]')?.textContent).toContain("1");
  });
});

describe("StepPictures", () => {
  it("draws each record, with the ways on: share, the full search, the numbers", () => {
    address.query = "pick=month&at=2026-12";
    render(<StepPictures scheme={PERM_STEP} records={records} today={TODAY} />);
    const pictures = document.querySelectorAll("[data-picture]");
    expect([...pictures].map((p) => p.getAttribute("data-picture"))).toEqual(["decided", "filed"]);
    const first = within(pictures[0] as HTMLElement);
    expect(first.getByRole("button", { name: /Share this picture/ })).toBeTruthy();
    expect(first.getByRole("link", { name: /See these cases in the full search/ }).getAttribute("href")).toBe(
      "/case-search?programs=perm&decided=2026-12",
    );
    expect(first.getByText("See the numbers")).toBeTruthy();
    // Today's column is hatched and says so.
    expect(pictures[0]!.textContent).toMatch(/Today, so far, as of 9:41 AM ET/);
  });

  it("makes a tapped column the pick, by its address, with no page load", () => {
    address.query = "pick=month&at=2026-11&vs=year";
    const pushState = vi.spyOn(window.history, "pushState");
    render(<StepPictures scheme={PERM_STEP} records={records} today={TODAY} />);
    const bar = document.querySelector('[data-picture="decided"] [data-bar="2026-11-30"]');
    expect(bar?.getAttribute("data-href")).toBe("/perm-queue?pick=day&at=2026-11-30&vs=year#pick");
    // The arrow keys reach the first column, Enter picks it.
    const chart = within(document.querySelector('[data-picture="decided"]') as HTMLElement).getByRole("group", { name: /Decided each/ });
    fireEvent.keyDown(chart, { key: "ArrowRight" });
    fireEvent.keyDown(chart, { key: "Enter" });
    expect(String(pushState.mock.calls.at(-1)?.[2])).toMatch(/\?pick=day&at=2026-11-0\d&vs=year#pick$/);
    expect(push).not.toHaveBeenCalled();
    pushState.mockRestore();
  });

  it("reads a column on a finger's first tap, however long it rests there, and picks it on the second", () => {
    vi.useFakeTimers();
    address.query = "pick=month&at=2026-11&vs=year";
    const pushState = vi.spyOn(window.history, "pushState");
    try {
      render(<StepPictures scheme={PERM_STEP} records={records} today={TODAY} />);
      const bar = document.querySelector('[data-picture="decided"] [data-bar="2026-11-30"]')!;
      const tap = () => {
        fireEvent.pointerDown(bar, { pointerType: "touch", pointerId: 1, clientX: 50 });
        act(() => void vi.advanceTimersByTime(200));
        fireEvent.pointerUp(bar, { pointerType: "touch", pointerId: 1, clientX: 50 });
      };
      tap();
      expect(bar.hasAttribute("data-tip-active")).toBe(true);
      expect(pushState).not.toHaveBeenCalled();
      tap();
      expect(String(pushState.mock.calls.at(-1)?.[2])).toContain("pick=day&at=2026-11-30");
    } finally {
      pushState.mockRestore();
      vi.useRealTimers();
    }
  });
});
