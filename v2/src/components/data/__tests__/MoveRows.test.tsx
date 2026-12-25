import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MoveRows } from "../MoveRows";

describe("counts that rose or fell", () => {
  it("runs a fall left of the line and a rise right of it, on one scale", () => {
    const { container } = render(
      <MoveRows label="Moves" rows={[{ key: "a", label: "India, EB-2", from: 100, to: 400 }, { key: "b", label: "China, EB-3", from: 150, to: 50 }, { key: "c", label: "Mexico, EB-3", from: 5, to: 5 }]} />,
    );
    const bar = (i: number) => container.querySelectorAll("li")[i]!.querySelector<HTMLElement>("[class*=bg-chart]");
    expect([bar(0)!.style.left, bar(0)!.style.width]).toEqual(["25%", "75%"]);
    expect([bar(1)!.style.left, bar(1)!.style.width]).toEqual(["0%", "25%"]);
    expect(bar(2)).toBeNull();
    expect(container.textContent).toContain("+300");
    expect(container.textContent).toContain("−100");
  });

  it("draws nothing where nothing moved", () => {
    expect(render(<MoveRows label="Moves" rows={[{ key: "a", label: "India", from: 1, to: 1 }]} />).container.innerHTML).toBe("");
  });
});
