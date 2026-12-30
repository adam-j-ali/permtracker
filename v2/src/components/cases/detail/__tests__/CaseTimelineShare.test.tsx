import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import { CaseTimelineShare } from "../CaseTimelineShare";

const seen: unknown[] = [];
vi.mock("@/components/community/ShareTimeline", () => ({
  ShareTimeline: (props: { prefill: unknown; sharePath: string }) => {
    seen.push(props);
    return <p>{`The share form, for ${props.sharePath}`}</p>;
  },
}));

const drawn: unknown[] = [];
vi.mock("next/dynamic", () => ({
  default: () => (props: { form: unknown }) => {
    drawn.push(props.form);
    return <p>The pictures</p>;
  },
}));

describe("CaseTimelineShare", () => {
  it("shows nothing for a case with no date past PERM", () => {
    const { container } = render(<CaseTimelineShare caseData={{ ebCategory: "EB-2", countryOfBirth: "IN" }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens the public share form on a tap, filled in from the case and sent nowhere until Save", async () => {
    render(
      <CaseTimelineShare
        caseData={{ ebCategory: "EB-2", countryOfBirth: "IN", greenCardPath: "adjustment", i140ApprovalDate: "2025-01-25", i485FilingDate: "2025-08-01" }}
      />,
    );
    expect(screen.getByRole("heading", { name: "Share your timeline" })).toBeInTheDocument();
    expect(screen.getByText(/Nothing is sent until you press Save/)).toBeInTheDocument();
    expect(screen.queryByText(/The share form/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Share this case’s timeline" }));
    expect(await screen.findByText("The share form, for /green-card-timelines")).toBeInTheDocument();
    expect(seen.at(-1)).toMatchObject({
      prefill: { category: "eb2", country: "india", route: "adjustment", i140ApprovedOn: "2025-01-25", i485FiledOn: "2025-08-01" },
    });
  });

  it("draws the case's own dates as pictures on a tap, with nothing shared", () => {
    render(<CaseTimelineShare caseData={{ ebCategory: "EB-2", countryOfBirth: "IN", greenCardPath: "adjustment", i485FilingDate: "2025-08-01" }} />);
    expect(screen.queryByText("The pictures")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Make a picture" }));
    expect(screen.getByText("The pictures")).toBeInTheDocument();
    expect(drawn.at(-1)).toMatchObject({ category: "eb2", i485FiledOn: "2025-08-01" });
    expect(screen.queryByText(/The share form/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Make a picture" })).toBeNull();
  });
});
