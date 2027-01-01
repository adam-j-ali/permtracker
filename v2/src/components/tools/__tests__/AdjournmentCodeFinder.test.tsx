// @vitest-environment jsdom
/** The table of EOIR's codes: all 60 in the page, found by code, name or effect. */
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { AdjournmentCodeFinder } from "../AdjournmentCodeFinder";

const search = (q: string) => fireEvent.change(screen.getByRole("searchbox"), { target: { value: q } });
const shown = () => screen.queryAllByRole("rowheader").map((c) => c.textContent!.trim());

describe("the adjournment codes", () => {
  it("keeps all 60 in the page, each once, and shows a page of them", () => {
    const { container } = render(<AdjournmentCodeFinder />);
    expect(container.querySelectorAll("tbody tr")).toHaveLength(60);
    expect(shown().length).toBeLessThan(60);
  });
  it("finds one by its code, its name or what it does", () => {
    render(<AdjournmentCodeFinder />);
    search("8A");
    expect(shown()).toEqual(["8A"]);
    expect(screen.getByRole("row", { name: /^8A .* Stops the clock, or keeps the clock running if the judge moved the case to another court/ })).toBeInTheDocument();
    search("fingerprint");
    expect(shown()).toEqual(["36"]);
    search("stops the clock");
    expect(shown()).toHaveLength(7);
  });
  it("says so when nothing matches", () => {
    render(<AdjournmentCodeFinder />);
    search("zzz");
    expect(screen.getByText("0 of 60 codes match")).toBeInTheDocument();
    expect(shown()).toEqual([]);
  });
});
