import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The browser choice hides itself where the browser can't take notifications (jsdom): its words are read from what
// it's handed.
vi.mock("../BrowserPushAlert", () => ({
  BrowserPushAlert: (p: { explanation: string; onMessage: string }) => (
    <div>
      <p>{p.explanation}</p>
      <p>{p.onMessage}</p>
    </div>
  ),
}));

import { CasePushAlert } from "../CasePushAlert";

describe("the browser choice after DOL issues the wage", () => {
  it("offers the PERM that may follow it, until the wage expires", () => {
    render(<CasePushAlert caseNumber="P-100-26270-000001" afterIssue expires="2027-06-30" />);
    expect(screen.getByText(/One notification for each PERM case that may follow this wage request, until the wage expires on June 30, 2027\./)).toBeTruthy();
    expect(screen.getByText("This browser will be notified about a PERM case that may follow this wage request.")).toBeTruthy();
  });

  it("keeps the status wording before then", () => {
    render(<CasePushAlert caseNumber="P-100-26270-000001" />);
    expect(screen.getByText(/minutes after the status changes/)).toBeTruthy();
  });
});
