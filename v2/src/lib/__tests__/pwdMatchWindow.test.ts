import { describe, expect, it } from "vitest";

import { pwdMatchWindowOpen } from "@/lib/pwdMatchWindow";

/** When an issued wage request's answer offers to watch for the PERM case that may follow it. */
describe("pwdMatchWindowOpen", () => {
  const base = { issued: true, permJob: true, expires: "2027-06-30", today: "2026-12-07", permsNaming: 0 };

  it("is open for an issued PERM wage request whose determination is still good", () => {
    expect(pwdMatchWindowOpen(base)).toBe(true);
  });

  it("is open when the expiry isn't known yet (the file trails the live record by months)", () => {
    expect(pwdMatchWindowOpen({ ...base, expires: null })).toBe(true);
  });

  it("is open on the expiry day itself, and closed the day after", () => {
    expect(pwdMatchWindowOpen({ ...base, expires: "2026-12-07" })).toBe(true);
    expect(pwdMatchWindowOpen({ ...base, expires: "2026-12-06" })).toBe(false);
  });

  it("is closed for a request still pending, denied or withdrawn, or not for a PERM job", () => {
    expect(pwdMatchWindowOpen({ ...base, issued: false })).toBe(false);
    expect(pwdMatchWindowOpen({ ...base, permJob: false })).toBe(false);
  });

  it("is closed once a decided PERM names this wage request: the PERM is known", () => {
    expect(pwdMatchWindowOpen({ ...base, permsNaming: 1 })).toBe(false);
  });
});
