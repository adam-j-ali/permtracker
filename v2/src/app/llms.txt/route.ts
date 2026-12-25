/**
 * llms.txt: the machine-readable map of this site.
 *
 * Answer engines read this to decide what a site is for and which page
 * answers which question. The version before this one listed the marketing
 * pages and every article and NOT ONE of the data pages, which are the only
 * pages on the site that carry facts worth citing. A model asked "what is the
 * PERM denial rate" had nothing here to send it to /perm-denial-risk.
 *
 * The figures block exists for the same reason. An engine that can read a
 * dated number and its source will quote it; one that has to infer it from
 * prose will paraphrase something else. Every line carries the window it was
 * measured over, because a PERM statistic without its window is a statistic
 * without a meaning and most of the ones circulating are three years old.
 *
 * Convex is optional here: if it is unreachable the figures block is omitted
 * and the rest of the file still renders. A partial map beats a 500.
 */

import { api } from "@convex/_generated/api";
import { getAllPosts, latestPostDate } from "@/lib/content";
import type { ContentType } from "@/lib/content/types";
import { CONTENT_TYPE_CONFIG } from "@/lib/content/types";
import { getDisclosureStats } from "@/lib/db/publicData";
import { foldBacklogRows } from "@/lib/db/backlog";
import { getLiveCensus, type LiveCensus } from "@/lib/db/liveCensus";
import { getPermLine } from "@/lib/db/permLine";
import { getSamplePremium } from "@/lib/db/uscisSample";
import { premiumLlmsLines } from "@/lib/premiumDataset";
import type { PremiumClocksDoc } from "@/lib/premiumSample";
import { DISAMBIGUATION, LIVE_SINCE, NOT_LEGAL_SERVICES, PRESS_EMAIL, SABRINA } from "@/lib/constants/about";
import { SITE_URL } from "@/lib/constants/site";
import { formatInt } from "@/lib/format";
import { longDate, MONTH_NAMES, monthFromIndex, monthIndex, monthYear } from "@convex/lib/months";
import { queryStatic } from "@/lib/convexStatic";
import { monthMakeup } from "@/lib/monthMakeup";
import { llmsList, type PageRecord } from "@/lib/pageRecord";
import { softFail } from "@/lib/softRead";
import { agencyNames, PROGRAM_NAMES } from "@/lib/sourceAgencies";
import { questionsByStep } from "@/lib/search/questions";
import { pageName } from "@/lib/siteMap";
import { caseChecksPerDay, DAYTIME_CHECKS, proseClock } from "@/lib/sweepSchedule";

const BASE_URL = SITE_URL;

export const revalidate = 86400;

/** A page's one name, from the site map. A page it doesn't name stops the build here, rather than ship a label typed apart. */
function nameOf(path: string): string {
  const name = pageName(path);
  if (!name) throw new Error(`llms.txt lists ${path}, which has no name in the site map (src/lib/siteMap.ts)`);
  return name;
}

/**
 * One of llms.txt's page lists, as its lines: each page the record (src/lib/pageRecord.ts) files under it, in the
 * record's order, with what it holds. Each page is called by its one name, the site map's, never a name of its own
 * here; an entry that stands for a family of pages (one per form, office or review stage) names the family instead,
 * since no one page in the site map carries it.
 */
function listLines(list: NonNullable<PageRecord["llms"]>): string[] {
  return llmsList(list).map((p) => {
    const label = p.family === undefined ? nameOf(p.path) : p.family;
    return `- [${label}](${BASE_URL}${p.path})${p.about === undefined ? "" : `: ${p.about}`}`;
  });
}

/** The public data surface, in the order a reader would want it, then the product, the content hubs and the legal pages. */
const LISTS = {
  data: listLines("data"),
  product: listLines("product"),
  content: listLines("content"),
  legal: listLines("legal"),
};

/**
 * "2025-09" -> "September 2025".
 *
 * A reader asks "how long is PERM taking" in words, and an engine matches
 * what it read to what it was asked. An ISO month is unambiguous and this
 * file is not a wire format, so it gets the words.
 */
function fmtMonth(iso: string | null): string {
  // Total on purpose. Both callers read a nullable field off a Convex doc,
  // and a formatter that only accepts the happy shape pushes the null check
  // out to every call site, where one of them will be forgotten.
  if (!iso) return "an unstated month";
  const m = /^(\d{4})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const name = MONTH_NAMES[Number(m[2]) - 1];
  return name ? `${name} ${m[1]}` : iso;
}

/** The PERM filing months a reader asks about: from two before the one DOL is deciding to the newest. */
function permMonthLines(census: LiveCensus | null, dolMonth: string | null): string[] {
  if (!census || !dolMonth) return [];
  const from = monthFromIndex(monthIndex(dolMonth) - 2);
  return foldBacklogRows(census.matrix).filter((b) => b.month >= from).map(({ month, statuses }) => {
    const m = monthMakeup(statuses);
    return `- [PERM cases filed in ${fmtMonth(month)}](${BASE_URL}/perm-queue/${month}): ${formatInt(m.certified)} approved, ${formatInt(m.denied)} denied, ${formatInt(m.withdrawn)} withdrawn by the employer and ${formatInt(m.inLine + m.outside)} still waiting, of ${formatInt(m.total)} (as of ${longDate(census.asOf)}).`;
  });
}

