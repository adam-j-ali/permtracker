import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { answerThenDate } from "../answerThenDate";

const said = (sentence: string) => render(<p>{answerThenDate(sentence, "FY2026 Q4")}</p>).container.querySelector("p")!;

describe("answerThenDate", () => {
  it("puts the quarter on its own line and keeps the sentence", () => {
    const p = said("Half were decided within 3 months in FY2026 Q4.");
    expect(p.textContent).toBe("Half were decided within 3 months in FY2026 Q4.");
    expect([...p.querySelectorAll("span.block")].map((s) => s.textContent)).toEqual(["Half were decided within 3 months", "in FY2026 Q4."]);
    expect(p.querySelector("span.whitespace-nowrap")?.textContent).toBe("3 months");
  });

  it("prints a sentence without the quarter once, unsplit", () => {
    const p = said("Half were decided within 3 months.");
    expect(p.textContent).toBe("Half were decided within 3 months.");
    expect(p.querySelector("span.block")).toBeNull();
  });
});
