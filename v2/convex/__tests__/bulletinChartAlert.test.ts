/**
 * One bulletin alert follows one of the two charts: a filing-chart alert must read the filing chart's cells and nothing
 * else, two charts on one line are two alerts, and the sentence on USCIS's choice never lends one month's to another.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { bulletinDatesLine, chartCells, latestFinalAction } from "../lib/bulletinChart";
import { uscisChartSentence, type UscisChartMonth } from "../lib/bulletinChartWords";
import { ownDateVerdict } from "../lib/bulletinDate";
import { one } from "../lib/publicMirror";
import { makeUnsubscribeToken } from "../lib/unsubscribeToken";

vi.mock("../lib/publicMirror", async (orig) => ({ ...(await orig<typeof import("../lib/publicMirror")>()), one: vi.fn() }));

const SECRET = "test-unsubscribe-secret";
const EMAIL = "reader@example.com";
const BULLETIN = {
  bulletin_month: "2027-01",
  final_action: '{"EB2":{"india":"01SEP13"}}',
  dates_for_filing: '{"EB2":{"india":"01DEC13"}}',
  family_final_action: '{"F2A":{"worldwide":"01FEB24"}}',
  family_dates_for_filing: '{"F2A":{"worldwide":"C"}}',
};

const NOTICE: UscisChartMonth[] = [
  { month: "2027-01", employment: "Final Action Dates", family: "Dates for Filing" },
  { month: "2026-12", employment: "Dates for Filing", family: "Dates for Filing" },
];

describe("the chart an alert reads", () => {
  it("reads each chart's own cells, family lines too", async () => {
    vi.mocked(one).mockResolvedValue(BULLETIN);
    const b = (await latestFinalAction())!;
    expect(chartCells(b, undefined).EB2!.india).toBe("01SEP13");
    expect(chartCells(b, "filing").EB2!.india).toBe("01DEC13");
    expect(chartCells(b, undefined).F2A!.worldwide).toBe("01FEB24");
    expect(chartCells(b, "filing").F2A!.worldwide).toBe("C");
  });

  it("holds no filing cell when the bulletin's filing chart isn't in, never the final-action one", async () => {
    vi.mocked(one).mockResolvedValue({ ...BULLETIN, dates_for_filing: null, family_dates_for_filing: null });
    expect(chartCells((await latestFinalAction())!, "filing")).toEqual({});
  });
});

describe("the two dates a chat gets when it follows a line", () => {
  it("names each chart's own date, and a family line that's current in words", async () => {
    vi.mocked(one).mockResolvedValue(BULLETIN);
    const b = await latestFinalAction();
    expect(bulletinDatesLine(b, "EB2", "india")).toBe("In the January 2027 visa bulletin:\nFinal action date: September 1, 2013\nDate for filing: December 1, 2013");
    expect(bulletinDatesLine(b, "F2A", "worldwide")).toContain("Date for filing: Current (open to every priority date)");
  });
  it("leaves out a chart that isn't in, and says nothing for a line neither holds or a bulletin that wasn't read", async () => {
    vi.mocked(one).mockResolvedValue({ ...BULLETIN, dates_for_filing: null });
    const b = await latestFinalAction();
    expect(bulletinDatesLine(b, "EB2", "india")).toBe("In the January 2027 visa bulletin:\nFinal action date: September 1, 2013");
    expect(bulletinDatesLine(b, "EB3", "india")).toBeNull();
    expect(bulletinDatesLine(null, "EB2", "india")).toBeNull();
  });
});

describe("uscisChartSentence", () => {
  it("names the bulletin month's chart for the line's own kind", () => {
    expect(uscisChartSentence(NOTICE, "2027-01", "EB2")).toBe("For January 2027, USCIS accepts the final-action chart for employment I-485 filings.");
    expect(uscisChartSentence(NOTICE, "2027-01", "F2A")).toBe("For January 2027, USCIS accepts the dates-for-filing chart for family I-485 filings.");
  });
  it("says whose month it is when the new one isn't named yet", () => {
    expect(uscisChartSentence(NOTICE.slice(1), "2027-01", "EB2")).toBe(
      "For December 2026, USCIS accepts the dates-for-filing chart for employment I-485 filings. Its notice for January 2027 wasn't out when we last read it.",
    );
  });
  it("says nothing with no notice, an unread chart, or only a later month", () => {
    expect(uscisChartSentence(null, "2027-01", "EB2")).toBeNull();
    expect(uscisChartSentence([{ month: "2027-01", employment: null, family: null }], "2027-01", "EB2")).toBeNull();
    expect(uscisChartSentence(NOTICE.slice(0, 1), "2026-12", "EB2")).toBeNull();
  });
});

describe("a date read against the filing chart", () => {
  it.each([
    ["2013-11-30", "01DEC13", true],
    ["2013-12-01", "01DEC13", false],
    ["2013-12-02", "01DEC13", false],
    ["2020-01-01", "C", true],
    ["2020-01-01", "U", false],
  ])("%s against %s", (date, cell, open) => {
    const own = ownDateVerdict(date, cell, "filing")!;
    expect(own.current).toBe(open);
    expect(own.line).toMatch(/open for filing/);
    expect(own.line).not.toMatch(/current/);
  });
});

describe("the subscription", () => {
  const original = process.env.UNSUBSCRIBE_SECRET;
  beforeEach(() => {
    vi.useFakeTimers();
    process.env.UNSUBSCRIBE_SECRET = SECRET;
  });
  afterEach(() => {
    vi.useRealTimers();
    process.env.UNSUBSCRIBE_SECRET = original;
  });

  it("keeps one alert a chart, and stops both with one link", async () => {
    const t = createTestContext();
    const ask = (chart?: "filing") => t.mutation(internal.bulletinAlerts.subscribe, { email: EMAIL, category: "F2A", country: "india", chart });
    const rows = () => t.run((ctx) => ctx.db.query("bulletinAlerts").collect());
    await ask("filing");
    await ask();
    await ask("filing");
    expect((await rows()).map((r) => r.chart)).toEqual(["filing", undefined]);
    const done = await t.mutation(internal.bulletinAlerts.confirmByToken, { token: await makeUnsubscribeToken(EMAIL, SECRET, "bulletin-confirm") });
    expect(done?.series).toEqual(["the dates-for-filing cutoff for F2A India", "the final-action cutoff for F2A India"]);
    expect((await t.query(internal.bulletinAlerts.liveSubscriptions, {})).map((s) => s.chart)).toEqual(["filing", undefined]);
    await t.mutation(internal.bulletinAlerts.unsubscribeByToken, { token: await makeUnsubscribeToken(EMAIL, SECRET, "bulletin-unsubscribe") });
    expect(await t.query(internal.bulletinAlerts.liveSubscriptions, {})).toEqual([]);
  });
});
