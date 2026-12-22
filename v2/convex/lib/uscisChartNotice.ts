import type { UscisChartMonth } from "./bulletinChartWords";
import { SITE_URL } from "./links";
import { createLogger } from "./logging";

const log = createLogger("UscisChartNotice");

/**
 * The months of USCIS's filing-chart notice, from the site, which reads the notice once a day (/api/uscis-charts).
 * Null when it can't be read: the alert then goes without the sentence rather than waiting or guessing.
 */
export async function readUscisCharts(): Promise<UscisChartMonth[] | null> {
  const secret = process.env.REVALIDATE_SECRET;
  if (!secret) return null;
  try {
    const res = await fetch(`${SITE_URL}/api/uscis-charts`, {
      method: "POST",
      headers: { "x-revalidate-secret": secret },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      log.warn("USCIS's chart notice couldn't be read from the site", { status: res.status });
      return null;
    }
    const body = (await res.json()) as { months?: UscisChartMonth[] | null };
    return body.months ?? null;
  } catch (e) {
    log.warn("USCIS's chart notice couldn't be read from the site", { error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}
