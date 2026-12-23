import { Scrypt } from "lucia";
import { describe, expect, it } from "vitest";

import { matchesLegacyHash } from "../legacyPassword";

describe("an older password hash, checked by Node", () => {
  it("answers exactly as the library that wrote the hash", async () => {
    for (const password of ["old password 1", "pässwörd ﬁ 漢字", " spaces kept "]) {
      const stored = await new Scrypt().hash(password);
      expect(await matchesLegacyHash(password, stored)).toBe(true);
      expect(await matchesLegacyHash(`${password}x`, stored)).toBe(false);
    }
  });

  it("refuses a hash that isn't one of that library's", async () => {
    for (const bad of ["", "a:b", "salt", `s2:salt:${"a".repeat(128)}`, `:${"a".repeat(128)}`]) {
      expect(await matchesLegacyHash("anything", bad)).toBe(false);
    }
  });
});
