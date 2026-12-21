/**
 * Expire the generated pages a DOL status change appears on: its filing day, its filing month (and the month's card),
 * its employer and the day it was seen to change.
 *
 * THE PROBLEM THIS SOLVES. A case's own page reads the live table, so it shows a new status within minutes. The day and
 * month pages list the same case from a copy that held for up to six hours, and an employer's from one that could hold
 * for a day at Cloudflare, so one case read "Certified" on its own page and "Analyst review" on its filing day
 * (Dec 21 2026). /api/revalidate-sweep expires the fixed pages; these thousands are expired one by one, only for the
 * cases that moved.
 *
 * scripts/follow_changes.py calls it after every pass and every watched-case check, with the days and employers of the
 * moves recorded since it last ran, and drops Cloudflare's copies of the `paths` it answers.
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { entityHref } from "@/lib/entityPayload";
import { filingDayOf } from "@/lib/filingDay";
import { secretMatches } from "@/lib/secretMatch";
import { softFail } from "@/lib/softRead";
import { easternDay } from "@convex/lib/time";

/** Per call: the caller sends more in several calls. A weekday's moves reach about 200 filing days. */
const MAX_DAYS = 400;
const MAX_EMPLOYERS = 800;
const MAX_CHANGE_DAYS = 14;

const DAY = /^(\d{4}-\d{2})-(\d{2})$/;
/** The slug alphabet the writer produces, so nothing here can leave its path segment. */
const SLUG = /^[a-z0-9-]{1,80}$/;

const strings = (v: unknown): string[] | null => (v === undefined ? [] : Array.isArray(v) && v.every((x) => typeof x === "string") ? [...new Set(v as string[])] : null);

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body = (await request.json().catch(softFail("api/revalidate-changes/route.json", null))) as Record<string, unknown> | null;
  const filed = strings(body?.filed);
  const changed = strings(body?.changed);
  const employers = strings(body?.employers);
  if (!body || !filed || !changed || !employers) {
    return NextResponse.json({ error: "Expected { filed?: day[], changed?: day[], employers?: slug[] }" }, { status: 400 });
  }
  if (filed.length > MAX_DAYS || changed.length > MAX_CHANGE_DAYS || employers.length > MAX_EMPLOYERS) {
    return NextResponse.json({ error: "Too many pages in one call", limits: { filed: MAX_DAYS, changed: MAX_CHANGE_DAYS, employers: MAX_EMPLOYERS } }, { status: 429 });
  }
  const today = easternDay();
  const paths = new Set<string>();
  let skipped = 0;
  for (const iso of filed) {
    const [, month, day] = DAY.exec(iso) ?? [];
    // The page's own rule for a day it serves, so no address is expired that no page answers.
    if (!month || !day || !filingDayOf(month, day, today)) {
      skipped++;
      continue;
    }
    paths.add(`/perm-queue/${month}`).add(`/perm-queue/${month}/share.png`).add(`/perm-queue/${month}/${day}`);
  }
  for (const iso of changed) {
    if (DAY.test(iso) && iso <= today) paths.add(`/perm-updates/${iso}`);
    else skipped++;
  }
  for (const slug of employers) {
    if (SLUG.test(slug)) paths.add(entityHref("employer", slug));
    else skipped++;
  }
  // A literal address each, never a "[slug]" pattern: the pattern form would expire every page of its kind at once.
  for (const path of paths) revalidatePath(path);
  return NextResponse.json({ paths: [...paths], skipped, now: Date.now() });
}
