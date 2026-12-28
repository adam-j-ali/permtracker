import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import PrintableChecklist from "@/components/content/PrintableChecklist";

function show(lines: string[]) {
  return render(
    <PrintableChecklist title="Recruitment">
      <ul>
        {lines.map((line) => (
          <li key={line}>
            <label>
              <input type="checkbox" /> {line}
            </label>
          </li>
        ))}
      </ul>
    </PrintableChecklist>,
  );
}

const ticked = () => screen.getAllByRole<HTMLInputElement>("checkbox").map((box) => box.checked);

describe("PrintableChecklist", () => {
  afterEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("counts a tick, keeps it for the next visit and starts over on Clear", () => {
    const first = show(["Job order", "Sunday ads"]);
    fireEvent.click(screen.getByLabelText("Sunday ads"));
    expect(screen.getByText("1/2 done")).toBeTruthy();
    first.unmount();

    show(["Job order", "Sunday ads"]);
    expect(ticked()).toEqual([false, true]);
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(ticked()).toEqual([false, false]);
    expect(screen.getByText("0/2 done")).toBeTruthy();
  });

  it("starts clean when the list has gained or lost a line, so no tick lands on the wrong one", () => {
    const first = show(["Job order", "Sunday ads"]);
    fireEvent.click(screen.getByLabelText("Job order"));
    first.unmount();

    show(["Notice of filing", "Job order", "Sunday ads"]);
    expect(ticked()).toEqual([false, false, false]);
  });
});
