import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ComparisonTable } from "../ComparisonTable";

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
});
