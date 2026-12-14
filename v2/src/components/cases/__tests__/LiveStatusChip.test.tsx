import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { LiveStatusChip, isFlaggedStatus } from "../LiveStatusChip";

/**
 * DOL's live status on a saved case wears the site's one status colour code: certified green, denied red, filed or
 * waiting yellow, withdrawn purple. The words always say it too; the dot is a second cue.
 */
describe("LiveStatusChip", () => {
  it.each([
    ["CERTIFIED", "good"],
    ["DENIED", "bad"],
    ["ANALYST REVIEW", "wait"],
    ["WITHDRAWN", "withdrawn"],
  ])("colours %s as the site's %s tint", (status, tint) => {
    // Arrange, Act
    render(<LiveStatusChip status={status} />);
    // Assert
    expect(screen.getByText(status)).toBeInTheDocument();
    expect(screen.getByTestId("live-status-dot")).toHaveAttribute("data-tint", tint);
  });

  it("gives a waiting case and a withdrawn one different colours", () => {
    // Arrange
    const { rerender } = render(<LiveStatusChip status="ANALYST REVIEW" />);
    const waiting = screen.getByTestId("live-status-dot").className;
    // Act
    rerender(<LiveStatusChip status="WITHDRAWN" />);
    // Assert
    expect(screen.getByTestId("live-status-dot").className).not.toBe(waiting);
  });
});

/**
 * A list of cases flags only what's out of the ordinary from DOL: an audit, an RFI, a denial, a withdrawal. A case
 * waiting in line or certified is its ordinary course and stays quiet, or every row would shout.
 */
describe("isFlaggedStatus", () => {
  it.each(["PENDING AUDIT RESPONSE", "RFI ISSUED", "DENIED", "WITHDRAWN", "denied"])("flags %s", (status) => {
    expect(isFlaggedStatus(status)).toBe(true);
  });

  it.each(["CERTIFIED", "ANALYST REVIEW", "IN PROCESS"])("leaves %s quiet", (status) => {
    expect(isFlaggedStatus(status)).toBe(false);
  });

  it("draws a flagged status with an edge and an ordinary one without, when quiet", () => {
    // Arrange, Act
    const { rerender } = render(<LiveStatusChip status="PENDING AUDIT RESPONSE" quiet />);
    // Assert
    expect(screen.getByTitle(/PENDING AUDIT RESPONSE/)).toHaveAttribute("data-flagged", "true");
    rerender(<LiveStatusChip status="CERTIFIED" quiet />);
    expect(screen.getByTitle(/CERTIFIED/)).not.toHaveAttribute("data-flagged");
  });
});
