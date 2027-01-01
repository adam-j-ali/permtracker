/**
 * A refused visa on the consulate's card: the last day the consulate has to look at new evidence with no new fee
 * (22 CFR 42.81(e)), before and after that day, and which grounds a waiver is named on.
 */
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CaseDetailData } from "../case-detail-types";

vi.mock("@/hooks/useConsularScheduling", () => ({ useConsularScheduling: () => ({ scheduling: null, failed: false }) }));

import { ConsularInterviewEstimateCard } from "../ConsularInterviewEstimateCard";

const show = (c: object) => render(<ConsularInterviewEstimateCard caseData={{ _id: "case1", consularInterviewDate: "2026-01-05", ...c } as unknown as CaseDetailData} />);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-23T17:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("a refused visa on the consulate's card", () => {
  it("names the ground and the last day for new evidence, and a waiver only where the law has one", () => {
    const { container, unmount } = show({ visaRefusalDate: "2026-01-05", visaRefusalGround: "misrepresentation" });
    expect(container).toHaveTextContent("Refused January 5, 2026: Fraud or misrepresentation, 212(a)(6)(C).");
    expect(container).toHaveTextContent("get the evidence to the consulate by January 5, 2027");
    expect(screen.getByRole("link", { name: /I-601/ })).toBeInTheDocument();
    unmount();
    show({ visaRefusalDate: "2026-01-05", visaRefusalGround: "public-charge" });
    expect(screen.queryByRole("link", { name: /I-601/ })).toBeNull();
  });

  it("says the year is over the day after it ends", () => {
    const { container, unmount } = show({ visaRefusalDate: "2025-12-23" });
    expect(container).toHaveTextContent("by December 23, 2026");
    unmount();
    expect(show({ visaRefusalDate: "2025-12-22" }).container).toHaveTextContent("ended December 22, 2026");
  });

  it("gives way to a visa or a later 221(g)", () => {
    const { container, unmount } = show({ visaRefusalDate: "2026-01-05", visaIssuedDate: "2026-06-01" });
    expect(container).not.toHaveTextContent("Refused");
    unmount();
    expect(show({ visaRefusalDate: "2026-01-05", consularAdminProcessingDate: "2026-08-01" }).container).not.toHaveTextContent("Refused");
  });
});

describe("a consulate holding no interviews", () => {
  it("gives no wait", () => {
    const at = (consularPost: string) => show({ consularPost, nvcDocumentarilyCompleteDate: "2026-06-01", consularInterviewDate: undefined }).container;
    expect(at("kabul")).toBeEmptyDOMElement();
    expect(at("mumbai")).toHaveTextContent("Reading the consulate");
  });
});
