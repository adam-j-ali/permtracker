/**
 * What each state pays: a bar a state in short pages, by cases or by pay, every percentile in the table, the states
 * whose pay jumps named; and the same list beside a map, one pick shared.
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { JobStates } from "@/components/entities/JobStates";
import type { MapEra } from "@/lib/stateMap";
import type { Ladder } from "@/lib/wageLadder";

import { StatePay } from "../StatePay";

const row = (state: string, n: number, base: number, jump = 1) => ({
  state, n, avg: base * 1.1,
  p5: base * 0.6, p10: base * 0.7, p25: base * 0.85, p50: base, p75: base * 1.2 * jump, p90: base * 1.4 * jump, p95: base * 1.6 * jump,
});

const ROWS = Array.from({ length: 20 }, (_, i) => row(`S${String.fromCharCode(65 + i)}`, 1000 - i * 10, 80_000 + i * 1000));

describe("StatePay", () => {
  const names = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>("ol > li")].map((li) => li.dataset.tip!.split("\n")[0]);

  it("draws every state a page at a time, busiest first, then by pay when asked", () => {
    const { container } = render(<StatePay rows={ROWS} nounPlural="cases" minCases={30} />);
    expect(names(container)).toHaveLength(16);
    expect(names(container)[0]).toBe("SA");
    fireEvent.click(screen.getAllByRole("button", { name: "Next page" })[0]!);
    expect(names(container)).toEqual(["SQ", "SR", "SS", "ST"]);
    fireEvent.click(screen.getByRole("button", { name: "Highest pay" }));
    expect(names(container)[0]).toBe("ST");
  });

  it("opens on the lowest and highest middle wage, from states with 100 cases or more", () => {
    const few = row("ZZ", 40, 300_000);
    const { container } = render(<StatePay rows={[...ROWS, few]} nounPlural="cases" minCases={30} />);
    expect(container.querySelector("[data-answer]")?.textContent).toBe("The middle wage runs from $80,000 in SA to $99,000 in ST.");
    fireEvent.click(screen.getByRole("button", { name: "Highest pay" }));
    // The small state is drawn, and its tails stay unsaid.
    const tip = container.querySelector<HTMLElement>('[data-tip^="ZZ"]')!.dataset.tip!;
    expect(tip).toContain("Half between");
    expect(tip).not.toContain("90%");
  });

  it("keeps the whole ladder in the table, the 10th and 90th included", () => {
    render(<StatePay rows={ROWS} nounPlural="cases" minCases={30} />);
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent?.trim());
    expect(headers).toEqual(["State", "Cases", "5th", "10th", "25th", "Median", "75th", "90th", "95th", "Average"]);
  });

  it("leaves the 10th and 90th out when no row carries them", () => {
    const five = ROWS.map(({ p10: _a, p90: _b, ...r }) => r);
    render(<StatePay rows={five} nounPlural="cases" minCases={30} />);
    const headers = screen.getAllByRole("columnheader").map((h) => h.textContent?.trim());
    expect(headers).not.toContain("10th");
  });

  it("names a state whose ladder jumps", () => {
    const rows = [row("GA", 900, 30_000, 3.5), ...ROWS.slice(1)];
    render(<StatePay rows={rows} nounPlural="cases" minCases={30} />);
    expect(screen.getAllByText(/two groups of jobs/).length).toBeGreaterThan(0);
  });

  it("is the page's #by-state anchor", () => {
    const { container } = render(<StatePay rows={ROWS} nounPlural="cases" minCases={30} />);
    expect(container.querySelector("#by-state")).toBeTruthy();
  });
});

describe("the table of every state, a page at a time", () => {
  it("keeps all 55 states in the table, shows 25, and offers the pager", () => {
    // Arrange
    const many = Array.from({ length: 55 }, (_, i) => row(`T${String(i).padStart(2, "0")}`, 2000 - i * 10, 70_000 + i * 500));
    // Act
    const { container } = render(<StatePay rows={many} nounPlural="cases" minCases={30} />);
    // Assert
    const body = container.querySelector("details tbody") as HTMLElement;
    expect(body.querySelectorAll("tr")).toHaveLength(55);
    expect(container.querySelector("details style")?.textContent).toContain(`#${body.id} > :nth-child(n+26)`);
    expect(screen.getByRole("navigation", { name: "Pages of states" })).toHaveTextContent("1 to 25 of 55 states");
  });
});

describe("JobStates", () => {
  const ladder = (state: string, count: number, p50: number): Ladder => ({
    label: state, key: state, count, p5: p50 * 0.6, p10: p50 * 0.7, p25: p50 * 0.8, p50, p75: p50 * 1.2, p90: p50 * 1.4, p95: p50 * 1.5, mean: p50,
  });
  const pay = [ladder("CA", 900, 160_000), ladder("TX", 500, 120_000)];
  const era: MapEra = {
    id: "current", label: "since FY2024", choice: "", total: 1400,
    states: [
      { state: "CA", n: 900, certified: 890, denied: 10 },
      { state: "TX", n: 500, certified: 490, denied: 10 },
    ],
  };

  it("marks a state picked on the map in the list, and one picked in the list on the map", () => {
    const { container } = render(<JobStates eras={[era]} pay={pay} />);
    const bar = (name: string) => within(container.querySelector("ol") as HTMLElement).getByRole("button", { name: new RegExp(name) });
    const shape = (s: string) => container.querySelector(`path[data-state="${s}"]`)!;
    fireEvent.click(shape("TX"));
    expect(bar("Texas")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(bar("California"));
    expect(shape("CA")).toHaveAttribute("aria-pressed", "true");
    expect(bar("Texas")).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(bar("California"));
    expect(shape("CA")).toHaveAttribute("aria-pressed", "false");
  });

  it("keeps every percentile in the table behind the bars", () => {
    const { container } = render(<JobStates eras={[era]} pay={pay} />);
    const table = container.querySelector("table")!.textContent!;
    for (const v of ["$96,000", "$112,000", "$128,000", "$192,000", "$224,000", "$240,000"]) expect(table).toContain(v);
  });

  it("shows plain bars for a job without a map", () => {
    const { container } = render(<JobStates eras={[]} pay={pay} />);
    expect(container.querySelectorAll("ol > li")).toHaveLength(2);
    expect(container.querySelector("ol button")).toBeNull();
  });
});
