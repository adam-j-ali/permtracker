import "server-only";

import { searchNameOrLetters } from "./entities";
import { searchLiveOnlyEmployers } from "./liveEmployers";
import { getSocTitle } from "./socTitles";
import { titleKey } from "@/lib/socTitleKey";
import { socGroup } from "@/lib/socCode";
import { SEARCH_TEXT_MAX, SEARCH_TEXT_MIN } from "@/lib/search/limits";
import { isWithheldQuery, neutralPageEntry } from "@/lib/privacy/withheld";
import type { FindName, FindReads } from "@/lib/search/find";
import { unpackCourtPages } from "@/lib/search/courtPages";
import { getCourtPages } from "./courtPages";

/**
 * The names the homepage's one box asks about (GET /find, src/lib/search/find.ts): the published employers and law
 * firms whose names hold the words (the name search the palette asks, with its letters twin, so "walmart" meets
 * WAL-MART), the employers DOL hasn't published yet, and how many filings the words name as a job title.
 *
 * NEVER A WITHHELD NAME. Words that are a name withheld at its owner's request find no name of that kind, and a
 * neutral page ("Law firm 3") is never opened from typed words: either would tell the reader who it stands for.
 */

/** Each kind's busiest names read: enough to tell one name from several. */
const NAMES_READ = 8;
const LIVE_READ = 4;

export async function findNames(text: string): Promise<FindName[]> {
  const t = text.trim();
  if (t.length < SEARCH_TEXT_MIN || t.length > SEARCH_TEXT_MAX) return [];
  const employerOk = !isWithheldQuery("employer", t);
  const firmOk = !isWithheldQuery("attorney", t);
  const [employers, firms, live] = await Promise.all([
    employerOk ? searchNameOrLetters("employer", t, NAMES_READ) : Promise.resolve([]),
    firmOk ? searchNameOrLetters("attorney", t, NAMES_READ) : Promise.resolve([]),
    employerOk ? searchLiveOnlyEmployers(t, LIVE_READ) : Promise.resolve([]),
  ]);
  const out: FindName[] = [
    ...employers.map((r) => ({ kind: "employer" as const, name: r.name, slug: r.slug, cases: r.total })),
    ...firms.map((r) => ({ kind: "attorney" as const, name: r.name, slug: r.slug, cases: r.total })),
    // Live cases held, not a lifetime count: the smaller figure, so a published page of the same name wins.
    ...live.map((r) => ({ kind: "employer" as const, name: r.name, slug: r.slug, cases: r.cases })),
  ];
  return out.filter((n) => n.slug && n.name && !neutralPageEntry(n.kind, n.slug));
}

/** Filings employers made under the words as a job title, every code together; 0 for words that aren't one. */
export async function findJobFilings(text: string): Promise<number> {
  const key = titleKey(text);
  if (key.length < SEARCH_TEXT_MIN) return 0;
  const answer = await getSocTitle(key);
  return answer?.total ?? 0;
}

async function findTitlePage(title: string): Promise<{ title: string; href: string } | null> {
  const answer = await getSocTitle(titleKey(title));
  return answer?.slug ? { title: answer.title, href: `/soc-codes/${answer.slug}` } : null;
}

/** The job group a title's LCAs are filed under most; null for words that are no title filed on one. */
export async function findJobCode(title: string): Promise<string | null> {
  const key = titleKey(title);
  if (key.length < SEARCH_TEXT_MIN) return null;
  const [top] = [...((await getSocTitle(key))?.codes ?? [])].sort((a, b) => b.lca - a.lca);
  return top && top.lca > 0 ? socGroup(top.soc) : null;
}

export const FIND_READS: FindReads = { jobCode: findJobCode, names: findNames, jobFilings: findJobFilings, titlePage: findTitlePage, courtPages: async () => unpackCourtPages(await getCourtPages()) };
