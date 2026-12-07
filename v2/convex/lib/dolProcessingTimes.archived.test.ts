/**
 * DOL's page as the Internet Archive kept it, for the readings before this site kept its own (Aug 20 2026). Real
 * captures, like the parser's other tests: the 2020 page had no table captions and dated its PERM half in a line above
 * the table; from 2021 the PERM half matches today's, but the wage half changed layout four times (by 2023 its table
 * markup doesn't even close), so an archived reading carries the PERM figures alone.
 */

import { describe, expect, it } from "vitest";

import MAY_2020 from "./__fixtures__/flag-processingtimes-archived-20200507.html?raw";
import SEP_2023 from "./__fixtures__/flag-processingtimes-archived-20230901.html?raw";
import FIXTURE from "./__fixtures__/flag-processingtimes-2026-08-20.html?raw";
import { DolParseError, parseArchivedProcessingTimes, parseProcessingTimes } from "./dolProcessingTimes";

describe("parseArchivedProcessingTimes", () => {
  it("reads the 2020 page, which had no captions, by its headers and the date line above the table", () => {
    const s = parseArchivedProcessingTimes(MAY_2020);
    expect(s.permAsOf).toBe("2020-04-30");
    expect(s.permQueues.find((q) => /analyst review/i.test(q.queue))?.priorityDate).toBe("2019-12");
    expect(s.permAverageDays.find((d) => /analyst review/i.test(d.determination))).toMatchObject({ month: "2020-03", calendarDays: 150 });
  });

  it("reads the PERM half of a 2023 page whose wage half the full parser can't, and leaves the wage figures out", () => {
    expect(() => parseProcessingTimes(SEP_2023)).toThrow(DolParseError);
    const s = parseArchivedProcessingTimes(SEP_2023);
    expect(s.permAsOf).toBe("2023-07-31");
    expect(s.permQueues.find((q) => /analyst review/i.test(q.queue))?.priorityDate).toBe("2022-09");
    expect(s.permAverageDays.find((d) => /analyst review/i.test(d.determination))).toMatchObject({ month: "2023-07", calendarDays: 311 });
    expect(s).toMatchObject({ pwdAsOf: null, pwdQueues: [], pwdPermBacklog: [], pwdReviews: [] });
  });

  it("gives a page the full parser reads exactly what the full parser gives", () => {
    expect(parseArchivedProcessingTimes(FIXTURE)).toEqual(parseProcessingTimes(FIXTURE));
  });

  it("still refuses a page with no PERM half", () => {
    expect(() => parseArchivedProcessingTimes(`<html><body>${"x".repeat(2000)}<table><tr><th>A</th></tr></table></body></html>`)).toThrow(
      DolParseError,
    );
  });
});
