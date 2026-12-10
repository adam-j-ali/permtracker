import { describe, it, expect } from "vitest";
import { ConvexError } from "convex/values";
import { caseWriteErrorMessage, plainError, rateLimitRetryMs } from "../caseWriteErrors";

describe("caseWriteErrorMessage (silent-limit audit #16)", () => {
  it("names the wait when the write limit refused the save", () => {
    const err = new ConvexError({ kind: "RateLimited", name: "caseUpdate", retryAfter: 4_200 });
    expect(caseWriteErrorMessage(err, "Failed")).toBe("Too many changes in a minute. Wait 5 seconds and save again.");
  });
  it("reads the refusal out of the text when only the text survived", () => {
    const err = new Error('Uncaught ConvexError: {"kind":"RateLimited","name":"caseCreate","retryAfter":900}');
    expect(rateLimitRetryMs(err)).toBe(900);
    expect(caseWriteErrorMessage(err, "Failed")).toBe("Too many changes in a minute. Wait 1 second and save again.");
  });
  it("passes a stated reason through", () => {
    const err = new ConvexError("50 documents is the most a case can hold. Delete one to add another.");
    expect(caseWriteErrorMessage(err, "Failed")).toMatch(/50 documents is the most/);
  });
  it("keeps the fallback for anything else", () => {
    expect(caseWriteErrorMessage(new Error("boom"), "Failed to save case.")).toBe("Failed to save case.");
    expect(caseWriteErrorMessage(new ConvexError({ code: 1 }), "Failed")).toBe("Failed");
  });
});

describe("plainError: a refusal in plain words, never the machinery", () => {
  it("turns the server's coded date rule into its sentence, with no request ID, rule code or field name", () => {
    const e = new Error(
      "[CONVEX M(cases:update)] [Request ID: 6c1a] Server Error\nUncaught ConvexError: Validation failed: [V-I140-01] i140_filing_date: I-140 filing date must be after ETA 9089 certification date\n    at handler (../../convex/cases.ts:1144:12)",
    );
    const said = plainError(e, "fallback");
    expect(said).toBe("Your I-140 filing date must be after your PERM certification date.");
    expect(said).not.toMatch(/Request ID|V-I140|i140_filing_date|CONVEX|Server Error/);
  });

  it("says each rule once, in sentences", () => {
    const e = new ConvexError(
      "Validation failed: [V-RFI-01] rfi_received_date: Date required; [V-RFI-02] rfi_due_date: Must be after received; [V-RFI-01] rfi_received_date: Date required",
    );
    expect(plainError(e, "fallback")).toBe("Date required. Must be after received.");
  });

  it("keeps a plain refusal as the server wrote it", () => {
    expect(plainError(new ConvexError("That case wasn't found."), "fallback")).toBe("That case wasn't found.");
  });

  it("never shows a bare server error: the fallback stands in", () => {
    expect(plainError(new Error("[CONVEX M(cases:update)] [Request ID: 1] Server Error"), "That couldn't be saved just now.")).toBe(
      "That couldn't be saved just now.",
    );
    expect(plainError("weird", "fallback")).toBe("fallback");
  });
});
