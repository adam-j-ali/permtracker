import { describe, expect, it } from "vitest";

import { ACCOUNT_CODES, TYPED_CODE } from "@/lib/communityTimeline";
import {
  ACCOUNT_CODE_INFO,
  ACCOUNT_CODE_STEP,
  OBSERVED_CODES,
  accountCode,
  codeWithMeaning,
  searchCodes,
  type AccountCodeInfo,
} from "@/lib/uscis/accountCodes";

const words = (c: AccountCodeInfo) => [c.short, c.meaning, c.todo, c.seen, c.caution].filter(Boolean).join(" ");

/**
 * Every code people's own updates show has a meaning that says where it comes from: USCIS's own wording quoted, our
 * reading labelled as ours, or plainly that USCIS doesn't say. A meaning never calls a code an officer's touch, and
 * only a USCIS-worded code is ever an approval on someone's road.
 */
describe("the account codes' meanings", () => {
  it("gives every code seen in people's updates, and every code the timeline form offers, a meaning with its source", () => {
    for (const code of new Set<string>([...OBSERVED_CODES, ...ACCOUNT_CODES])) {
      const c = accountCode(code);
      expect(c, code).toBeDefined();
      expect(["uscis", "ours", "unsaid"], code).toContain(c!.source);
      if (c!.source === "uscis") {
        expect(c!.government, code).toBeTruthy();
        expect(c!.list, code).not.toBeNull();
      } else {
        expect(c!.government, code).toBeNull();
        // A list line shows only the short meaning, so it says on its face that it isn't USCIS's wording.
        expect(c!.short, code).toMatch(c!.source === "ours" ? /\(our reading\)$/ : /^USCIS doesn't say$/);
        expect(c!.meaning ?? c!.seen, code).toBeTruthy();
      }
    }
  });

  it("never calls a code an officer's touch or a decision", () => {
    for (const c of ACCOUNT_CODE_INFO) {
      expect(words(c), c.code).not.toMatch(/officer[\s-]*touch/i);
      expect(words(c), c.code).not.toMatch(/\bmeans (you|your case) (is|was|will be) approved\b/i);
    }
  });

  it("holds each code once, shaped like a code the timeline keeps", () => {
    const codes = ACCOUNT_CODE_INFO.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code, code).toMatch(TYPED_CODE);
  });

  it("gives a step on the road only to a code with a meaning, and an approval only to a USCIS-worded one", () => {
    for (const [code, step] of Object.entries(ACCOUNT_CODE_STEP)) {
      const c = accountCode(code);
      expect(c?.source, code).toBeDefined();
      expect(c?.source, code).not.toBe("unsaid");
      if (step === "approved") expect(c?.source, code).toBe("uscis");
    }
  });

  it("finds a code typed with O for zero, and says a code it doesn't have is not in the list", () => {
    expect(searchCodes("ftao")[0]?.code).toBe("FTA0");
    expect(codeWithMeaning("QZ9")).toBe("QZ9 (not in our list yet)");
    expect(codeWithMeaning("FTA0")).toBe("FTA0 (database checks received)");
  });
});
