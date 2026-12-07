/**
 * Which Resend webhook events say an address can't take mail (convex/lib/resendEvents.ts), against the payloads
 * Resend's own docs print.
 */
import { describe, expect, it } from "vitest";

import { MAX_ADDRESSES, undeliverableFrom } from "./resendEvents";

const bounced = (type: string) => ({
  type: "email.bounced",
  created_at: "2026-11-22T23:41:12.126Z",
  data: {
    email_id: "56761188-7520-42d8-8898-ff6fc54ce618",
    to: ["Person@Example.com "],
    bounce: { message: "mailbox unavailable", subType: "General", type },
  },
});

describe("undeliverableFrom", () => {
  it("reads a hard bounce, lower-cased and trimmed, and leaves a soft or undetermined one alone", () => {
    expect(undeliverableFrom(bounced("Permanent"))).toEqual({ emails: ["person@example.com"], reason: "bounce" });
    expect(undeliverableFrom(bounced("Transient"))).toBeNull();
    expect(undeliverableFrom(bounced("Undetermined"))).toBeNull();
  });

  it("reads a complaint, a suppressed send and an address added to the suppression list", () => {
    expect(undeliverableFrom({ type: "email.complained", data: { to: ["a@example.com"] } })).toEqual({ emails: ["a@example.com"], reason: "complaint" });
    expect(undeliverableFrom({ type: "email.suppressed", data: { to: ["a@example.com"] } })).toEqual({ emails: ["a@example.com"], reason: "suppressed" });
    for (const [origin, reason] of [["bounce", "bounce"], ["complaint", "complaint"], ["manual", "suppressed"]] as const) {
      expect(undeliverableFrom({ type: "suppression.added", data: { email: "a@example.com", origin } })).toEqual({ emails: ["a@example.com"], reason });
    }
  });

  it("ignores every other event, a missing body and anything that isn't an address", () => {
    for (const type of ["email.delivered", "email.sent", "email.received", "suppression.removed", "contact.updated"]) {
      expect(undeliverableFrom({ type, data: { to: ["a@example.com"], email: "a@example.com" } })).toBeNull();
    }
    expect(undeliverableFrom(null)).toBeNull();
    expect(undeliverableFrom({ type: "email.complained" })).toBeNull();
    expect(undeliverableFrom({ type: "email.complained", data: { to: ["not an address", 7, ""] } })).toBeNull();
  });

  it(`names at most ${MAX_ADDRESSES} addresses, each once`, () => {
    const to = Array.from({ length: 50 }, (_, i) => `p${i}@example.com`);
    expect(undeliverableFrom({ type: "email.complained", data: { to } })?.emails).toHaveLength(MAX_ADDRESSES);
    expect(undeliverableFrom({ type: "email.complained", data: { to: ["a@example.com", "A@example.com"] } })?.emails).toEqual(["a@example.com"]);
  });
});
