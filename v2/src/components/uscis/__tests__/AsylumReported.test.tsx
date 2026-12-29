/** The I-589 page's figures from the asylum cases reported here: what each part says, and that nothing shows before it may. */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AsylumFigures } from "@/lib/asylumFigures";

import { AsylumReported } from "../AsylumReported";

vi.mock("@/components/community/ShareTimelineOnTap", () => ({ ShareTimelineOnTap: ({ road }: { road?: { basis: string } }) => <p>{`share form: ${road?.basis}`}</p> }));

const FIGURES: AsylumFigures = {
  builtOn: "2027-01-04",
  all: [
    { id: "filedToFingerprints", label: "Filing to fingerprints", weeks: 5, people: 30 },
    { id: "filedToInterview", label: "Filing to interview", weeks: 103, people: 20 },
  ],
  offices: [
    { id: "newark", name: "Newark, NJ", waits: { filedToFingerprints: 4, filedToInterview: 98 } },
    { id: "miami", name: "Miami, FL", waits: { filedToFingerprints: 6 } },
  ],
  outcomes: { asOf: "2027-01-04", granted: 10, referred: 5, denied: 0, total: 20 },
};
const text = () => document.body.textContent ?? "";

describe("AsylumReported", () => {
  it("invites and shows no figure while none may show", () => {
    render(<AsylumReported figures={null} />);
    expect(text()).toContain("share form: asylum");
    expect(text()).toContain("your timeline is never listed");
    expect(text()).not.toMatch(/\d+ (weeks|people|decisions)/);
    expect(document.querySelector("table")).toBeNull();
  });

  it("gives everyone's waits with their count, and an office's with none", () => {
    render(<AsylumReported figures={FIGURES} />);
    expect(text()).toContain("Among the 20 or more people whose reports give both days, half had their asylum interview within 103 weeks");
    expect(text()).toContain("about 24 months, 20 or more people");
    expect(text()).toContain("over every report since the first one");
    const newark = screen.getByRole("row", { name: /Newark/ });
    expect(within(newark).getAllByRole("cell").map((c) => c.textContent?.trim())).toEqual(["4", "98"]);
    expect(within(screen.getByRole("table")).queryByText(/people/i, { selector: "td" })).toBeNull();
    expect(text()).toContain("each from 5 or more people");
  });

  it("counts how cases ended, a case sent to a judge apart from a denial, and never as a rate", () => {
    render(<AsylumReported figures={FIGURES} />);
    expect(text()).toContain("20 or more decisions at all asylum offices together");
    expect(screen.getByText("Sent to an immigration judge").nextElementSibling?.textContent).toBe("5 or more");
    expect(screen.getByText("Denied").nextElementSibling?.textContent).toBe("Fewer than 5");
    expect(text()).not.toMatch(/%|grant rate|chance|odds/i);
  });

  it("shows the waits alone while decisions are under their minimum", () => {
    render(<AsylumReported figures={{ ...FIGURES, outcomes: null }} />);
    expect(text()).not.toMatch(/Granted|Denied|judge/);
  });
});
