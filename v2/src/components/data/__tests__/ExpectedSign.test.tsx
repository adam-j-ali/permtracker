import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ExpectedSign } from "../ExpectedSign";

const TODAY = "2026-12-27";
const sign = (w: Parameters<typeof ExpectedSign>[0]["w"], stage?: "late") => render(<ExpectedSign w={w} today={TODAY} {...(stage ? { stage } : {})} />).container;

describe("ExpectedSign", () => {
  it("says each stage in words with its picture, and counts the days off it", () => {
    const soon = sign({ opens: "2027-01-08", to: "2027-01-30" });
    expect(soon).toHaveTextContent(/^Expected soon First likely day in 12 days$/);
    expect(soon.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(sign({ opens: "2026-12-28", to: "2027-01-09" })).toHaveTextContent(/^Could come any day now$/);
    expect(sign({ to: "2026-12-26" })).toHaveTextContent(/^Later than expected 1 day past the last likely day$/);
    expect(sign(null, "late")).toHaveTextContent(/^Later than expected$/);
  });

  it("draws nothing while the day is far, or with none", () => {
    expect(sign({ opens: "2027-06-01", to: "2027-07-01" })).toBeEmptyDOMElement();
    expect(sign({ to: "2027-01-01" })).toBeEmptyDOMElement();
    expect(sign(null)).toBeEmptyDOMElement();
  });
});
