#!/usr/bin/env node
/**
 * Writes src/lib/sitemap/page-dates.json: for every page in the app, the day (the commit's own, YYYY-MM-DD) what a
 * reader gets from it last changed: its words, the figures typed among them, its links or its structured data. The
 * sitemap's lastmod, the page's "Updated" line and its dateModified all read it (src/lib/pageDates.ts).
 *
 * Why not the last commit to touch it: Google uses lastmod only when it's "consistently and verifiably accurate", and
 * says a significant change is one to the main text, the structured data or the links. A class name, a layout, an
 * import, a comment or a refactor isn't one, and dating a page by them made 193 of 212 pages say the same day.
 *
 * Which files a page renders from: lib_page_inputs.mjs. What counts as a reader's words: lib_page_words.mjs. How the
 * history is walked: lib_page_days.mjs. Data isn't here at all: a page that prints live figures also takes its data's
 * day, whichever is newer.
 *
 * Needs the history, and reads old versions of the files. The deploy's clone has every commit without contents, so the
 * versions are fetched in one request. In a shallow clone, or if that fetch fails, the committed file is left alone and
 * the run says so.
 *
 *   node scripts/page_dates.mjs                 # run from v2/
 *   node scripts/page_dates.mjs --why /about    # the commit that dated a page, and the words that changed; writes nothing
 */
import { writeFileSync } from "node:fs";

import { git } from "./lib_page_inputs.mjs";
import { pageDays } from "./lib_page_days.mjs";

const OUT = "src/lib/sitemap/page-dates.json";
const asked = process.argv.indexOf("--why");

if (git(["rev-parse", "--is-shallow-repository"]).trim() === "true") {
  console.log(`::warning::shallow clone: ${OUT} left as committed (fetch with depth 0 to refresh it)`);
  process.exit(0);
}

let days;
try {
  days = pageDays({ why: asked > 0 });
} catch (e) {
  if (asked > 0) throw e;
  console.log(`::warning::${OUT} left as committed: ${String(e?.message ?? e).split("\n")[0]}`);
  process.exit(0);
}

if (asked > 0) {
  const routes = process.argv.slice(asked + 1);
  for (const [route, { day, commit, gained, lost }] of days) {
    if (routes.length && !routes.includes(route)) continue;
    console.log(`${route}  ${day}  ${git(["log", "-1", "--format=%h %s", commit]).trim()}`);
    console.log(`    + ${gained.slice(0, 40).join(" ")}\n    - ${lost.slice(0, 40).join(" ")}`);
  }
} else {
  const sorted = Object.fromEntries([...days].map(([route, d]) => [route, d.day]).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(OUT, JSON.stringify(sorted, null, 2) + "\n");
  console.log(`${OUT}: ${days.size} pages dated`);
}
