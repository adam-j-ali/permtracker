import { NextResponse } from "next/server";

import { warnForSlug } from "@/lib/db/warn";
import { slugify } from "@/lib/entitySlug";
import { inLayoffWindow } from "@/lib/layoffCheck";
import { getLayoffTwoYears } from "@/lib/db/layoffTwoYears";

/**
 * One employer's WARN notices dated in a window, for the case page's layoff check (src/lib/layoffCheck.ts). The same
 * public notices the employer's page lists. A failed read answers 503, never an empty list: no notices and couldn't
 * read them are different answers.
 *
 * `?area=` instead answers the employers of one area of /layoffs' two-year count, whose rows the page doesn't carry
 * (src/lib/layoffTwoYears.ts).
 */
export const dynamic = "force-dynamic";

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AREA = /^[A-Za-z0-9-]{1,80}$/;
const CACHED = { "Cache-Control": "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400" };

const UNREAD = () => NextResponse.json({ error: "The layoff notices couldn't be read. Try again." }, { status: 503 });

async function areaRows(key: string) {
  const unknown = () => NextResponse.json({ error: "Give one of the areas on the layoffs page." }, { status: 400 });
  if (!AREA.test(key)) return unknown();
  try {
    const area = (await getLayoffTwoYears())?.areas.find((a) => a.key === key);
    return area ? NextResponse.json({ rows: area.rows }, { headers: CACHED }) : unknown();
  } catch {
    return UNREAD();
  }
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const area = q.get("area");
  if (area !== null) return areaRows(area);
  const slug = (q.get("slug") ?? "").slice(0, 160);
  const from = q.get("from") ?? "";
  const to = q.get("to") ?? "";
  if (!slug || slugify(slug) !== slug || !DAY.test(from) || !DAY.test(to) || from > to) {
    return NextResponse.json({ error: "Give an employer page's slug and a from and to day (YYYY-MM-DD)." }, { status: 400 });
  }
  try {
    const notices = (await warnForSlug(slug, 200)).filter((n) => inLayoffWindow(n.noticeDate, { from, to }));
    return NextResponse.json({ notices }, { headers: CACHED });
  } catch {
    return UNREAD();
  }
}
