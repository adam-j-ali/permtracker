import { getAuthUserId as library } from "@convex-dev/auth/server";
import type { Auth } from "convex/server";
import { describe, expect, it } from "vitest";

import { getAuthUserId } from "./authUserId";

const ctx = (subject: string | null) => ({
  auth: { getUserIdentity: async () => (subject === null ? null : { subject, issuer: "i", tokenIdentifier: "t" }) } as unknown as Auth,
});

describe("getAuthUserId", () => {
  it("gives the sign-in library's own answer", async () => {
    for (const subject of ["user1|session1", "user1", "user1|a|b", null]) {
      expect(await getAuthUserId(ctx(subject))).toBe(await library(ctx(subject)));
    }
  });

  it("is the account, never the session, and null for nobody", async () => {
    expect(await getAuthUserId(ctx("user1|session1"))).toBe("user1");
    expect(await getAuthUserId(ctx(null))).toBeNull();
  });
});
