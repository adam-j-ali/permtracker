import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";
import type { Id } from "@convex/_generated/dataModel";

const mutations: Record<string, ReturnType<typeof vi.fn>> = {
  "deadlineEnforcement:closeExpiredCase": vi.fn(),
  "users:updateUserProfile": vi.fn(),
  "deadlineEnforcement:checkAndEnforceDeadlines": vi.fn(),
};

vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useMutation: (ref: Parameters<typeof getFunctionName>[0]) => mutations[getFunctionName(ref)],
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { ClosureHint, caseClosureHint } from "../ClosureHint";

const CASE_ID = "k577zsgc2hqkypgjp070hhnh458g4dyg" as Id<"cases">;
const REASON = "PWD expired on October 10, 2026. ETA 9089 was not filed before expiration.";

/** An ISO day this many days from today (Eastern), for a case's dates. */
const day = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

beforeEach(() => {
  for (const m of Object.values(mutations)) m.mockReset();
});

// Auto-close is off unless the person turns it on (owner, Dec 1 2026): an open case whose wage determination expired
// says it can be closed, with one click to close it or to turn auto-close on.
describe("ClosureHint", () => {
  it("says the wage determination expired, why, and offers both ways", () => {
    render(<ClosureHint caseId={CASE_ID} reason={REASON} />);
    expect(screen.getByText("The wage determination has expired")).toBeInTheDocument();
    expect(screen.getByText(new RegExp(REASON.replace(/\./g, "\\.")))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close case" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn on auto-close" })).toBeInTheDocument();
  });

  it("offers a person's own case no auto-close, which their Settings couldn't turn off again", () => {
    render(<ClosureHint own caseId={CASE_ID} reason={REASON} />);
    expect(screen.getByRole("button", { name: "Close case" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Turn on auto-close" })).toBeNull();
  });

  it("closes the case in one click", async () => {
    mutations["deadlineEnforcement:closeExpiredCase"]!.mockResolvedValue({ closureReason: "pwd_expired" });
    render(<ClosureHint caseId={CASE_ID} reason={REASON} />);
    fireEvent.click(screen.getByRole("button", { name: "Close case" }));
    await waitFor(() => expect(mutations["deadlineEnforcement:closeExpiredCase"]).toHaveBeenCalledWith({ caseId: CASE_ID }));
    expect(mutations["users:updateUserProfile"]).not.toHaveBeenCalled();
  });

  it("turns auto-close on in one click, and lets it close what it closes now", async () => {
    mutations["users:updateUserProfile"]!.mockResolvedValue(undefined);
    mutations["deadlineEnforcement:checkAndEnforceDeadlines"]!.mockResolvedValue({ enabled: true, casesChecked: 1, casesClosed: 1, closedCases: [] });
    render(<ClosureHint caseId={CASE_ID} reason={REASON} />);
    fireEvent.click(screen.getByRole("button", { name: "Turn on auto-close" }));
    await waitFor(() =>
      expect(mutations["users:updateUserProfile"]).toHaveBeenCalledWith({ autoDeadlineEnforcementEnabled: true }),
    );
    await waitFor(() => expect(mutations["deadlineEnforcement:checkAndEnforceDeadlines"]).toHaveBeenCalledWith({}));
  });
});

describe("caseClosureHint", () => {
  const expired = { caseStatus: "pwd", pwdExpirationDate: day(-10) };

  it("gives the reason for an open case whose determination expired, while auto-close is off", () => {
    expect(caseClosureHint(expired, { autoDeadlineEnforcementEnabled: false })).toMatch(/^PWD expired on/);
  });

  it("gives nothing while the profile loads, with auto-close on, for the sample case, or a closed one", () => {
    expect(caseClosureHint(expired, undefined)).toBeNull();
    expect(caseClosureHint(expired, { autoDeadlineEnforcementEnabled: true })).toBeNull();
    expect(caseClosureHint({ ...expired, isSample: true }, { autoDeadlineEnforcementEnabled: false })).toBeNull();
    expect(caseClosureHint({ ...expired, caseStatus: "closed" }, { autoDeadlineEnforcementEnabled: false })).toBeNull();
    expect(caseClosureHint({ ...expired, pwdExpirationDate: day(30) }, { autoDeadlineEnforcementEnabled: false })).toBeNull();
  });

  it("tells a person whose own case it is what to check and who to ask, with no form's name in it", () => {
    const said = caseClosureHint(expired, { autoDeadlineEnforcementEnabled: false }, true)!;
    expect(said).toMatch(/^By the days on your case, the wage determination ended on .+ and no PERM was filed in time\./);
    expect(said).not.toMatch(/PWD|ETA 9089/);
  });
});
