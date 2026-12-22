import { describe, expect, it } from "vitest";

import { pictureWords } from "@/lib/pictureFrame";
import { layoutSharePicture } from "@/lib/sharePictureLayouts";
import { dolShareWhen, dolStatusSpec, receiptStatusSpec } from "@/lib/shareSpecs";

/** A lookup's picture never carries the number it was looked up by, the employer or the job. */
const EMPLOYER = "Zephyrine Robotics";
const JOB = "Quux Engineer";
const NUMBERS = ["G-100-24036-123456", "A-18123-12345", "I-200-26001-123456", "H-400-26001-123456", "P-100-26001-123456", "IOE0912345678", "I-07135-3458699"];

/** Whole rows, as a lookup holds them: the spec takes its few fields and leaves the rest behind. */
const row = (extra: object) => ({ caseNumber: NUMBERS[0], receipt: "IOE0912345678", employerName: EMPLOYER, jobTitle: JOB, ...extra });

const words = (spec: Parameters<typeof layoutSharePicture>[0]) => pictureWords(layoutSharePicture(spec));

function never(text: string) {
  for (const secret of [...NUMBERS, EMPLOYER, JOB]) expect(text).not.toContain(secret);
}

describe("lookup pictures", () => {
  it.each(["PERM case at DOL", "DOL wage request", "H-1B LCA at DOL", "H-2B application at DOL"])("%s holds the status and day alone", (kicker) => {
    const text = words(dolStatusSpec(row({ kicker, status: "Certified", when: "decided December 1, 2026" })));
    expect(text).toContain("Certified");
    expect(text).toContain("Decided December 1, 2026");
    never(text);
  });

  it("a receipt's picture holds the form, the status, the day and how long, never the number", () => {
    const status = row({ formType: "I-485", statusText: "Case Was Approved", modifiedAt: "2026-12-01", seenAt: Date.parse("2026-12-07T17:00:00Z") });
    const { spec } = receiptStatusSpec(status);
    const text = words(spec);
    expect(text).toContain("USCIS I-485");
    expect(text).toContain("Case Was Approved");
    expect(text).toContain("6 days before we checked on");
    never(text);
  });

  it("drops a number that arrives inside the status words", () => {
    never(words(dolStatusSpec({ kicker: "PERM case at DOL", status: `Certified ${NUMBERS.join(" ")}`, when: `decided ${NUMBERS[0]}` })));
  });

  it("gives no day when nothing dates the status", () => {
    expect(dolShareWhen({ isFinal: true, statusSince: null, sinceFirstSeen: false, lastCheckedAt: null }, null)).toBeNull();
  });
});
