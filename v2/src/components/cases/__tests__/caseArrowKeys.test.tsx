// @vitest-environment jsdom
/**
 * The keys of the case list and the card grid: arrows move between cases, and Enter on a card's link is left to the
 * link, never taken by the drag library.
 */
import { DndContext, KeyboardSensor, useSensor, useSensors } from "@dnd-kit/core";
import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { onCaseArrowKeys } from "../caseArrowKeys";

vi.mock("../CaseCard", () => ({ CaseCard: () => <a data-case-open href="#a">Acme</a>, caseCardTitleId: (id: string) => id }));
const { SortableCaseCard } = await import("../SortableCaseCard");

/** Four cases in two columns, each link's place set by hand: jsdom lays nothing out. */
function Grid() {
  return (
    <div onKeyDown={onCaseArrowKeys}>
      {[0, 1, 2, 3].map((i) => (
        <a
          key={i}
          data-case-open
          href={`#${i}`}
          ref={(el) => {
            if (el) el.getBoundingClientRect = () => ({ top: Math.floor(i / 2) * 100, left: (i % 2) * 300 }) as DOMRect;
          }}
        >
          {`case ${i}`}
        </a>
      ))}
      <input aria-label="note" />
    </div>
  );
}

describe("onCaseArrowKeys", () => {
  it("moves through the cases with the arrows, and up and down keep to the column", () => {
    const { getByText } = render(<Grid />);
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    getByText("case 1").focus();
    press("ArrowDown");
    expect(document.activeElement).toBe(getByText("case 3"));
    press("ArrowUp");
    expect(document.activeElement).toBe(getByText("case 1"));
    press("ArrowLeft");
    expect(document.activeElement).toBe(getByText("case 0"));
    press("ArrowRight");
    expect(document.activeElement).toBe(getByText("case 1"));
  });

  it("leaves keys pressed outside a case's link alone", () => {
    const { getByLabelText } = render(<Grid />);
    expect(fireEvent.keyDown(getByLabelText("note"), { key: "ArrowDown" })).toBe(true);
  });
});

describe("Enter on a card's link", () => {
  function Board() {
    const sensors = useSensors(useSensor(KeyboardSensor));
    return (
      <DndContext sensors={sensors}>
        <SortableCaseCard case={{ _id: "a" } as never} />
      </DndContext>
    );
  }

  it("opens the case: the drag library doesn't take the key", () => {
    const { getByText } = render(<Board />);
    expect(fireEvent.keyDown(getByText("Acme"), { key: "Enter", code: "Enter" })).toBe(true);
  });
});
