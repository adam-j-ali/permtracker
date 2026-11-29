import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { PastFilingsNote } from "../PastFilingsNote";
import { ProfileHeader } from "../ProfileHeader";
import { PAST_FILINGS_NOTE } from "@/lib/pastFilingsNote";

describe("the employer page's past-filings note", () => {
  it("says the filings are past ones, then offers the job change check to someone leaving", () => {
    render(<ProfileHeader eyebrow="PERM sponsor" name="Example Corp" answer="Filed 10 PERM cases." note={<PastFilingsNote />} />);
    const p = screen.getByText(/These are past filings/).closest("p")!;
    expect(p.textContent).toContain(PAST_FILINGS_NOTE);
    expect(p.textContent).toMatch(/Leaving this employer, or laid off\? See what happens to your green card case\.$/);
    expect(screen.getByRole("link", { name: "See what happens to your green card case" })).toHaveAttribute("href", "/tools/job-change-check");
  });
});
