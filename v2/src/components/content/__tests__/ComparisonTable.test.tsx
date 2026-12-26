import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ComparisonTable } from "../ComparisonTable";
import { MdxTable } from "../MdxTable";

describe("an article's comparison table", () => {
  it("keeps a form name in a cell or a header on one line, on a phone too", () => {
    const { container } = render(
      <ComparisonTable headers={["Where your I-140 is", "What holds"]} rows={[["Filed", "The 180-day window to file the I-140 keeps running."]]} />,
    );
    const whole = [...container.querySelectorAll("span.whitespace-nowrap")].map((s) => s.textContent);
    expect(whole).toEqual(["I-140", "I-140"]);
    expect(container.textContent).toContain("The 180-day window to file the I-140 keeps running.");
  });

  it("leaves a cell that's already a node as its caller built it", () => {
    const { container } = render(<ComparisonTable headers={["A"]} rows={[[<em key="x">I-485 now</em>]]} />);
    expect(container.querySelector("em")?.textContent).toBe("I-485 now");
  });

  it("stacks a table of sentences on a phone, each cell after its column's name, and keeps it a table to a screen reader", () => {
    const { container, getAllByRole } = render(
      <ComparisonTable
        headers={["Section", "What it holds", "Worth knowing"]}
        rows={[["A. Employer", "Legal name, address, tax number, size", "Asks whether you own part of the company"]]}
      />,
    );
    expect(container.querySelector("table")?.hasAttribute("data-stack")).toBe(true);
    expect([...container.querySelectorAll("td")].map((c) => c.getAttribute("data-label"))).toEqual([null, "What it holds: ", "Worth knowing: "]);
    expect(getAllByRole("cell")).toHaveLength(3);
  });

  it("leaves a table of figures a table, and two columns alone", () => {
    const figures = render(<ComparisonTable headers={["Month", "Decided", "Waiting"]} rows={[["May 2026", "5,120", "3,990"]]} />);
    expect(figures.container.querySelector("[data-stack]")).toBeNull();
    const two = render(<ComparisonTable headers={["Step", "What it means"]} rows={[["Filed", "A long sentence about what filing means here"]]} />);
    expect(two.container.querySelector("[data-stack]")).toBeNull();
  });

  it("names the column of a first cell that's only a date", () => {
    const { container } = render(
      <ComparisonTable headers={["Determination date", "What DOL prints", "Counted from the next day"]} rows={[["Monday, March 2, 2026", "Friday, August 28, 2026, on the form", "Saturday, August 29, 2026, never printed"]]} />,
    );
    expect(container.querySelector("td")?.getAttribute("data-label")).toBe("Determination date: ");
  });

  it("does the same for a table written in Markdown", () => {
    const { container } = render(
      <MdxTable>
        <thead>
          <tr>
            <th>Form</th>
            <th>Who files the I-140</th>
            <th>Why it matters?</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <strong>EB-2</strong>
            </td>
            <td>The employer, on paper or online</td>
            <td>The priority date comes from the PERM filing</td>
          </tr>
        </tbody>
      </MdxTable>,
    );
    expect([...container.querySelectorAll("td")].map((c) => c.getAttribute("data-label"))).toEqual([null, "Who files the I\u2011140: ", "Why it matters? "]);
    expect(container.querySelector("strong")?.textContent).toBe("EB-2");
  });

  it("reads the first column as row headings when nothing stands over it, and leaves the corner blank", () => {
    const own = render(<ComparisonTable headers={["", "L-1A", "EB-1C"]} rows={[["What it is", "A temporary work visa", "A green card"]]} />);
    const written = render(
      <MdxTable>
        <thead>
          <tr>
            <th />
            <th>Audit</th>
            <th>RFI</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Deadline</td>
            <td>30 days</td>
            <td>On the letter</td>
          </tr>
        </tbody>
      </MdxTable>,
    );
    for (const [table, name] of [[own, "What it is"], [written, "Deadline"]] as const) {
      expect([...table.container.querySelectorAll("th")].filter((th) => !th.textContent?.trim())).toEqual([]);
      expect(table.container.querySelector("tbody th[scope=row]")?.textContent?.trim()).toBe(name);
    }
  });
});
