import "server-only";

import { cache } from "react";

import { rows } from "@/lib/db/client";
import { beforeFirstLoad } from "@/lib/db/firstLoad";
import { softFail } from "@/lib/softRead";
import { chartMonthsOf, parseUscisChartMonths, USCIS_CHARTS_URL, type UscisCharts } from "@/lib/uscisCharts";

/**
 * The chart USCIS accepts, by month: the table scripts/ingest_uscis_charts.py fills from USCIS's notice once a day,
 * which keeps each month after the notice moves on. Until its first load the notice itself is read. Never fatal: a
 * page without it says what the bulletin says and leaves USCIS's choice out.
 */
export const getUscisCharts = cache(async (): Promise<UscisCharts | null> => {
  const months = await getUscisChartMonths();
  return months?.[0] ?? null;
});

/** One month's charts, or null for a month nothing was read for. */
export const getUscisChartsFor = async (month: string): Promise<UscisCharts | null> =>
  (await getUscisChartMonths())?.find((m) => m.month === month) ?? null;

/** Every month held, newest first: the API's /v1/visa-bulletin/uscis-charts. Null when it couldn't be read. */
export const getUscisChartMonths = cache(async (): Promise<UscisCharts[] | null> => {
  const held = await rows<{ month: string; filing: string; chart: string }>("SELECT month, filing, chart FROM uscis_chart_months ORDER BY month DESC")
    .catch(beforeFirstLoad<{ month: string; filing: string; chart: string }[]>([]))
    .catch(softFail("uscisCharts.months", null));
  if (held === null) return null;
  return held.length > 0 ? chartMonthsOf(held) : readNotice();
});

/** USCIS's notice read off its page, at most once a day (the fetch's window). */
async function readNotice(): Promise<UscisCharts[] | null> {
  try {
    const res = await fetch(USCIS_CHARTS_URL, {
      headers: {
        // uscis.gov answers a bare UA inconsistently and intermittently 403s
        // datacenter addresses. One honest browser-like set, and no retries.
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(6000),
      // The pages' own window: a fetch's revalidate caps the page's.
      next: { revalidate: 86400 },
    });
    if (!res.ok) {
      console.warn("[uscisCharts] USCIS answered", res.status);
      return null;
    }
    const months = parseUscisChartMonths(await res.text());
    const charts = months[0];
    if (!charts?.employment) console.warn("[uscisCharts] the page loaded but no employment-based chart was read", charts?.month ?? "no month");
    return months.length > 0 ? months : null;
  } catch (e) {
    console.warn("[uscisCharts] read failed", e instanceof Error ? e.message : e);
    return null;
  }
}
