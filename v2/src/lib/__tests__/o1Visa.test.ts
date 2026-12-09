/**
 * "How long does an O-1 visa take?", answered from USCIS's posted time for O petitions (Form I-129, its "O -
 * Extraordinary ability" category) and its premium processing page. The opening line holds 25 words at most, and
 * every question in the FAQ is one the figures answer, worded from them.
 */
import { describe, expect, it } from "vitest";

import { O_POSTED, O_PREMIUM, o1Faqs, o1Lead, officeMove } from "@/lib/o1Visa";
import { officeTimes, type PostedReading } from "@/lib/postedOffices";

const r = (office: string, published: string, months: number, extra: Partial<PostedReading> = {}): PostedReading => ({
  office,
  officeLabel: { CSC: "California Service Center", ESC: "Vermont Service Center", SCD: "Service Center Operations (SCOPS)" }[office] ?? null,
  published,
  months,
  postedText: `${months} Months`,
  requestDate: null,
  ...extra,
});

const O_ROWS: PostedReading[] = [
  r("CSC", "2022-03-14", 2),
  r("CSC", "2025-07-28", 10.5),
  r("ESC", "2022-03-14", 1.15, { postedText: "5 Weeks" }),
  r("ESC", "2025-07-28", 8.5),
  r("SCD", "2025-09-05", 7),
  r("SCD", "2026-11-20", 16, { requestDate: "2025-05-04" }),
];
const NOW = officeTimes(O_ROWS, "2026-11-20");
const words = (s: string) => s.trim().split(/\s+/).length;

describe("the O petitions' row and premium processing", () => {
  it("reads Form I-129's O category, and USCIS's 15 business days from its own page with both dates", () => {
    expect(O_POSTED).toEqual({ form: "I-129", subtype: "137-O" });
    expect(O_PREMIUM.businessDays).toBe(15);
    expect(O_PREMIUM.source.href).toBe("https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing");
    expect(O_PREMIUM.source.updated).toBe("2026-11-10");
    expect(O_PREMIUM.source.read).toBe("2026-12-09");
    expect(O_PREMIUM.quote).toContain("15 business days");
    expect(words(O_PREMIUM.quote)).toBeLessThan(15);
  });
});

describe("o1Lead", () => {
  it("gives the posted time with its date, and premium processing, in 25 words at most", () => {
    const lead = o1Lead(NOW);
    expect(lead).toBe("USCIS posts 16 months for an O-1 petition, as of November 20, 2026. With premium processing, it acts within 15 business days.");
    expect(words(lead)).toBeLessThanOrEqual(25);
  });

  it("gives a range when several offices post, and says so when the newest posting printed none", () => {
    const two = officeTimes([...O_ROWS, r("XYZ", "2026-11-20", 9.5)], "2026-11-20");
    expect(o1Lead(two)).toBe("USCIS posts 9.5 to 16 months for an O-1 petition, as of November 20, 2026. With premium processing, it acts within 15 business days.");
    expect(words(o1Lead(two))).toBeLessThanOrEqual(25);
    const none = officeTimes(O_ROWS, "2026-12-15");
    expect(o1Lead(none)).toBe("USCIS's December 15, 2026 posting prints no time for O-1 petitions. With premium processing, it acts within 15 business days.");
    expect(words(o1Lead(null))).toBeLessThanOrEqual(25);
  });
});

describe("o1Faqs", () => {
  const faqs = o1Faqs(NOW);
  const answer = (q: RegExp) => faqs.find((f) => q.test(f.q))?.a;

  it("answers how long, from the posting, with what the figure means", () => {
    expect(answer(/^How long does an O-1 petition take/)).toBe(
      "USCIS posts 16 months for O petitions at Service Center Operations (SCOPS) in its November 20, 2026 posting: the time within which it finished 8 in 10 of the O petitions it decided over the past six months. It posts one time for O-1 and O-2 petitions together.",
    );
  });

  it("answers premium processing from USCIS's page, with the day USCIS updated it", () => {
    const a = answer(/premium processing/)!;
    expect(a).toContain("within 15 business days");
    expect(a).toContain("Form I-907");
    expect(a).toMatch(/request for evidence/);
    expect(a).toContain("updated November 10, 2026");
  });

  it("answers which way the time moved, first posting against newest", () => {
    expect(answer(/going up or down/)).toBe(
      "Up. USCIS's posted time at Service Center Operations (SCOPS) went from 7 months in its September 5, 2025 posting to 16 months in its November 20, 2026 posting.",
    );
  });

  it("answers when a petition can be asked about, from the case inquiry date", () => {
    expect(answer(/When can I ask USCIS/)).toBe(
      "USCIS takes a question about an O petition it received before May 4, 2025: the case inquiry date in its November 20, 2026 posting for Service Center Operations (SCOPS).",
    );
  });

  it("answers whether each service center posts its own, from the offices that stopped", () => {
    expect(answer(/each service center/)).toBe(
      "Not since its September 5, 2025 posting: USCIS posts one time for O petitions, under Service Center Operations (SCOPS). Until its July 28, 2025 posting, the California Service Center and the Vermont Service Center each posted their own.",
    );
  });

  it("asks only what the figures answer: no posting, only premium processing", () => {
    expect(o1Faqs(null).map((f) => f.q)).toEqual(["How long does O-1 premium processing take?"]);
    const one = officeTimes([r("SCD", "2026-11-20", 16)], "2026-11-20");
    expect(o1Faqs(one).map((f) => f.q)).toEqual(["How long does an O-1 petition take at USCIS?", "How long does O-1 premium processing take?"]);
  });

  it("says when the newest posting printed no time, with the last one", () => {
    const none = officeTimes(O_ROWS, "2026-12-15");
    expect(o1Faqs(none)[0]!.a).toBe(
      "USCIS's December 15, 2026 posting prints no time for O petitions. Its last, in its November 20, 2026 posting, was 16 months at Service Center Operations (SCOPS).",
    );
  });
});

describe("officeMove", () => {
  it("dates the hand-over from the centers that stopped to the office that posts now", () => {
    expect(officeMove(NOW)).toEqual({
      since: "2025-09-05",
      under: "Service Center Operations (SCOPS)",
      until: "2025-07-28",
      centers: "the California Service Center and the Vermont Service Center",
    });
  });

  it("says nothing when the offices overlapped, none stopped, or several post now", () => {
    expect(officeMove(officeTimes([r("CSC", "2025-07-28", 10), r("SCD", "2025-06-16", 7), r("SCD", "2026-11-20", 16)], "2026-11-20"))).toBeNull();
    expect(officeMove(officeTimes([r("SCD", "2026-11-20", 16)], "2026-11-20"))).toBeNull();
    expect(officeMove(officeTimes([...O_ROWS, r("XYZ", "2026-11-20", 9)], "2026-11-20"))).toBeNull();
    expect(officeMove(null)).toBeNull();
  });
});
