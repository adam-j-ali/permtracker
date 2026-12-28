import { describe, expect, it } from "vitest";

import { mailboxOf } from "./mailbox";

describe("the mailbox an address is read in", () => {
  it("knows the services by their own domains, however the address is typed", () => {
    expect(mailboxOf(" Someone@Gmail.com ")?.name).toBe("Gmail");
    expect(mailboxOf("a@hotmail.com")?.name).toBe("Outlook");
    expect(mailboxOf("a@me.com")?.name).toBe("iCloud Mail");
  });

  it("never guesses for a company's own domain, a lookalike or half an address", () => {
    for (const a of ["a@example.com", "a@gmail.com.example.com", "a@notgmail.com", "gmail", "", "a@constructor"]) expect(mailboxOf(a), a).toBeNull();
  });

  it("never puts the address in the link", () => {
    expect(mailboxOf("someone@gmail.com")?.href).not.toContain("someone");
  });
});