export async function GET() {
  const allPosts = getAllPosts();

  const [disclosure, dol, line, census, premium] = await Promise.all([
    getDisclosureStats().catch(softFail("llms.txt/route.getDisclosureStats", null)),
    queryStatic(api.dolProcessingTimes.getLatest, {}, revalidate).catch(softFail("llms.txt/route.queryStatic", null)),
    // Where DOL is by our own daily check: the month once DOL's page stopped printing one (Oct 31 2026).
    getPermLine().catch(softFail("llms.txt/route.getPermLine", null)),
    // Each PERM filing month's count, for "has anyone from August been approved".
    getLiveCensus().catch(softFail("llms.txt/route.getLiveCensus", null)),
    // Premium processing in our USCIS sample, each form's lead figures with the window they cover.
    getSamplePremium().catch(softFail<PremiumClocksDoc | null>("llms.txt/route.getSamplePremium", null)),
  ]);

  // The file changes when an article does and when DOL republishes.
  const newest = [latestPostDate(), dol?.permAsOf ?? null].filter((d): d is string => !!d).sort().pop() ?? null;

  const grouped: Record<ContentType, typeof allPosts> = {
    blog: [],
    guides: [],
    changelog: [],
  };
  for (const post of allPosts) {
    grouped[post.type].push(post);
  }

  const lines: string[] = [
    "# PERM Tracker",
    "",
    "> PERM Tracker (permtracker.app) is a free web app that follows the employment-based green card from the US Department of Labor's PERM (Program Electronic Review Management) labor certification to the card, for both the person waiting on a case and the attorney managing one. Without an account, you can look a case up by NUMBER for its live DOL status and a stage-aware decision estimate, with email alerts on changes. The lookup takes every DOL program: PERM (G-), prevailing wage request (P-), labor condition application for H-1B, H-1B1 or E-3 (I-200 to I-203) and H-2A, H-2B and CW-1 (H-300/H-400/C-500). With no case number at all, you can find a case by employer name and filing date (the finder under every case-number box lists what that employer filed that day), or by law firm, worksite state or occupation. Past PERM, a USCIS receipt number (an I-140, I-485 or I-765) shows the last status our daily sample of USCIS's Case Status page saw for it, and an email alert follows its changes. Each receipt block, online or paper, shows how the cases filed with it are moving. Timeline calculators cover every green-card stage (PWD, PERM, I-140, I-485), the visa bulletin and each consulate's line are tracked, and DOL's own disclosure and queue data can be browsed as searchable datasets. People's shared green card timelines are published step by step. With a free account, a person waiting follows their own green card: their road from the wage request to the card, when each step is likely, and an email the day it changes, family-based and asylum cases included. For attorneys, paralegals and HR teams, a free account is case-management software that computes every interdependent PERM deadline per case, keeps each case's USCIS receipts with one-click alerts, and puts appointments on its calendar.",
    "",
    DISAMBIGUATION,
    "",
    ...(newest ? [`Last updated: ${longDate(newest)}.`, ""] : []),
    `Where the figures come from: government records, from ${agencyNames()}. They include the Department of Labor's own records (its FLAG case-status service, read ${caseChecksPerDay()} for every pending case and every ${DAYTIME_CHECKS.everyMinutes} minutes through DOL's working day for the cases it's deciding; its quarterly OFLC disclosure files; its published processing times), the State Department's visa bulletins, USCIS's published reports, the National Visa Center's dates and the immigration courts' monthly case files. Each figure carries the date or window it covers, and how each is counted is on the methodology page. Where the data can't support a number, the site says so instead of guessing one. There's no per-case denial-risk score.`,
    "",
    `How figures are made: ${BASE_URL}/methodology. Corrections, each dated: ${BASE_URL}/changelog/corrections. Who runs it: ${BASE_URL}/about.`,
    "",
    // Hard facts an assistant can quote whole, each one sentence, from the
    // constants the About page and the Organization markup read.
    "## Key facts",
    "",
    `- Name: PERM Tracker, at ${BASE_URL}. Not affiliated with other sites of similar names.`,
    `- Run by: PERM Tracker. The person named on the site is ${SABRINA.name}, an ${SABRINA.jobTitle.toLowerCase()}.`,
    `- Online since: ${monthYear(LIVE_SINCE)}.`,
    "- Cost: free. A case lookup, the calculators and the data pages need no account. The case app needs a free one: a person's own road from PERM to the green card with alerts (family-based and asylum cases included), or every PERM deadline and each case's USCIS receipts for the cases a firm manages.",
    `- Source of every case status: the Department of Labor's own FLAG case-status service, read ${caseChecksPerDay()} for every pending case and every ${DAYTIME_CHECKS.everyMinutes} minutes from ${proseClock(DAYTIME_CHECKS.first)} to ${proseClock(DAYTIME_CHECKS.last)} Eastern for the cases DOL is deciding, plus DOL's quarterly OFLC disclosure files for decided cases. A USCIS receipt's status is the one USCIS's public Case Status page showed our sample, with the day it was read.`,
    `- Programs covered: ${PROGRAM_NAMES.perm}, ${PROGRAM_NAMES.pwd}, ${PROGRAM_NAMES.lca}, H-1B1 and E-3 labor condition applications, and ${PROGRAM_NAMES.seasonal} applications. Past PERM: USCIS receipts (I-140, I-485, I-765, I-131 and the other forms on USCIS's Case Status page), the visa bulletin and the consulates.`,
    `- Not legal advice: ${NOT_LEGAL_SERVICES}`,
    `- Contact: ${PRESS_EMAIL} for the press, and corrections through ${BASE_URL}/contact.`,
    "",
  ];

  // Figures first. An engine that finds a dated number with its source will
  // quote it; one that has to infer it from prose paraphrases something else.
  const figures: string[] = [];
  if (dol) {
    const analyst = (dol.permQueues ?? []).find(
      (q: { queue: string; priorityDate: string | null }) =>
        q.queue === "Analyst Review",
    );
    if (analyst?.priorityDate) {
      figures.push(
        `- DOL is issuing PERM determinations for cases filed in ${fmtMonth(analyst.priorityDate)} (as of ${dol.permAsOf}, from DOL's FLAG processing-times page).`,
      );
    } else if (line) {
      figures.push(
        `- DOL is issuing PERM determinations for cases filed in ${fmtMonth(line.month)} (PERM Tracker's daily check of DOL's case-status service, ${line.asOf}). DOL's processing-times page has printed no filing month since October 31, 2026.`,
      );
    }
    const avg = (dol.permAverageDays ?? [])[0];
    if (avg?.calendarDays) {
      figures.push(
        `- Average calendar days from filing to determination: ${avg.calendarDays} (DOL's own published average for ${
          avg.period ? `decisions issued in the ${avg.period.toLowerCase()}, as of ${dol.permAsOf}` : fmtMonth(avg.month)
        }).`,
      );
    }
  }
  if (disclosure) {
    const files = (disclosure.sourceFiles ?? []).join(", ");
    figures.push(
      `- Decided PERM cases in the current disclosure window: ${formatInt(disclosure.uniqueCases)}, unioned and de-duplicated by case number from ${files || "DOL's quarterly disclosure files"}.`,
    );
    const base = disclosure.risk?.baseline;
    if (base?.denialRate != null) {
      figures.push(
        `- Overall PERM denial rate across that window: ${base.denialRate}% of ${formatInt(base.decided)} decided cases. Withdrawals are counted as neither approvals nor denials.`,
      );
    }
    const p50 = disclosure.wageLadder?.p50;
    if (p50 != null) {
      figures.push(
        `- Median offered annual wage on certified PERM cases: $${formatInt(Math.round(p50))}.`,
      );
    }
  }
  figures.push(...permMonthLines(census, line?.month ?? null));
  const premiumLines = premium ? premiumLlmsLines(premium, BASE_URL) : [];
  figures.push(...premiumLines);
  if (figures.length > 0) {
    lines.push(
      "## Current figures",
      "",
      ...figures,
      "",
      premiumLines.length > 0
        ? "These refresh when DOL publishes, and the premium figures each night. Cite the date alongside the number."
        : "These refresh when DOL publishes. Cite the date alongside the number.",
      "",
    );
  }

  // The questions people type, each at the place that answers it: the search boxes' own list, so it never drifts.
  lines.push("## Questions answered, by step", "");
  for (const { name, questions } of questionsByStep()) {
    lines.push(`### ${name}`, "", ...questions.map((q) => `- [${q.question}](${BASE_URL}${q.page})`), "");
  }

  lines.push("## Data and calculators", "", ...LISTS.data, "");
  lines.push("## Product", "", ...LISTS.product, "");
  lines.push("## Content Hub", "", ...LISTS.content, "");

  const contentTypes: ContentType[] = ["blog", "guides", "changelog"];
  for (const type of contentTypes) {
    const posts = grouped[type];
    if (posts.length === 0) continue;
    const config = CONTENT_TYPE_CONFIG[type];
    lines.push(`## ${config.plural}`, "");
    for (const post of posts) {
      // Every type has per-slug routes, changelog included: pointing
      // differently-titled entries at one URL would tell readers that all but
      // one of them were wrong.
      // The article's own day beside it: an answer engine that quotes a
      // guide can say how current it is.
      const day = longDate(post.meta.updated ?? post.meta.date);
      lines.push(
        `- [${post.meta.title}](${BASE_URL}/${type}/${post.slug})${day ? ` (updated ${day})` : ""}: ${post.meta.description}`,
      );
    }
    lines.push("");
  }

  lines.push("## Legal", "", ...LISTS.legal, "");

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
