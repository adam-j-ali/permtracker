import { beforeEach, describe, expect, it } from "vitest";

import { IDLE_SIGN_OUT_MINUTES } from "@/lib/auth/session";

import { leaveSignOutNote, reasonForLostSession, sessionOf, signedOutReason, signedOutText, signOutNote } from "../signedOut";

const token = (sub: string) => `h.${btoa(JSON.stringify({ sub })).replace(/=+$/, "")}.s`;

describe("why someone was signed out", () => {
  beforeEach(() => localStorage.clear());

  it("reads the reason from the sign-in page's address, the error pages' old form included", () => {
    expect(signedOutReason("?out=idle&next=%2Fcalendar")).toBe("idle");
    expect(signedOutReason("?expired=1")).toBe("ended");
    expect(signedOutReason("?next=%2Fcalendar")).toBeNull();
    expect(signedOutReason("?out=toString")).toBeNull();
    expect(signedOutText("idle")).toContain(`${IDLE_SIGN_OUT_MINUTES} minutes`);
  });

  it("tells a tab that lost its session what another tab did, and only about that session", () => {
    const note = { why: "chosen", at: 1, session: "s1", tries: 1 } as const;
    leaveSignOutNote(note);
    expect(signOutNote()).toEqual(note);
    expect(reasonForLostSession("s1", signOutNote())).toBe("elsewhere");
    expect(reasonForLostSession("s1", { ...note, why: "idle" })).toBe("idle");
    expect(reasonForLostSession("s2", signOutNote())).toBe("ended");
    expect(reasonForLostSession(null, { ...note, session: null })).toBe("ended");
  });

  it("names a token's session, and nothing for a token it can't read", () => {
    expect(sessionOf(token("user1|session9"))).toBe("session9");
    expect(sessionOf(token("user1"))).toBeNull();
    expect(sessionOf("nonsense")).toBeNull();
    expect(sessionOf(null)).toBeNull();
  });
});
