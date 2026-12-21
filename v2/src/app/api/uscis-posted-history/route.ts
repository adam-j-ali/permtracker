import { NextResponse } from "next/server";

import { getPostedHistory, getUscisPosted } from "@/lib/db/uscisPosted";
import { postedChoices, postedLine } from "@/lib/postedHistory";
import { FORM_PAGES } from "@/lib/uscisForms";

/**
 * GET /api/uscis-posted-history?form=N-400&subtype=160A&office=HOU
 *
 * One row of USCIS's posted processing times (a form's category at one office), every posting since March 2022, worded
 * as the form's page words its first line (src/lib/postedHistory.ts). A form page's chooser asks it when a reader picks
 * another category or office: the page ships only the line it opens on. A row is known when it's one of a form page's
 * own and USCIS's newest posting prints a figure for it; anything else answers 404 without reading its history. A
 * failed read answers 503 and says so, never an empty line.
 */

export const dynamic = "force-dynamic";

const CODE_RE = /^[A-Za-z0-9()_-]{1,24}$/;

const notFound = (message: string) =>
  NextResponse.json({ ok: false, message }, { status: 404, headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } });

const unreadable = (e: unknown) => {
  console.error("[uscis-posted-history] read failed", e);
  return NextResponse.json(
    { ok: false, message: "USCIS's posted times couldn't be read just now. Try again in a minute." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
};

export async function GET(req: Request) {
  const url = new URL(req.url);
  const form = (url.searchParams.get("form") ?? "").trim();
  const subtype = (url.searchParams.get("subtype") ?? "").trim();
  const office = (url.searchParams.get("office") ?? "").trim();
  // The form page whose rows these are: its own form, or a supplement it lists beside it.
  const page = FORM_PAGES.find((p) => p.form === form || (p.alsoPosted ?? []).includes(form));
  if (!page || !CODE_RE.test(subtype) || !CODE_RE.test(office)) {
    return notFound("form, subtype and office must name a row a form page lists, like form=N-400&subtype=160A&office=HOU.");
  }
  let posted;
  try {
    posted = await getUscisPosted();
  } catch (e) {
    return unreadable(e);
  }
  const choices = postedChoices(posted, [page.form, ...(page.alsoPosted ?? [])]);
  const choice = choices.find((c) => c.form === form && c.subtype === subtype);
  if (!posted || !choice || !choice.offices.some((o) => o.code === office)) {
    return notFound(`USCIS's newest posting prints no time for ${form} ${subtype} at ${office}.`);
  }
  let points: [string, number][];
  try {
    points = await getPostedHistory(form, subtype, office);
  } catch (e) {
    return unreadable(e);
  }
  const line = postedLine(posted, choices, choice, office, points);
  if (!line) return notFound(`No posting of ${form} ${subtype} at ${office} is held.`);
  return NextResponse.json(
    { ok: true, line },
    // USCIS posts about once a month and the copy is read twice a day: an hour behind is the most a reader sees.
    { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600" } },
  );
}
