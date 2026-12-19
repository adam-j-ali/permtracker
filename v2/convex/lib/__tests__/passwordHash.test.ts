import { Scrypt } from "lucia";
import { describe, expect, it } from "vitest";

import { hashPassword, isLegacyHash, verifyPassword } from "../passwordHash";

// A password hash is checked inside a 1-second mutation, so new hashes are native PBKDF2; older Scrypt ones still verify.
describe("password hashes", () => {
  it("hashes with PBKDF2 and checks the right password only", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(stored.startsWith("pbkdf2-sha512$210000$")).toBe(true);
    expect(isLegacyHash(stored)).toBe(false);
    expect(await verifyPassword("correct horse battery", stored)).toBe(true);
    expect(await verifyPassword("correct horse batterY", stored)).toBe(false);
  });

  it("gives the same password a different hash each time", async () => {
    expect(await hashPassword("same password")).not.toBe(await hashPassword("same password"));
  });

  it("still verifies an older Scrypt hash, and calls it legacy", async () => {
    const legacy = await new Scrypt().hash("old password 1");
    expect(isLegacyHash(legacy)).toBe(true);
    expect(await verifyPassword("old password 1", legacy)).toBe(true);
    expect(await verifyPassword("old password 2", legacy)).toBe(false);
  });

  it("refuses a malformed or weakened hash instead of throwing", async () => {
    const stored = await hashPassword("pw for tamper");
    const [p, , salt, key] = stored.split("$");
    expect(await verifyPassword("pw for tamper", `${p}$1000$${salt}$${key}`)).toBe(false);
    expect(await verifyPassword("pw for tamper", `${p}$210000$!!$${key}`)).toBe(false);
    expect(await verifyPassword("pw for tamper", `${p}$210000$${salt}`)).toBe(false);
  });
});
