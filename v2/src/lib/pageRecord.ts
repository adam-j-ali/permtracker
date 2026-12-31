import "server-only";

import { MONTH_FORMS } from "@convex/lib/monthAlerts";
import { reviewStages } from "@/components/rfi/stageMeta";
import { API_BASE, MCP_TOOLS, MCP_URL } from "@/lib/api/openapi";
import { RIVALS } from "@/lib/compare/rivals";
import { checkedPhrase } from "@/lib/compare/trackers";
import { SITE_URL } from "@/lib/constants/site";
import { CONTENT_TYPE_CONFIG } from "@/lib/content/types";
import { BROWSE_BUCKETS } from "@/lib/entityBrowse";
import { TRACKER_FORMS } from "@/lib/uscisFormFaces";
import { FORM_PAGES } from "@/lib/uscisForms";
import { FIELD_OFFICES, POSTED_PLACES, USCIS_OFFICES } from "@/lib/uscisOffices";
import { CENTERS, SERVICE_CENTERS_PATH } from "./serviceCenters";
import { API_PLANS } from "@convex/lib/apiPlans";
import { PREMIUM_FORMS } from "@convex/lib/perm";
import { andWords } from "@convex/lib/format";

/**
 * Every public page the sitemap, llms.txt and scripts/known-routes.json list: one record each (Dec 9 2026).
 *
 * Before, a new page was typed into each of the three, and they drifted: a page in one and not another, or described
 * three ways. Now a page joins all three here:
 *   - the sitemap's pages.xml lists every record with a `sitemap` number, in that number's order, with its card;
 *   - llms.txt lists every record with an `llms` list, in this file's order, under its one name from the site map
 *     (src/lib/siteMap.ts, where the page's name and its place in the menus live) and with what it holds;
 *   - scripts/known-routes.json, which the Python and Node gates read, is written from here by
 *     src/app/__tests__/page-lists-unchanged.test.ts (`-u` rewrites it once a page is added).
 * That test also holds pages.xml and llms.txt word for word, so a change here shows as the text search engines and
 * assistants will read.
 *
 * Server only: the descriptions are about 45 KB, and the site map ships to every page's browser code.
 */

interface Placed {
  /** The page's address. */
  path: string;
  /**
   * Its place in the sitemap's pages.xml, which lists the pages in this number's order (the order means nothing to a
   * search engine: a new page takes the next number). Absent: left out of the sitemap, for a page that asks not to be
   * indexed, an article (the sitemap lists those itself), or an entry standing for a family of pages.
   */
  sitemap?: number;
  /** Its social card, public/og/<card>.jpg, named with it in the sitemap. Absent until the card's file is drawn. */
  card?: string;
  /** Whether known-routes.json lists it. By default, every page the sitemap lists but the homepage. */
  known?: boolean;
  /** The pages under it known-routes.json lists with it: its review stages, or its letters with entries. */
  children?: readonly string[];
}

type Listed =
  | { llms?: undefined; family?: undefined; about?: undefined }
  /** A link with no description: the Terms and their kin. */
  | { llms: "legal"; family?: undefined; about?: undefined }
  | {
      /** The llms.txt list it sits in: "Data and calculators", "Product" or "Content Hub". */
      llms: "data" | "product" | "content";
      /** For an entry standing for a family of pages (one per form, office or stage): its name, llms.txt's label. */
      family?: string;
      /** What llms.txt says the page holds, after its name. */
      about: string;
    };

export type PageRecord = Placed & Listed;

/** The A to Z letters, less those with no page (`letters("x", "z")`). */
function letters(...without: string[]): string[] {
  return BROWSE_BUCKETS.filter((b) => !without.includes(b));
}

/** The review stages with a page of their own, each at /perm-rfi-audit/<slug>. */
const REVIEW_STAGE_SLUGS = reviewStages().map((s) => s.slug);

export const PAGE_RECORD: readonly PageRecord[] = [
  // llms.txt's "Data and calculators"
  // The sitemap lists the bare path only: a `?case=` result asks not to be indexed and names this page as its
  // canonical, and listing results would open about 412,000 addresses of crawl space.
  {
    path: "/perm-case-status",
    sitemap: 108,
    card: "perm-case-status",
    llms: "data",
    about:
      "Check a case number for its live DOL status, its place in the queue, and a stage-aware decision estimate. Takes every DOL program on the same case-number counter: PERM (G-), prevailing wage requests (P-), labor condition applications for H-1B, H-1B1 and E-3 workers (I-200 to I-203), and H-2A, H-2B and CW-1 applications (H-300-, H-400-, C-500-). Works for PENDING cases as well as decided ones, because it asks DOL directly instead of reading the quarterly files. Free, no account, and it emails when the status changes. No case number? Search by employer name instead.",
  },
  {
    path: "/uscis-account-reader",
    sitemap: 114,
    card: "uscis-account-reader",
    llms: "data",
    about:
      "Type a receipt number to open your own case data at USCIS in your own browser (what people call checking the USCIS API), paste what it shows, and see each update by date, silent ones too, with what its code means and what usually came next for other people, by our own count. Or look up any code in a searchable list (FTA0, FTA1, IAF, H008 and hundreds more). Each meaning says where it comes from: USCIS's own code lists, our reading of people's own updates, or that USCIS doesn't say. It runs in the browser and never signs in. Nothing is sent unless you tick a box to save the updates to a green card timeline. That keeps each update's day, form and code, never a name, A-Number, date of birth, address or receipt number, and each timeline is checked before it shows.",
  },
  {
    path: "/uscis-silent-updates",
    sitemap: 164,
    card: "uscis-silent-updates",
    llms: "data",
    about:
      "How many silent updates come before an I-485 approval, how often they come, when the first one comes and what comes after FTA0. How long people's USCIS accounts took to show a first silent update or code, the gap between two, what came next and the stage they came in, by office, category, country and form, from what people posted publicly and shared here. Updates came more often just before approvals, but most updates weren't followed by one within 30 days.",
  },
  {
    path: "/uscis-case-statuses",
    sitemap: 87,
    card: "uscis-case-statuses",
    llms: "data",
    about:
      "USCIS's case statuses in ten kinds, from received to approved, denied or rejected: what each means, what to do next, and USCIS's own wording for each.",
  },
  {
    path: "/uscis-receipt-blocks",
    sitemap: 109,
    llms: "data",
    about:
      "Type a receipt number or block, an IOE number or a service center's (EAC, WAC, LIN, SRC, NBC, MSC, YSC), to see how cases filed near it are moving: the share of each IOE block's cases we checked USCIS shows as approved, per form, with a 95% margin, the newest block where approvals appear, and each service center block's cases checked so far by status. It opens with the receipt month USCIS has reached for each form and counts the receipts USCIS issues a day. Each block's page has a card for one form at a time (every case's status as one bar with its counts and, in a block checked whole, how many were approved today, yesterday and on each day before, made to screenshot), the blocks either side, when its cases were received, and the receipt numbers checked with the last status seen for each (that list is kept out of search engines). From the USCIS receipts we check. Anyone can follow a block by email: when every number is checked, when its approved share passes a quarter, a half and three quarters, and each Monday. A block can be asked for a whole check, and a fully checked one for a new check a week later.",
  },
  {
    path: "/uscis-case-status",
    sitemap: 113,
    card: "uscis-case-status",
    llms: "data",
    about:
      "Type a USCIS receipt number (three letters and ten digits, like EAC3512345678) for the last status we saw for that exact number, with the day it saw it. A number not checked yet gets a card saying it's queued and when its answer shows. Below the answer: the numbers around yours with their statuses, the office behind the prefix and the conventional reading of the digits. A free email alert writes when its status changes, usually within the hour. USCIS's own Case Status Online gives today's answer. USCIS's record of the I-140, I-485 or I-765, distinct from the DOL PERM lookup.",
  },
  {
    path: "/after-perm",
    sitemap: 82,
    card: "after-perm",
    llms: "data",
    about:
      "The hub for the steps after PERM. It opens with what a USCIS update means: a receipt's last status we saw, a silent update or an account code like FTA0, how the cases filed near a receipt are moving, and what each USCIS status means. Then each step in order, with its pages and calculators: the I-140, the visa bulletin, the I-485 with its work permit and travel document and the field offices, the consulate, and the dates after the green card.",
  },
  {
    path: "/today",
    sitemap: 81,
    card: "today",
    llms: "data",
    about:
      "The hub, one page with everything. A box for any DOL case number or USCIS receipt first, then the wage request, PERM, I-140 and visa bulletin on one board (how long each step is taking now, from DOL's, USCIS's and the State Department's own records, and whether each line moved forward or back), each step picked with who files it and how long it takes, the PERM queue drawn as filing months with the month DOL is deciding, the day's PERM decisions by outcome, every status cases wait in, the newest bulletin's moves for every employment category, and every data page, step by step.",
  },
  {
    path: "/perm-queue",
    sitemap: 35,
    card: "perm-queue",
    llms: "data",
    about:
      "The PERM board, one page: which filing month DOL is deciding by PERM Tracker's check of DOL's case status, today's decisions so far with the time of the read, every filing month as bars (filed in or decided in, by month, quarter or fiscal year, each against the period before or a year earlier), each month opening its own page (/perm-queue/2026-08: how many PERMs filed that month are approved, denied, withdrawn or waiting, and when DOL's line reaches it), its days and its cases; when DOL will likely start the next filing month; decisions by day, week, month and year against a year earlier; how many PERM cases, wage requests, H-1B LCAs and H-2A, H-2B and CW-1 filings DOL received each day; and how long PERM takes, our measured wait first and DOL's own average after it. Its sections: #today, #months, #decisions, #filings, #wait. Each day's decisions have their own address (/perm-updates/2026-11-10).",
  },
  {
    path: "/perm-decision-activity",
    sitemap: 118,
    card: "perm-decision-activity",
    llms: "data",
    about:
      "The PERM board's record: every case DOL moved on any day or range, and PERM decisions week by week since 2007, with the outcome mix and the busiest days.",
  },
  {
    path: "/debarments",
    sitemap: 84,
    card: "debarments",
    llms: "data",
    about:
      "Every employer, attorney and agent barred from PERM, H-1B, H-2A or H-2B filings, with the period and the violation as DOL published them.",
  },
  {
    path: "/debarments/settlements",
    sitemap: 85,
    card: "settlements",
    llms: "data",
    about:
      "Every Justice Department settlement with an H-1B, H-2A or PERM sponsor since June 2025 (OpenAI, Cloudera and Instacart among them), and DOL's suspension of Cloudera's PERM processing with the 24 months without PERM it agreed to. Each sits beside what DOL's case record shows for the company.",
  },
  {
    path: "/perm-employers/under-review",
    sitemap: 117,
    card: "perm-employers-under-review",
    llms: "data",
    about:
      "Whether an employer is suspended from PERM: type its name to see how many of its pending cases DOL holds and since when. Then every employer with PERM cases outside DOL's normal queue (on hold, at RFI, or appealing a denial), by count and share, the days DOL moved an employer's cases in bulk, the employers whose cases move slower than others filed in the same months, and the 180-day mark 20 CFR 656.31(b)(2) sets for the October 8, 2026 suspensions.",
  },
  {
    path: "/perm-rfi-audit",
    sitemap: 116,
    card: "perm-rfi-audit",
    children: REVIEW_STAGE_SLUGS,
    llms: "data",
    about:
      "How many pending cases sit in a request for information, an audit or an appeal, and the measured funnel of how RFIs resolve.",
  },
  {
    path: "/perm-rfi-audit/reconsideration-appeals",
    llms: "data",
    family: "PERM reconsideration appeals: how long cases wait",
    about:
      "Every PERM case waiting on a motion to reconsider a denial, with the day each wait began, DOL's last posted month for the queue, and every case answered since August 30, 2026, with where it went and how long it took. The same page exists for each review stage: rfi-issued, application-on-hold, nord-issued, request-for-review, balca-appeals.",
  },
  {
    path: "/perm-denial-risk",
    sitemap: 115,
    card: "perm-denial-risk",
    llms: "data",
    about:
      "How often DOL approves PERM, from its own disclosure files with the count and dates, beside the newest 30 days of decisions PERM Tracker's check saw. Then denial rates by ETA-9089 answer, offered wage band, occupation, state and fiscal year. Group rates only: there's deliberately no per-case risk score.",
  },
  {
    path: "/perm-wages",
    sitemap: 48,
    card: "perm-wages",
    llms: "data",
    about:
      "Median offered annual wage for every occupation in the disclosure window, with filing volume and approval rate. These are wages employers committed to in a federal filing. They aren't survey estimates.",
  },
  {
    path: "/perm-wages/browse",
    sitemap: 102,
    card: "perm-wages-browse",
    children: letters("x", "y", "z"),
    llms: "data",
    about:
      "Every occupation with a PERM record here, grouped by the first letter of its title, with how many sit behind each letter, each letter a page of links to every occupation's wages.",
  },
  {
    path: "/perm-employers",
    sitemap: 98,
    card: "perm-employers",
    llms: "data",
    about:
      "Every company that filed a PERM case, ranked by volume, with approval rate and typical processing days. Each employer's page answers what people search about it. Does it sponsor green cards (its PERM filings) or H-1B visas (its LCAs and USCIS approvals)? What does it pay sponsored workers? How long do its PERM cases take, and are any on hold? Every answer comes from DOL's and USCIS's own files, and these are past filings: whether it sponsors someone now depends on the job and the employer. Each page also adds the federal records matched to it by name: DOL debarments, WARN layoff notices, Wage and Hour cases and OSHA inspections.",
  },
  {
    path: "/perm-employers/browse",
    sitemap: 100,
    card: "perm-employers-browse",
    children: letters(),
    llms: "data",
    about:
      "Every employer with a PERM record here, grouped by the first letter of its name, with how many sit behind each letter, each letter a page of links to every employer's own record.",
  },
  {
    path: "/perm-attorneys",
    sitemap: 99,
    card: "perm-attorneys",
    llms: "data",
    about: "Every law firm filing PERM cases, with volume, approval rate and typical processing days.",
  },
  {
    path: "/perm-attorneys/browse",
    sitemap: 101,
    card: "perm-attorneys-browse",
    children: letters(),
    llms: "data",
    about:
      "Every law firm with a PERM record here, grouped by the first letter of its name, with how many sit behind each letter, each letter a page of links to every firm's own record.",
  },
  {
    path: "/perm-by-state",
    sitemap: 47,
    card: "perm-by-state",
    llms: "data",
    about: "PERM filing volume, approval rate and wages by worksite state, on a map and in a table.",
  },
  {
    path: "/perm-cases",
    sitemap: 103,
    card: "perm-cases",
    llms: "data",
    about:
      "Every PERM case: DOL's published files, plus every pending and newly decided case from DOL's case status, searchable by employer, job title and filing month.",
  },
  {
    path: "/pwd-cases",
    sitemap: 104,
    card: "pwd-cases",
    llms: "data",
    about:
      "The wage request board, one page: the filing day DOL is deciding PERM prevailing wage requests on by PERM Tracker's check of DOL's case status, today's determinations so far with the time of the read, every filing month as bars (filed in, by our check, or decided in, by DOL's published files, by month, quarter or fiscal year, each against the period before or a year earlier), a filing month opened to its days, what DOL did each day and the requests filed each day, how long requests take, and every request (ETA-9141), found by employer, job title and filing month, with the case number, filing date, DOL's current status and the wage DOL set. Its sections: #now, #months, #today, #days, #wait, #browse.",
  },
  {
    path: "/lca-cases",
    sitemap: 105,
    card: "lca-cases",
    llms: "data",
    about:
      "The H-1B LCA board, one page: the filing day DOL is deciding labor condition applications on by PERM Tracker's check of DOL's case status, today's certifications (DOL issues them in one batch each working morning) with the time of the read, every filing month as bars (filed in or decided in, by month, quarter or fiscal year, each against the period before or a year earlier), a filing month opened to its days, what DOL did each day and the LCAs filed each day, how many working days LCAs take, and every H-1B, H-1B1 and E-3 LCA (ETA-9035), found by employer, job title and filing month, with the case number, filing date, DOL's current status and the wage offered. Its sections: #now, #months, #today, #days, #wait, #browse.",
  },
  {
    path: "/seasonal-cases",
    sitemap: 106,
    card: "seasonal-cases",
    llms: "data",
    about:
      "The seasonal and CNMI work board, one page for H-2A, H-2B and CW-1 with a picker for one program or all three (?program=h-2a, h-2b or cw-1): the filing day DOL is deciding H-2B and CW-1 prevailing wage requests on by PERM Tracker's check of DOL's case status, what DOL decided on its newest working day (read early the next morning) with the time of the read, every filing month as bars (applications filed in, by our check, or decided in, by DOL's published files, by month, quarter or fiscal year, each against the same period a year earlier), a filing month opened to its days, what DOL did each day and the filings each day, how long these take, each form and DOL's decisions week by week, and every H-2A application (ETA-9142A, H-300-) or job order (ETA-790A, JO-A-300-), H-2B application (ETA-9142B, H-400-), CW-1 application (ETA-9142C, C-500-) and H-2B or CW-1 wage request (P-400-, P-500-), found by employer, job title and filing month, with DOL's current status. Its sections: #now, #months, #today, #days, #wait, #forms, #browse.",
  },
  {
    path: "/case-search",
    sitemap: 107,
    card: "case-search",
    llms: "data",
    about:
      "One search over every record PERM Tracker holds: PERM, prevailing wage requests, H-1B LCAs and H-2A, H-2B and CW-1 filings together, the USCIS receipts its sample checked, immigration court cases, green card and visa timelines people shared with the account updates (silent updates and codes) they reported, and the agencies' own published tables. Any one field alone, several or none: an employer, a law firm, a case number, a city, a form, an office or a date, sorted by any column, grouped, charted by month and downloaded. DOL publishes its programs separately; here an employer's filings come back together, each labelled with its program.",
  },
  {
    path: "/calculators",
    sitemap: 38,
    card: "calculators",
    llms: "data",
    about:
      "Every calculator in one place, from the wage request to citizenship, the H-1B and OPT, with what each one answers.",
  },
  {
    path: "/tools/perm-timeline-calculator",
    sitemap: 10,
    card: "perm-timeline-calculator",
    llms: "data",
    about:
      "Reads a filing month against where DOL's queue actually is, and withholds an estimate when the cohort is too young to measure.",
  },
  {
    path: "/tools/perm-deadline-calculator",
    sitemap: 37,
    card: "perm-deadline-calculator",
    llms: "data",
    about:
      "The ETA-9089 filing window, recruitment timing and the quiet period, per 20 CFR 656.17, and whether the prevailing wage expiration still limits them (recruitment begun before the determination). Copies every date as text, saves them as a calendar file with reminders, or carries them into a saved case.",
  },
  {
    path: "/tools/pwd-calculator",
    sitemap: 11,
    card: "pwd-calculator",
    llms: "data",
    about: "PWD queue position and expiration under the OEWS wage-year rule.",
  },
  {
    path: "/tools/green-card-timeline",
    sitemap: 9,
    card: "green-card-timeline",
    llms: "data",
    about:
      "Every step to an employment-based green card dated from the reader's own dates and today's DOL and USCIS figures, with the government fees.",
  },
  {
    path: "/lca-wages",
    sitemap: 49,
    card: "lca-wages",
    llms: "data",
    about:
      "An H-1B salary lookup by employer, job and state: what one employer offered for a job beside every employer, or a job's wage by worksite state and year, from the yearly wages on certified LCAs in DOL's own disclosure files.",
  },
  {
    path: "/h1b-employers",
    sitemap: 50,
    card: "h1b-employers",
    llms: "data",
    about:
      "The 100 busiest H-1B employers each fiscal year, nationally and in each state, ranked two ways: certified LCAs from DOL's disclosure files (by worksite, and the page names the first year held) and approvals from USCIS's H-1B Employer Data Hub (FY2009 on, by the petitioner's address), with positions, typical yearly wage and each employer's full record.",
  },
  {
    path: "/perm-case-alerts",
    sitemap: 52,
    card: "perm-case-alerts",
    llms: "data",
    about:
      "Free email alerts with no account: a PERM, wage request, LCA, H-2A, H-2B or CW-1 case number (a status change emailed, usually within minutes on weekdays), a pasted list of up to 100 case numbers confirmed by one email, a USCIS receipt's status, a receipt block's news or a daily email of the blocks that moved, a filing month DOL reaches, a visa bulletin line that moves, or an employer's PERM cases (every status change of every case, or only the days DOL moves them as a group). A case, a receipt, a receipt block and a bulletin line can send a browser notification instead.",
  },
  {
    path: "/h1b-cap-exempt-employers",
    sitemap: 53,
    card: "h1b-cap-exempt-employers",
    llms: "data",
    about:
      "The colleges and universities, affiliated nonprofits and research organizations whose wage requests tell DOL that ACWIA covers them. These are the kinds of employer the H-1B cap leaves out (8 CFR 214.2(h)(8)(iii)(F)). For each: its kind, state, certified H-1B LCAs and USCIS approvals, and its LCAs month by month against everyone else's, from DOL's and USCIS's own files.",
  },
  {
    path: "/law-firm-rankings",
    sitemap: 51,
    card: "law-firm-rankings",
    llms: "data",
    about:
      "The 100 busiest immigration law firms in each fiscal year whose DOL files name the firm, nationally and in each state: PERM decisions with the certified share and typical days to certify, and certified H-1B LCAs with positions, each counted where the job is. It ranks firms only and names no individual attorney. It shows volume and outcomes and gives no rating.",
  },
  {
    path: "/policy-changes",
    sitemap: 83,
    card: "policy-changes",
    llms: "data",
    about:
      "Rules in the pipeline (OIRA review, public inspection, the Federal Register, and the Unified Agenda), documents filed for public inspection the day before they publish, the White House's presidential actions the day they're posted, every Federal Register rule, notice and presidential document on PERM, prevailing wages, the work visas, green cards, asylum, TPS, DACA and naturalization, and the announcements of USCIS (newsroom and Policy Manual), DOL and OFLC. The agencies' own words and dates, linked. No summaries, no predictions.",
  },
  // Out of the sitemap on purpose: the page asks not to be indexed (it renders whatever employers its query names,
  // so there's nothing stable to index), and listing it would ask search engines to index a page that refuses
  // (sitemap-excludes-noindex.test.ts). robots.txt disallows its query form.
  {
    path: "/perm-employers/compare",
    known: true,
    llms: "data",
    about:
      "Two to four PERM sponsors side by side from DOL's own files: filings, certification and denial counts with their interval, typical days, typical wage, what's pending now, and the occupations and states each files for.",
  },
  {
    path: "/tools/compare-my-offer",
    sitemap: 54,
    card: "compare-my-offer",
    llms: "data",
    about:
      "Where an offered salary sits among certified H-1B LCAs and PERM offers for the same occupation and state, as a rank out of 100. The offer is placed in the browser and never sent to the site.",
  },
  {
    path: "/perm-case-statuses",
    sitemap: 86,
    card: "perm-case-statuses",
    llms: "data",
    about:
      "What each DOL FLAG status means for a PERM, a prevailing wage request or an H-1B LCA (analyst review, RFI issued, on hold, appeals, certified, expired), with the regulation that defines it or a note that none does, and today's count.",
  },
  {
    path: "/visa-bulletin/categories",
    sitemap: 46,
    card: "visa-bulletin-categories",
    llms: "data",
    about:
      "The visa bulletin, one page per line, employment-based (EB-1 to EB-5, Other Workers, the EB-5 set-asides) and family-sponsored (F1 to F4), for India, China, Mexico, the Philippines and the rest of the world: both charts this month, the final action cutoff a fiscal year at a time, and USCIS's own counts behind the line.",
  },
  {
    path: "/visa-bulletin/family",
    sitemap: 97,
    card: "visa-bulletin-family",
    llms: "data",
    about:
      "Every family-sponsored cutoff (F1, F2A, F2B, F3, F4) from the visa bulletin archive by country: the latest final action and dates-for-filing cutoffs, how far each moved, and every retrogression, with a check of your own date. No queue position, because USCIS publishes no family inventory.",
  },
  {
    path: "/layoffs",
    sitemap: 96,
    card: "layoffs",
    llms: "data",
    about:
      "WARN Act layoff and closing notices as 47 states and DC publish them, matched by name to the employers in DOL's PERM record, each linked to the state's own file.",
  },
  {
    path: "/open-data",
    sitemap: 91,
    card: "open-data",
    llms: "data",
    about:
      "Two datasets as CSV and JSON, free for non-commercial reuse with credit under CC BY-NC 4.0 (news, research and teaching may use them in any publication): every visa bulletin cutoff (employment and family, final action and dates for filing, by category and country) back to June 2005, every one since October 2014, and every reading of DOL's PERM and prevailing wage processing-times page we've kept. Beside them, totals to quote with credit and a link, offered as no file: our USCIS case status sample, USCIS's posted processing times and quarterly figures, and the timelines people report.",
  },
  {
    path: "/developers",
    sitemap: 92,
    card: "developers",
    llms: "data",
    about:
      `A free JSON API for US immigration data at ${API_BASE}, with keys from Settings. The free plan allows ${API_PLANS.free.perMinute} calls a minute and ${API_PLANS.free.perDay} a day. OpenAPI 3.1 describes it in full at ${API_BASE}/openapi.json and a Postman collection is at ${API_BASE}/postman.json for trying it. With a key, webhooks report the moves of a case or an employer it follows. A search for agents at ${SITE_URL}/.well-known/search?q=your+words answers in Markdown with the matching pages, employers, law firms and articles.`,
  },
  {
    path: "/developers/mcp",
    sitemap: 140,
    card: "developers-mcp",
    llms: "data",
    about:
      `At ${MCP_URL}, with no key needed. Its ${MCP_TOOLS.length} read-only tools cover every read endpoint. They look up a PERM, prevailing wage, H-1B LCA, H-2A, H-2B or CW-1 case, estimate a PERM decision date, and read DOL's queues and the visa bulletin. They also answer with employer, law firm and occupation records, USCIS figures, consulate lines and reported timelines.`,
  },
  {
    path: "/app",
    sitemap: 93,
    card: "app",
    llms: "data",
    about:
      "How to add PERM Tracker to the home screen of an iPhone, iPad or Android phone, or install it on a computer. It then opens full screen like an app. Where the browser offers its own install prompt, the page has a button that opens it.",
  },
  {
    path: "/extension",
    sitemap: 94,
    llms: "data",
    about:
      "A free Chrome extension, not in the Chrome Web Store yet. Its toolbar popup looks up a PERM, prevailing wage, H-1B LCA, H-2A, H-2B or CW-1 case by number, a USCIS receipt (its block's figures, its status on the receipt page), a receipt block, an employer and a visa bulletin line, and, signed in with a PERM Tracker account, shows the saved cases with their next deadlines, receipts and alerts. On a job posting (LinkedIn, Indeed, Glassdoor, Handshake, Wellfound, Dice, and any page with JobPosting structured data on a click) it shows the employer's PERM and H-1B record from DOL's files, and quotes the posting when it says it won't sponsor.",
  },
  {
    path: "/badges",
    sitemap: 90,
    card: "badges",
    llms: "data",
    about:
      "Embeddable SVG badges of DOL's own published figures, and every calculator, estimate and chart plus the case lookup as an iframe for other sites, with the HTML to copy.",
  },
  {
    path: "/estimate-scorecard",
    sitemap: 89,
    card: "estimate-scorecard",
    llms: "data",
    about:
      "How close the decision-date estimates land: a backtest that rebuilds DOL's queue on a past day and grades thousands of real decisions, a random pick of pending cases recorded before the outcome and graded after, and the hand-recorded worked examples. Never edited.",
  },
  {
    path: "/glossary",
    sitemap: 88,
    card: "glossary",
    llms: "data",
    about:
      "Every term of the employment-based green card defined in plain words with the regulation it comes from (PERM, PWD, priority date, cutoff, retrogression, RFI, audit, BALCA, portability), each linked to the page where it meets real data.",
  },
  {
    path: "/tools/rfi-deadline",
    sitemap: 55,
    card: "rfi-deadline",
    llms: "data",
    about:
      "The last day to answer a PERM request for information, counted from the date on DOL's letter under 20 CFR 656.20(a)(2), with the calendar around it.",
  },
  {
    path: "/tools/pwd-validity",
    sitemap: 56,
    card: "pwd-validity",
    llms: "data",
    about:
      "When a prevailing wage determination expires under 20 CFR 656.40(c), including the OEWS wage-year rule, and the recruitment or filing that must start inside it.",
  },
  {
    path: "/wage-violations",
    sitemap: 58,
    card: "wage-violations",
    llms: "data",
    about:
      "Every Wage and Hour case DOL concluded under the H-1B, H-2A and H-2B programs since FY2005, from DOL's own compliance file: violations, back wages the employer agreed to pay and workers owed, by fiscal year and by employer.",
  },
  {
    path: "/tools/cap-gap-calculator",
    sitemap: 59,
    card: "cap-gap-calculator",
    llms: "data",
    about:
      "How far a pending H-1B cap petition extends an F-1 student's status and OPT (until April 1 of the fiscal year since 89 FR 103054, effective January 17, 2025, or the approved start if earlier), and the OPT unemployment days used and left (90, or 150 with STEM OPT), counted from the EAD's start and the job dates the way SEVIS counts them, from 8 CFR 214.2(f).",
  },
  {
    path: "/tools/asylum-clock",
    sitemap: 61,
    card: "asylum-clock",
    llms: "data",
    about:
      "When an asylum applicant may file Form I-765 (150 days on the clock, 8 CFR 208.7(a)(1)(i)) and when a card can be issued (180 days, 208.7(a)(1)(v)), counted from the filing date or the days USCIS's Case Status Online or the immigration court's line gives; what stops the clock at USCIS and in court; and when the annual asylum fee falls due.",
  },
  {
    path: "/tools/annual-asylum-fee",
    sitemap: 144,
    card: "annual-asylum-fee",
    llms: "data",
    about:
      "The annual asylum fee of H.R. 1 (8 U.S.C. 1808): what it costs and what it cost before, who owes it (the main applicant on a Form I-589 pending a year), the day it next falls due from the day the application was filed, how to pay USCIS online or the immigration courts through their payment portal, and what a court order has put on hold for people who missed it.",
  },
  {
    path: "/tools/unlawful-presence",
    sitemap: 142,
    card: "unlawful-presence",
    llms: "data",
    about:
      "Whether the 3-year or 10-year unlawful presence bar of INA 212(a)(9)(B) applies to one plain overstay or stay without inspection, and the day it ends, counted from the I-94's end date and the day of leaving; it gives no date, and says to ask an attorney, for D/S admissions, pending applications, minors, asylum, protections, court cases, earlier stays and the permanent bar.",
  },
  {
    path: "/tools/rfe-response-deadline",
    sitemap: 60,
    card: "rfe-response-deadline",
    llms: "data",
    about:
      "The day USCIS must receive the answer to a request for evidence or a notice of intent to deny: the period on the notice (at most 84 days, 30 for a NOID, 8 CFR 103.2(b)(8)(iv)), 3 days more when it was mailed (8 CFR 103.8(b)), and a weekend or federal holiday last day run to the next business day (8 CFR 1.2), as the USCIS Policy Manual states it.",
  },
  {
    path: "/tools/i751-filing-window",
    sitemap: 62,
    card: "i751-filing-window",
    llms: "data",
    about:
      "The 90 days to file the I-751 that removes the conditions on a two-year green card, from the date the card expires (8 CFR 216.4(a)(1)), counted as USCIS's own calculator counts them, with what happens when the window is missed.",
  },
  {
    path: "/tools/green-card-renewal",
    sitemap: 133,
    card: "green-card-renewal",
    llms: "data",
    about:
      "The first day a ten-year green card can be renewed with Form I-90: six months before the date it expires (8 CFR 264.5(b)(2) and the form's own instructions), with what filing earlier risks, how long the receipt notice extends the card, and where a two-year card goes instead.",
  },
  {
    path: "/tools/n400-early-filing",
    sitemap: 63,
    card: "n400-early-filing",
    llms: "data",
    about:
      "The first day a green card holder can apply for citizenship: 90 days before five years as a permanent resident, or three married to a U.S. citizen (INA 334(a), 8 CFR 334.2(b), USCIS Policy Manual Volume 12), and no earlier than three years of marriage on that path.",
  },
  {
    path: "/tools/n400-physical-presence",
    sitemap: 150,
    card: "n400-physical-presence",
    llms: "data",
    about:
      "Days in the US for the N-400 from the trips entered: whether 913 of five years (548 of three, married to a U.S. citizen) are met, what a trip over 180 days or a year or more does to continuous residence, the first day to file again, and the trips laid out as the form asks (8 CFR 316.5, USCIS Policy Manual Volume 12). Runs in the browser.",
  },
  {
    path: "/n400-by-field-office",
    sitemap: 146,
    card: "n400-by-field-office",
    llms: "data",
    about:
      "When an N-400 (citizenship application) is likely decided, by the day it was filed and the USCIS field office it's at: the months a quarter, half and four in five of the people still waiting from that day are decided by, at three speeds the office has really worked at. With every office's posted time, the filing month it's halfway through, how many are waiting and decided a month, which offices are fastest and slowest for someone filing now, where the line is growing, the N-400s of members of the military, the country's decisions by month, and what the same sum would have said on past quarter ends beside what happened. It also shows how the answer for one filing day has moved over past quarters, compares two field offices for the same filing day (#two-offices, the offices in the address, never the day), and sets the time USCIS posted when each recent month's applicants filed beside how many of them have a decision now. Built from USCIS's quarterly counts by office, its monthly report and our own checks of N-400 receipts.",
  },
  {
    path: "/n400-by-field-office/chicago-illinois",
    llms: "data",
    family: "One page per USCIS field office for the N-400",
    about:
      `A page for each of the ${FIELD_OFFICES.length} USCIS field offices at /n400-by-field-office/<office> (for example chicago-illinois, tampa-florida, san-jose-california): the time USCIS posts for an N-400 there and every posting since March 2022, the filing month the office is halfway through, when a case filed on any day is likely decided at the office's fastest and slowest recent speeds, how long someone filing now waits there against the other offices, whether its line grows, how the answer for one filing day has moved quarter by quarter, each open filing month in a table, the office's quarterly counts, and the same estimate checked against past quarters.`,
  },
  {
    path: "/immigration-by-state",
    sitemap: 148,
    card: "immigration-by-state",
    llms: "data",
    about:
      "Which USCIS field office is mine: type a ZIP code to get the field office, the times USCIS posts there and the asylum office, by USCIS's own list of ZIP codes. A page for each state, the District of Columbia, Puerto Rico, Guam and the U.S. Virgin Islands lists the field offices and asylum offices that serve it.",
  },
  {
    path: "/immigration-by-state/texas",
    llms: "data",
    family: "One page per state on its immigration offices and courts",
    about:
      "A page for each state at /immigration-by-state/<state> (for example texas, georgia, north-dakota): every USCIS field office that serves it, those outside the state included, with the counties each serves, the posted N-400 and family-based I-485 times and the waiting N-400s, I-130s and I-485s; its immigration courts with their waiting cases; its asylum office; ICE detention in the state; and its PERM certifications, top employers, top jobs and newest month's layoff notices.",
  },
  {
    path: "/tools/cspa-age-calculator",
    sitemap: 64,
    card: "cspa-age-calculator",
    llms: "data",
    about:
      "Whether a child on a parent's green card still counts as under 21 under the Child Status Protection Act: the CSPA age (INA 203(h)(1)), the day the visa counted as available from the bulletin archive, and the one-year deadline to file, by USCIS's Policy Manual.",
  },
  {
    path: "/tools/h1b-six-year-limit",
    sitemap: 57,
    card: "h1b-six-year-limit",
    llms: "data",
    about:
      "When H-1B status maxes out, the last day to file a PERM so one-year extensions stay available under AC21 section 106(a), and the 240-day rule (8 CFR 274a.12(b)(20)) for work while a timely extension waits. Dates with citations, no prediction.",
  },
  {
    path: "/lca-wage-sources",
    sitemap: 77,
    llms: "data",
    about:
      "Where H-1B prevailing wages come from, by fiscal year: DOL's OES data, private salary surveys (publishers and survey names) or union contracts, and the employers that use surveys most, from DOL's LCA files.",
  },
  {
    path: "/tools/ead-extension",
    sitemap: 75,
    llms: "data",
    about:
      "Whether a work permit was automatically extended by its renewal, and to when: nothing for renewals received on or after October 30, 2025 (8 CFR 274a.13(e)), up to 540 days before that under 274a.13(d).",
  },
  {
    path: "/sponsor-finder",
    sitemap: 74,
    llms: "data",
    about:
      "Employers that file PERM cases for a job, typed in plain words: each employer's filings, approval rate, typical offered wage and typical time to a decision for that job and state. The list filters and sorts by any of them, and by industry, cases waiting with DOL now, H-1B transfers and likely cap-exempt status. Each employer links to its full record. A second view lists jobs open now at employers that have filed PERM, by title, state and what the posting says about visa sponsorship, for the employers whose job list can be read.",
  },
  {
    path: "/perm-by-the-numbers",
    sitemap: 80,
    card: "perm-by-the-numbers",
    llms: "data",
    about:
      "The PERM totals DOL's own case records add up to and DOL doesn't publish, counted from its case status: cases waiting by stage and filing month, holds by employer with the day each began, decisions per day, new filings by week, job and employer, employers new to PERM, RFIs issued per week, wage requests waiting, and every reading of DOL's processing-times page, and which visa PERM workers held, by fiscal year with the share for H-1B holders. Under them, every program at a glance: one dated figure for each, in the order a case meets them, each linking its own page: the wage request and PERM waits, the I-140, NIW, I-485 and work permit times, the visa bulletin's EB-2 date, approved petitions waiting for a visa, the busiest field office, the NVC waiting list and consulates, then the H-1B lottery, LCAs, the I-129, H-2B and O-1, work visa interviews, the family I-130, asylum, the immigration courts, TPS, DACA, citizenship, USCIS receipts and people's reported timelines.",
  },
  {
    path: "/perm-recruitment",
    sitemap: 78,
    llms: "data",
    about:
      "Where PERM employers recruit and how long before filing, from DOL's Form 9089 Section H over every decided case filed on the current form: the Sunday ads and the newspapers by state, the additional steps, the notice of filing, and the days from each step to filing.",
  },
  {
    path: "/perm-layoff-disclosures",
    sitemap: 79,
    card: "perm-layoff-disclosures",
    llms: "data",
    about:
      "Each employer's answer to Form 9089's layoff question (Section G, Item 12: a layoff in the job's occupation, in the area, in the six months before filing), from DOL's PERM files: the share of applications saying yes each fiscal year since FY2015, the employers and occupations with the most, how those cases ended against the rest, and every employer that said yes.",
  },
  {
    path: "/opt-employers",
    sitemap: 73,
    llms: "data",
    about:
      "ICE's own top-200 lists of employers of F-1 students on OPT, STEM OPT and CPT, for every year ICE published one, as ICE printed them.",
  },
  {
    path: "/tools/h1b-lottery-odds-calculator",
    sitemap: 72,
    llms: "data",
    about:
      "The OEWS wage level an H-1B offer meets for its occupation and work areas, read live from DOL's wage search, the level 8 CFR 214.2(h)(8)(iii)(A)(4) assigns, and DHS's estimated chance of selection at that level.",
  },
  {
    path: "/tools/uscis-case-inquiry",
    sitemap: 76,
    card: "uscis-case-inquiry",
    llms: "data",
    about:
      "When will USCIS decide my case? From a form, an office and a receipt date: a likely answer for the people still waiting (an N-400 field office's own counts, or the months ahead at USCIS's newest pace), the day half of such cases were decided by (USCIS's quarterly typical time), the day eight in ten were (its posted processing time), and the day USCIS will take a case inquiry (its 93% rule, or six months where it posts no time). Then the steps after: an e-Request, a congressional inquiry, the CIS Ombudsman and mandamus, with a note for a congressional office drafted in the browser.",
  },
  {
    path: "/tools/job-change-check",
    sitemap: 65,
    card: "job-change-check",
    llms: "data",
    about:
      "A few answers about where a green card case stands (wage request, PERM, I-140, I-485, status) and what changing employers or a layoff does to each part: the priority date under 8 CFR 204.5(e), the I-140 under 205.1(a)(3)(iii)(C) and (D), AC21 portability under INA 204(j) and 8 CFR 245.25 (Supplement J), the PERM and wage request, and the 60-day grace period under 8 CFR 214.1(l)(2), each cited with the day it was read. From an I-140 approval date it also gives the exact day an employer's withdrawal stops revoking it and the day a pending I-485 becomes portable.",
  },
  {
    path: "/tools/wage-levels",
    sitemap: 68,
    card: "wage-levels",
    llms: "data",
    about:
      "DOL's four OEWS prevailing wage levels for any occupation in any metro or non-metro area, read live from the OFLC wage search with the series year each figure belongs to. It also estimates which level a job will likely get from what it requires, by DOL's written steps.",
  },
  {
    path: "/bright-outlook-jobs",
    sitemap: 70,
    card: "bright-outlook-jobs",
    llms: "data",
    about:
      "O*NET's Bright Outlook occupations (projected to grow 5% or more from 2025 to 2035, to have 75,000 or more openings, or new and emerging), each with BLS's projected growth, openings and typical pay, the PERM cases DOL decided under its code and its certified H-1B LCAs.",
  },
  {
    path: "/soc-codes",
    sitemap: 69,
    card: "soc-codes",
    llms: "data",
    about:
      "Type a job title to get the SOC occupation codes employers filed it under in DOL's PERM, prevailing wage and LCA files, with each code's share of the filings. Type a code to get its title, and for a 2010 code the 2018 codes it became. Each common title has its own page, every one listed A to Z at /soc-codes/browse.",
  },
  {
    path: "/soc-codes/browse",
    sitemap: 71,
    children: letters("x", "z"),
    llms: "data",
    about:
      "Every job title with a page of its own, grouped by first letter. Each title's page shows the SOC codes employers filed it under in DOL's files, and how often.",
  },
  {
    path: "/tools/green-card-fees",
    sitemap: 67,
    card: "green-card-fees",
    llms: "data",
    about:
      "USCIS filing fees for the employment-based green card, from Form G-1055 with its edition date: I-140 and the asylum program fee tier, premium processing, I-485, I-765 and I-131 per person.",
  },
  {
    path: "/uscis-filing-fees",
    sitemap: 134,
    llms: "data",
    about:
      "What USCIS charges to file each of its forms, paper beside online, in one table grouped by what the form is for: green card, work permit and travel, work visas, citizenship, asylum and other protection, waivers, adoption and investors. Every figure is from USCIS's fee schedule (Form G-1055), with its edition, a link to the form's own entry and the day it was read. It also has the premium processing fee for each form that has it.",
  },
  {
    path: "/uscis-form-editions",
    sitemap: 145,
    card: "uscis-form-editions",
    llms: "data",
    about:
      "Whether USCIS still takes the edition of a form somebody holds, and every form's newest edition date with the day it takes only that one, from USCIS's form pages and its list of form updates, read daily. It answers yes or no only where USCIS's words say it, with how to find the date and what a rejection does to a filing date.",
  },
  {
    path: "/tools/i140-trends",
    sitemap: 30,
    card: "i140-trends",
    llms: "data",
    about:
      "USCIS I-140 receipts, approvals and denials over time by petition subtype, with the quarter each figure was published for.",
  },
  {
    path: "/tools/i485-queue-position",
    sitemap: 13,
    card: "green-card-line",
    llms: "data",
    about:
      "A priority date against both visa bulletin charts and the chart USCIS takes I-485s by this month, with which way each cutoff has moved across every stored bulletin (backwards too); everyone ahead of it in EB-2, EB-3 and EB-3 Other Workers by country (approved I-140s waiting, spread by the measured PERM time, pending I-140s and current I-485s, families counted from DHS, years at State's Table V pace); the I-485s USCIS had pending ahead of it, as a range where USCIS withholds small counts; and when the date should come current at the cutoff's past pace. Every line's newest cutoffs on one board.",
  },
  {
    path: "/tools/eb2-vs-eb3",
    sitemap: 15,
    card: "eb2-vs-eb3",
    llms: "data",
    about:
      "EB-2 and EB-3 side by side for one country and priority date: this month's final action and dates-for-filing cutoffs, and the people ahead in each line as a range. Names one line as shorter only when the ranges don't overlap. It compares the people ahead in each line and makes no claim about waits.",
  },
  {
    path: "/tools/which-green-card",
    sitemap: 16,
    card: "which-green-card",
    llms: "data",
    about:
      "A few questions (sponsor, the job's minimum requirement, the person's qualifications, five statements) matched against 8 CFR 204.5's definitions and USCIS's national interest waiver test: which of EB-1A, EB-1B, EB-1C, EB-2, the EB-2 waiver, EB-3 and EB-3 Other Workers could apply, and what each needs. It's general information and isn't legal advice.",
  },
  {
    path: "/tools/which-uscis-form",
    sitemap: 143,
    card: "which-uscis-form",
    llms: "data",
    about:
      "Up to four short questions (what you want to do, where you are, who files) end on the USCIS form's name, what it's for, who files it, its fee from USCIS's fee schedule, and USCIS's own page: green card through a job or family, work permit, travel document, temporary status, replacing a green card, citizenship, asylum, TPS, DACA, appeals and hearings. Where the answer turns on facts it doesn't ask, it says so.",
  },
  {
    path: "/self-petition",
    sitemap: 17,
    card: "self-petition",
    llms: "data",
    about:
      "The two employment green cards a person files for themselves, with no job offer and no PERM: the EB-2 national interest waiver (8 CFR 204.5(k), Matter of Dhanasar) and EB-1A extraordinary ability (8 CFR 204.5(h)). USCIS's newest quarter of I-140 decisions for each against EB-2 with a PERM (approved and denied, and how many are waiting), the tests side by side, premium processing, the priority date and visa bulletin line, people's reported self-petition times, and what a founder sponsoring themselves through their own company faces under 20 CFR 656.17(l). General information, not legal advice.",
  },
  {
    path: "/immigration-courts",
    sitemap: 111,
    card: "immigration-courts",
    llms: "data",
    about:
      "Cases waiting in the US immigration courts and at each court, what each decided a fiscal year, the typical wait from the court receiving a case to a decision, how the decisions ended (ordered removed, protection granted, relief granted, voluntary departure, terminated or dismissed), the share decided in absentia and the share with a representative, and asylum applications decided and granted, worked out from the Justice Department's monthly EOIR case file. A page for each court at /immigration-courts/<court>. Court totals only: no judge, person or case is named.",
  },
  {
    path: "/immigration-courts/explore",
    sitemap: 126,
    llms: "data",
    about:
      "Every immigration court decision of the last ten fiscal years, from the Justice Department's monthly EOIR case file, counted by any mix of court, judge, fiscal year, outcome (ordered removed, protection granted, relief granted, voluntary departure, terminated, other), in absentia, representation, custody (detained, released, never detained), case type and nationality: grouped by one or several, filtered by any, every column sorted, with each group's shares over every outcome and a CSV of the view. It's the master search opened on the immigration courts. The cases can be listed one by one too, decided or still waiting, by court, judge, nationality or day, with the hearing and decision days. No person is named.",
  },
  {
    path: "/border-wait-times",
    sitemap: 147,
    card: "border-wait-times",
    llms: "data",
    about:
      "CBP's latest wait at every US land crossing with Canada and Mexico, by lane (cars, Ready Lane, SENTRI or NEXUS, on foot, trucks, FAST), with the lanes open and the hour CBP read it, searchable by crossing, town, state or the town across. CBP's own figures, posted by the hour; a lane CBP hasn't updated shows no figure, never a zero.",
  },
  {
    path: "/border-wait-times/san-ysidro",
    llms: "data",
    family: "One page per land crossing's border wait",
    about:
      "A page for each land crossing at /border-wait-times/<crossing> (san-ysidro, peace-arch, ambassador-bridge and the rest): the wait now in each lane with CBP's hour, the nearest other crossings, the usual wait by hour for today's weekday once two weeks of readings are held, with how many readings, and what to know before crossing with a case pending. No forecast.",
  },
  {
    path: "/border-encounters",
    sitemap: 128,
    card: "border-encounters",
    llms: "data",
    about:
      "US Customs and Border Protection's encounters at the borders each month since October 2020: the southwest border, the northern border and airports and seaports, by group (single adults, families, unaccompanied children, accompanied minors), with each citizenship's and each state's encounters over the last 12 months, from CBP's own nationwide encounter files. An encounter is an event, so a person met twice counts twice. Counts only; no person is named.",
  },
  {
    path: "/airport-wait-times",
    sitemap: 149,
    card: "airport-wait-times",
    llms: "data",
    about:
      "How long arriving passengers took to clear passport control at 46 US airports, from US Customs and Border Protection's Airport Wait Times: each airport's average wait for non-US passengers and for US citizens over the newest four weeks, the longest first, and which airports got slower or faster than the same month a year ago. It counts passport control only, not bags or the walk through the airport, and runs about two days behind.",
  },
  {
    path: "/airport-wait-times/jfk",
    llms: "data",
    family: "One page per US airport's passport control waits",
    about:
      "A page for each US airport CBP publishes waits for, at /airport-wait-times/<code> (jfk, sfo, lax, ord, ewr and the rest): the usual wait of non-US passengers and of US citizens, the passport control wait for a date and hour you give compared with the same days of past years (by the holiday near Thanksgiving, Easter, the Fourth of July and Christmas), the best and worst hours to land, by hour, weekday, month and terminal, each week of this year against last, the busiest days, and the longest wait of the last four weeks, from CBP's own figures.",
  },
  {
    path: "/ice-detention",
    sitemap: 127,
    card: "ice-detention",
    llms: "data",
    about:
      "How many people ICE holds in immigration detention on an average day (its average daily population), month by month since October 2018, split by the agency that made the arrest (ICE or CBP) and by criminal history (convicted, charges pending, neither); the average length of a stay; the people held on the day ICE pulled its newest data; each fiscal year's average; and every detention facility holding anyone, with its city, type, people held on an average day and average stay, from ICE's own detention statistics workbooks. Totals only, as ICE publishes them; no person is named.",
  },
  {
    path: "/immigration-judges",
    sitemap: 112,
    card: "immigration-judges",
    llms: "data",
    about:
      "Every US immigration judge who decided removal cases in the newest fiscal year, from the Justice Department's monthly EOIR case file: how many each decided, how the decisions ended (ordered removed, protection granted, relief granted, voluntary departure, terminated), removal orders in absentia, the court where each decided most, and each year's count. A judge's outcomes follow the cases the court assigns, so they describe that courtroom, not how a new case will go.",
  },
  {
    path: "/immigration-appeals",
    sitemap: 135,
    llms: "data",
    about:
      "How long an appeal to the Board of Immigration Appeals (BIA) takes, from the Justice Department's monthly EOIR case file: the share of appeals decided within 90 days, 180 days and a year, for people detained and not detained and for the person's appeals and the government's, with appeals still waiting counted as waiting; how many of the appeals filed in each quarter are decided so far; how many are waiting, by kind and by the year they were filed; appeals filed and decided each fiscal year; and how they end (the judge's decision stands, sent back to the judge, withdrawn). It also covers bond appeals, motions to reopen and appeals of denied family visa petitions such as the I-130. The typical time of the decided appeals leaves out the ones still waiting, so it understates the wait. Totals only: no person or case is named.",
  },
  {
    path: "/uscis-decisions",
    sitemap: 110,
    card: "uscis-decisions",
    llms: "data",
    about:
      `Every case the site's checks saw USCIS approve, deny or send an evidence request on each of the last days, by form, by the letters on its receipt (IOE or a service center's) and the month its receipt was issued. Each receipt shows as its block, linked to the block's page. A page for each of the ${andWords(MONTH_FORMS)} at /uscis-decisions/<form> counts the month so far: approvals and denials each day, the pace per working day beside USCIS's own count for its newest whole month, and the approved cases by the month they were filed. Where a posted processing time has run out, the page also answers whether USCIS processing times are accurate: the time posted when each month was filed beside how many of that month have a decision now.`,
  },
  {
    path: "/uscis-first-in-first-out",
    sitemap: 139,
    llms: "data",
    about:
      "Whether USCIS decides cases in the order they were filed, answered by form and filing month: of the cases the site's checks saw still waiting when the last four weeks began, how many were approved in them and how many ended another way, for every month with at least 100 waiting. It covers the I-485, I-130, N-400, I-140, I-765, I-131, I-751 and other forms with at least 200 approvals in the span, sets the filing months moving fastest beside the same months a year earlier, and lists what can hold an older case. A record of what happened to each group, never a forecast for one case.",
  },
  {
    path: "/h1b-lottery-odds",
    sitemap: 20,
    card: "h1b-lottery-odds",
    llms: "data",
    about:
      "USCIS's H-1B cap registration and selection counts for FY2021 to FY2026, the share selected each year, and DHS's own estimate (90 FR 60864) of a beneficiary's chance at each OEWS wage level under the weighted lottery that began with FY2027. Labelled as an estimate. No FY2027 count is published yet.",
  },
  {
    path: "/perm-cities",
    sitemap: 26,
    card: "perm-cities",
    llms: "data",
    about:
      "Every worksite city with 20 or more PERM decisions since FY2016 (DOL's closed-year and current files), with the approval rate, the typical certified wage, decisions by year, and the employers, occupations, industries and countries of citizenship behind them. One page per city.",
  },
  {
    path: "/perm-industries",
    sitemap: 27,
    card: "perm-industries",
    llms: "data",
    about:
      "Every industry by the NAICS code the employer entered on the form, with 20 or more PERM decisions since FY2016, titled from the Census Bureau's NAICS lists: approval rate, typical wage, top sponsors, jobs, cities and countries of citizenship. One page per six-digit code.",
  },
  {
    path: "/perm-countries",
    sitemap: 28,
    card: "perm-countries",
    llms: "data",
    about:
      "Each country's PERM decisions by fiscal year from FY2008, and its sponsors, jobs, cities, industries, education and visa at filing from FY2016. DOL's newer files leave out education.",
  },
  {
    path: "/nvc-waiting-list",
    sitemap: 21,
    card: "nvc-waiting-list",
    llms: "data",
    about:
      "The State Department's yearly count of immigrant visa applicants waiting at the National Visa Center, by family and employment category, reconciled report against report. Consular cases only, families included. Adjustments at USCIS aren't in it.",
  },
  {
    path: "/nvc-processing-times",
    sitemap: 137,
    card: "nvc-processing-times",
    llms: "data",
    about:
      "How long the National Visa Center is taking, from the State Department's weekly NVC Timeframes page: the day it has reached in creating cases, reviewing documents and answering questions, how many days behind each is, whether that's faster or slower than a month ago, every week since October 2026, and the day it should reach a date you type. Immigrant visas only: K visas, diversity visas, special immigrant visas and adoption cases aren't in State's dates.",
  },
  {
    path: "/visa-issuances",
    sitemap: 22,
    card: "visa-issuances",
    llms: "data",
    about:
      "Every immigrant visa State's consulates issued each month since March 2017, by employment and family category, by country of chargeability and by consulate, from State's own tables. Each month is checked against State's grand total. Consular issuances only: a green card granted inside the US isn't in it.",
  },
  {
    path: "/consular-posts",
    sitemap: 23,
    card: "consular-posts",
    llms: "data",
    about:
      "State's IV Scheduling Status Tool at every monthly update this site holds: for each consulate, the month of completed cases NVC is scheduling for employment, family preference and immediate relative visas, beside the immigrant visas that post issued each month. The worldwide interview pause since about August 25 2026 is dated from State's sworn court filings. A paperwork queue: it doesn't show an interview wait. Each consulate's page also has the work visas it issued (H-1B, L-1 and the rest) and every nonimmigrant class, K-1 fiancé(e) included, from State's monthly nonimmigrant tables, and the index ranks the consulates by H-1B, L-1 and K-1 visas.",
  },
  {
    path: "/visa-refusals",
    sitemap: 25,
    card: "visa-refusals",
    llms: "data",
    about:
      "State's yearly table of visa ineligibilities by ground of the law, from the Report of the Visa Office, with each year reconciled against State's own total line. It covers public charge (212(a)(4)), 221(g) and 214(b) across the years, and every ground, for immigrant and nonimmigrant visas apart, found ineligible and overcome. Worldwide and yearly only. State's dash (not applicable) is never shown as zero.",
  },
  {
    path: "/ceac-visa-status",
    sitemap: 136,
    llms: "data",
    about:
      "What each status on the State Department's visa page (CEAC) means and what to do next, for a green card or K visa and for every other visa: Application Receipt Pending, At NVC, Ready, Administrative Processing, Refused, Issued and the rest, from State's own embassies. A case held under section 221(g) shows Refused and can still be approved. State's yearly 221(g) refusals and refusals overcome are beside it, with the waits people report from the interview to the visa. PERM Tracker doesn't check a case on State's page: State asks for a code from a picture on every check.",
  },
  {
    path: "/221g-administrative-processing",
    sitemap: 131,
    llms: "data",
    about:
      "What a visa refusal under section 221(g) means and how long administrative processing takes. The State Department gives no time for it. The page has State's own words on it (Refused is what an open case shows, and there's one year to send the documents asked for), its yearly worldwide count of 221(g) refusals of nonimmigrant visas and how many were overcome, the online presence review of H-1B and H-4 applicants since December 15 2025, and what to do while waiting. Each consulate's page has a 221(g) part and a form to add how long it took.",
  },
  {
    path: "/premium-processing",
    sitemap: 130,
    llms: "data",
    about:
      "Premium processing on every USCIS form that has it, side by side: the business days USCIS gives itself to act (15 for a work visa petition on Form I-129 and most I-140s, 45 for an EB-1C or national interest waiver I-140, 30 for a student's I-539 or OPT I-765), the day the clock starts, the I-907 fee from USCIS's fee schedule, and when USCIS refunds it, with DHS's own count of refunds by form. A request for evidence stops the clock and a whole new period starts with the answer. From the day USCIS receives a petition, a calculator gives the days most premium I-140s are approved (from our own receipt sample) and the last day USCIS has, at an address that keeps the date (?received=YYYY-MM-DD).",
  },
  {
    path: "/eb-1-green-card",
    sitemap: 14,
    llms: "data",
    about:
      "The EB-1 green card's three kinds (EB-1A extraordinary ability, EB-1B outstanding researcher or academic, EB-1C multinational executive or manager): USCIS's posted I-140 time for each with its posting date, the share of decided petitions USCIS approved from its quarterly counts, who files and what shows someone qualifies from 8 CFR 204.5(h), (i) and (j), the newest visa bulletin's EB-1 final action date for each country and how it moved, and people's reported waits.",
  },
  {
    path: "/opt-tracker",
    sitemap: 138,
    llms: "data",
    about:
      "OPT and STEM OPT work permits, category (c)(3): USCIS's posted time with its posting date and every posting over time, the applications filed, approved, denied and waiting by quarter from USCIS's counts, a receipt check, DHS's listed rule on practical training, and who hires students from ICE's lists.",
  },
  {
    path: "/h-4-visa",
    sitemap: 36,
    llms: "data",
    about:
      "The H-4 visa and the H-4 spouse's work permit: USCIS's posted times for the H-4 work permit (Form I-765, category (c)(26)) filed with the extension or on its own, and for the H-4 extension and change of status on Form I-539, with the posting date; people's reported days; how the filing differs from the H-1B worker's own petition; who can get the work permit under 8 CFR 214.2(h)(9)(iv); whether it's still allowed, from DHS's own list of planned rules (RIN 1615-AD14); and a USCIS receipt check.",
  },
  {
    path: "/niw-processing-time",
    sitemap: 19,
    card: "niw-processing-time",
    llms: "data",
    about:
      "How long an EB-2 national interest waiver (an I-140 the person files for themselves) takes at USCIS: the time USCIS's processing-times page posts for NIW petitions at each office posting it now, the time within which it finished 80% of the NIW petitions it decided over the past six months, with the posting's date and the case inquiry date; every posting since March 2022, office by office (the Nebraska and Texas Service Centers until July 2025, Service Center Operations since); premium processing's 45 business days for USCIS to act, from USCIS's own premium processing page; and people's reported NIW approvals without premium processing and with it, self-reported and labelled as such beside USCIS's figure. An approved NIW isn't the green card: it waits in the EB-2 line of the visa bulletin.",
  },
  {
    path: "/o1-visa-processing-time",
    sitemap: 18,
    card: "o1-visa-processing-time",
    llms: "data",
    about:
      "How long an O-1 petition (Form I-129, the O category, O-1 and O-2 together) takes at USCIS: the time USCIS's processing-times page posts for O petitions at each office posting it now, the time within which it finished 80% of the O petitions it decided over the past six months, with the posting's date and the case inquiry date; every posting since March 2022, office by office (the California and Vermont Service Centers until July 2025, Service Center Operations since); and premium processing's 15 business days for USCIS to act, from USCIS's own premium processing page. An approved petition isn't the visa: from abroad, the visa is applied for at a consulate.",
  },
  {
    path: "/visa-processing-times",
    sitemap: 151,
    llms: "data",
    about:
      "USCIS's posted processing time for each visa's petition or application on one list, the longest first: L-1, E-1 and E-2, TN, P-1, R-1, O-1, a change to F-1, J-1 or M-1, a B-2 extension and a re-entry permit or refugee travel document, with whether premium processing is sold for it and its business days. Each row leads to the visa's own page.",
  },
  {
    path: "/l-1-visa-processing-time",
    sitemap: 152,
    llms: "data",
    about:
      "How long an L-1A or L-1B petition (Form I-129, blanket L included) takes at USCIS: its posted time with the posting's date, every posting office by office, premium processing's 15 business days, the posted months beside H-1B extensions, the L-1 and L-2 visas the consulates issued month by month and where, USCIS's requests for evidence and approvals by fiscal year, the fee, and a receipt check.",
  },
  {
    path: "/e-2-visa-processing-time",
    sitemap: 153,
    llms: "data",
    about:
      "How long USCIS takes with an E-1, E-2 or E-3 petition (a change or extension of status inside the US): its posted times with their dates and every posting, premium processing for E petitions, the E visas the consulates issued month by month and where, the fee, and that from abroad E visas are applied for at a consulate with no USCIS petition.",
  },
  {
    path: "/tn-visa-processing-time",
    sitemap: 154,
    llms: "data",
    about:
      "How long USCIS takes with a TN petition: its posted time with its date and every posting, premium processing's 15 business days, the posted months beside H-1B extensions, the TN and TD visas issued month by month and where, requests for evidence and approvals, the fee, and how Canadians and Mexicans apply without a petition.",
  },
  {
    path: "/p-1-visa-processing-time",
    sitemap: 155,
    llms: "data",
    about:
      "How long a P-1, P-2 or P-3 petition takes at USCIS: its posted time with its date and every posting, premium processing's 15 business days, the posted months beside O-1 petitions, the P visas issued month by month and where, requests for evidence and approvals, and the fee.",
  },
  {
    path: "/r-1-visa-processing-time",
    sitemap: 156,
    llms: "data",
    about:
      "How long USCIS takes with a religious worker's R-1 petition (Form I-129) and green card petition (Form I-360): both posted times with their dates and every posting, premium processing for the R-1, the R visas issued month by month and where, requests for evidence and approvals, and the fee.",
  },
  {
    path: "/f-1-change-of-status-processing-time",
    sitemap: 157,
    llms: "data",
    about:
      "How long USCIS takes to change status to F, J or M, extend it or reinstate it (Form I-539): the posted times with their dates and every posting, premium processing's 30 business days for a change to F, J or M, the student and exchange visas issued month by month, the fee, and a receipt check.",
  },
  {
    path: "/b-2-extension-processing-time",
    sitemap: 158,
    llms: "data",
    about:
      "How long USCIS takes to extend a B-1 or B-2 visit, or change to one (Form I-539): both posted times with their dates and every posting, the fee and a receipt check. No premium processing is sold for either.",
  },
  {
    path: "/reentry-permit-processing-time",
    sitemap: 159,
    llms: "data",
    about:
      "How long USCIS takes with a re-entry permit or refugee travel document (Form I-131): its posted time with its date and every posting, the fees from USCIS's fee schedule, filing from inside the US and how long each document is good for under 8 CFR part 223, and a receipt check.",
  },
  {
    path: "/humanitarian-parole",
    sitemap: 160,
    llms: "data",
    about:
      "Where each humanitarian parole program stands, each line with the official page and date: CHNV parole and family reunification parole ended, new Uniting for Ukraine supporter requests (Form I-134A) paused, re-parole on Form I-131 listed for Ukrainians and certain Afghans, and case-by-case parole still taken on Form I-131 with a supporter's Form I-134. With USCIS's quarterly counts of I-131 parole requests received, approved, denied and waiting.",
  },
  {
    path: "/refugee-admissions",
    sitemap: 161,
    llms: "data",
    about:
      "Where refugee admissions stand: entry suspended with exceptions since January 27, 2025, the FY2027 ceiling of 17,500 (primarily Afrikaners from South Africa), and the State Department's Refugee Admissions Report: refugees admitted each fiscal year since FY2001 against its ceiling, this year month by month, and by nationality. With the I-730, the green card after a year and the refugee travel document.",
  },
  {
    path: "/refugee-asylee-green-cards",
    sitemap: 163,
    llms: "data",
    about:
      "Whether USCIS is approving green cards for refugees, people granted asylum and Cubans: the I-485s it approved and denied under each basis every month since November 2022 and how many wait, from its monthly report to Congress, against an average month before the first pause (March 2025), with each hold and court order by date and source.",
  },
  {
    path: "/diversity-visa",
    sitemap: 162,
    llms: "data",
    about:
      "The diversity visa (green card lottery) status: State paused all diversity visa issuances (its update of August 31, 2026), DV-2026 ended September 30, 2026 and State's instructions page lists no DV-2027 registration, with the diversity visas State's consulates issued each month and by country.",
  },
  {
    path: "/tps",
    sitemap: 124,
    llms: "data",
    about:
      "Temporary Protected Status by country: every country with a TPS designation in force at any time since January 2025, whether its TPS is in force today, the day it ends or ended, and whether a re-registration window is open, each from the country's newest Federal Register notice or, where a court moved the day after the notice, USCIS's own country page; the court orders that moved or held the dates, each as the court's docket or USCIS's page words it (the Supreme Court's December 11, 2026 stay on Venezuela among them); and USCIS's processing time for Form I-821, its quarterly median and its posted time by country. From USCIS's quarterly report, how many TPS applications it received, approved and denied each quarter, and approvals by country.",
  },
  {
    path: "/daca",
    sitemap: 125,
    llms: "data",
    about:
      "When to file a DACA renewal (Form I-821D): USCIS recommends 120 to 150 days before the current DACA ends, worked out from the reader's own end date; USCIS's posted time for a renewal and its quarterly I-821D typical time; and where the courts leave DACA, in USCIS's own words: renewals accepted and processed, first requests accepted but not processed. From USCIS's quarterly reports, how many people have DACA, by where they were born and where they live, and how many renewals and first requests were approved and denied each fiscal year. From the USCIS receipts we check, which filing months each week's approvals came from, how many of the requests received any week since July 2025 are approved and how long they took, and the typical wait of each week's approvals. It gives no predicted date.",
  },
  {
    path: "/visa-wait-times",
    sitemap: 24,
    card: "visa-wait-times",
    llms: "data",
    about:
      "The State Department's Global Visa Wait Times table, read each month: the next interview for work visas (H-1B, L, O, P, Q), students, visitors and crew at every U.S. embassy and consulate, with each Indian consulate's work-visa wait month by month since November 2025. A free email, with no account, says when the wait a reader follows at one consulate changes. Nonimmigrant visas only. State's NA is kept as no figure.",
  },
  {
    path: "/visa-wait-times/india",
    llms: "data",
    family: "One page per country's visa interview waits",
    about:
      "A page for each country with a U.S. consulate in the State Department's Global Visa Wait Times table, at /visa-wait-times/<country> (India, China, Mexico, the Philippines and the rest): the shortest wait for a visitor, a student and a work visa interview there and the consulate that has it, every consulate side by side, how each wait moved over State's monthly readings, and whether the country is on the travel proclamation. Temporary visas only. State's NA is kept as no figure.",
  },
  {
    path: "/green-card-timelines",
    sitemap: 29,
    card: "green-card-timelines",
    llms: "data",
    about:
      "How long the I-140, I-485, biometrics, work permit, Supplement J, interview and green card took for the people who report them (family-based cases from the I-130 on, kept apart from every employment-based figure), by step, by USCIS office and service center, with the account updates and codes (FTA0, IAF, FJ and others) people saw: the PERM dates checked against DOL's record, everything after self-reported and labelled as such. People with your priority date: pick a category, a country and a priority date month to see how many who share it reported filing the I-485, a work permit, a travel document, an interview and a green card, with each step's days from five people. Anyone can add their own dates with no account and no case number; each timeline is checked before it counts, and no case number or employer is shown.",
  },
  {
    path: "/uscis-case-status/i-485",
    llms: "data",
    family: "One case status tracker per USCIS form",
    about:
      `A tracker for each of the ${TRACKER_FORMS.join(", ")} at /uscis-case-status/<form> (I-765 is the work permit or EAD, I-485 the green card application, N-400 citizenship, I-821D DACA): the receipt box, the form's usual road from its receipt as we watched it move, with what to do at each step, how the cases of that form we checked have ended as counts, and this week's approvals where counted.`,
  },
  {
    path: "/uscis-processing-times",
    sitemap: 31,
    card: "uscis-processing-times",
    llms: "data",
    about:
      "The typical months USCIS took to decide every form last quarter, from its quarterly performance workbook, beside receipts, completions and pending, and the historical typical times back to FY2016. A different number from USCIS's processing-times page, and both are shown. DACA is Form I-821D there. Its pending count, and its work permit's, include first-time requests USCIS accepts but doesn't process.",
  },
  {
    path: "/uscis-processing-times/i-485",
    llms: "data",
    family: "One page per USCIS form",
    about:
      `A page for each of the ${FORM_PAGES.filter((f) => !f.postedOnly).map((f) => f.form).join(", ")} at /uscis-processing-times/<form>: USCIS's typical months quarter by quarter for each kind of case, how many it received, decided and had waiting (its backlog), and its FY2016 to FY2024 typical times where it published them. For the ${FORM_PAGES.filter((f) => f.postedOnly).map((f) => f.form).join(", ")}, which have no row of their own in USCIS's quarterly workbook, the time USCIS posts for each office, with the day it posted it. On the ${PREMIUM_FORMS.join(", ")} pages, premium processing on the USCIS case statuses we check: how many business days a premium case usually takes to be decided, how often USCIS met the premium clock (an approval counted apart from a request for evidence) and how often it missed, with DHS's own count of fees refunded for missing it. From USCIS's own quarterly reports: the I-918, I-914 and I-360 pages give U visa, T visa, VAWA and juvenile (SIJ) petitions approved and denied each fiscal year, and how long juvenile ones have waited; the I-526 and I-526E pages give EB-5 petitions received by month, category and country of birth; the I-601, I-212 and I-612 pages give waiver applications approved and denied each quarter.`,
  },
  {
    path: "/i485-by-field-office",
    sitemap: 32,
    card: "i485-by-field-office",
    llms: "data",
    about:
      "I-485 applications received, approved, denied and pending at every USCIS field office and service center per quarter, employment-based and family-based apart, the busiest offices, the offices holding the most family-based cases, and quarters of work at each office's pace. Two offices can be compared side by side, quarter by quarter, for employment-based I-485s, family-based I-485s or I-130 petitions, with the picks in the address (#two-offices). From USCIS's quarterly counts. Withheld cells stay withheld.",
  },
  {
    path: "/i485-by-field-office/hartford-connecticut",
    llms: "data",
    family: "One page per USCIS field office and service center",
    about:
      `A page for each of the ${USCIS_OFFICES.length} offices in USCIS's quarterly I-485 file at /i485-by-field-office/<office> (for example hartford-connecticut, newark-new-jersey, national-benefits-center): employment-based and family-based I-485s received, approved, denied and pending there in recent quarters, each kind with its own pace and table. Each page opens with what the office approved and still held in USCIS's newest quarter, sets its approvals for every 100 waiting beside the middle and busiest offices, and shows where the office's pending pile ranks among the others, and the one processing time USCIS posts for employment-based cases at every field office together. A field office's page also gives the family-based time USCIS posts for that office, with every posting since March 2022. These are USCIS's own counts. No employment-based wait per office is published, and none is invented. Under them, the timelines people shared from that office, family-based ones apart (days from filing the I-485 to biometrics, the interview and the green card), self-reported, labelled as such, and shown as a median only once five people have shared. Four places USCIS posts times for outside that file have a page too, listing every form and its posted time: ${POSTED_PLACES.map((o) => `${o.name} at /i485-by-field-office/${o.slug}`).join(", ")}. A service center page links its own page under /uscis-service-centers, which holds every form USCIS times there.`,
  },
  {
    path: "/uscis-service-centers",
    sitemap: 66,
    card: "uscis-service-centers",
    llms: "data",
    about:
      "Which USCIS service center has a case, by the three letters a receipt number starts with (LIN, SRC, WAC, EAC, YSC, MSC, NBC; an IOE number names none) or by form, and every center in one table with the forms USCIS times there, its I-140 and I-485 posted times and our receipt checks of its I-140s.",
  },
  {
    path: "/uscis-service-centers/nebraska-service-center",
    llms: "data",
    family: "One page per USCIS service center and the National Benefits Center",
    about:
      `A page for each of ${CENTERS.map((c) => `${c.name} at ${SERVICE_CENTERS_PATH}/${c.slug}`).join(", ")}: USCIS's posted processing time for every form and category there, beside the other centers, with every posting since March 2022, the receipt letters, what USCIS says the center does, its I-485 counts and, for Nebraska and Texas, I-140 times people reported and our own receipt checks.`,
  },
  {
    path: "/i140-awaiting-visa",
    sitemap: 33,
    card: "i140-awaiting-visa",
    llms: "data",
    about:
      "USCIS's quarterly count of approved I-140, I-360 and I-526 petitions waiting for a visa number, by preference and country of birth, with the movement since the previous count and I-140 receipts by fiscal year for India and the top five countries.",
  },
  {
    path: "/uscis-rfe-rates",
    sitemap: 34,
    llms: "data",
    about:
      "How often USCIS sent a request for evidence before deciding an I-129 petition, per month and visa (H-1B, L-1A, L-1B, Blanket L, O, P, R-1, TN, H-2A, H-2B) since FY2015, with how many of those were approved, from USCIS's quarterly request-for-evidence files checked against their own totals. USCIS publishes no RFE counts for the I-140 or the I-485.",
  },
  {
    path: "/visa-bulletin",
    sitemap: 45,
    card: "visa-bulletin",
    llms: "data",
    about:
      "What every earlier bulletin for the coming month did, per employment category and country, beside USCIS's count of I-485 applications ahead of each cutoff, with a chart comparing countries' cutoffs over time. Measured from the archive and never predicted. It rolls forward when the next bulletin lands.",
  },
  {
    path: "/how-perm-works",
    sitemap: 141,
    card: "guides",
    llms: "content",
    about:
      "PERM in pictures for someone new to it: the wage request, recruitment, DOL's review, the I-140, the visa wait and the card, with who does each step and how long each takes now.",
  },
  {
    path: "/methodology",
    sitemap: 39,
    card: "methodology",
    llms: "data",
    about: "Where every figure on this site comes from, how it's computed, and what it can't tell you.",
  },
  {
    path: "/status",
    sitemap: 129,
    card: "status",
    llms: "data",
    about:
      "Whether the site is running and its data is current: any source that's late by name, the server's own health check, and every source with the newest data it holds.",
  },
  // llms.txt's "Product"
  // known-routes.json has never listed the homepage: its readers add "/" themselves.
  {
    path: "/",
    sitemap: 1,
    card: "home",
    known: false,
    llms: "product",
    about: "What the product does, for the person waiting and the person managing cases",
  },
  {
    path: "/about",
    sitemap: 41,
    card: "about",
    llms: "product",
    about: "Who runs PERM Tracker (an immigration attorney), since when, and what it isn't",
  },
  {
    path: "/editorial-standards",
    sitemap: 40,
    card: "editorial-standards",
    llms: "product",
    about:
      "Where every figure comes from, who writes the guides, what's checked before a page goes live, and how corrections are made",
  },
  {
    path: "/changelog/corrections",
    llms: "product",
    about:
      "Rules, dates and figures this site has put right: what's right now, and what the page said before",
  },
  {
    path: "/press",
    sitemap: 42,
    card: "press",
    llms: "product",
    about:
      "What DOL's and USCIS's records and people's own reports on this site can tell a reporter, how to credit PERM Tracker, and the press contact",
  },
  {
    path: "/reviews",
    sitemap: 43,
    card: "reviews",
    llms: "product",
    about: "Every review left by someone outside the team, newest first, with the average rating",
  },
  {
    path: "/compare",
    sitemap: 44,
    card: "compare",
    llms: "product",
    about:
      `${RIVALS.length} other PERM case trackers and green card sites checked beside this one on their own pages (${checkedPhrase(RIVALS.map((t) => t.checkedOn))}): what each looks up, where its data comes from, how fresh it is and what it costs, each mark quoted and linked`,
  },
  {
    path: "/compare/uscis-apps",
    sitemap: 132,
    card: "compare",
    llms: "product",
    about:
      "Every tracker that follows a USCIS receipt, side by side: where each works, what it costs, whether it reads your account or a receipt number, its alerts, languages, account and ads, with filters and each mark from the tracker's own pages",
  },
  {
    path: "/compare/lawfully",
    llms: "product",
    family: "One tracker compared with PERM Tracker",
    about:
      `A page for each of the ${RIVALS.length} trackers on /compare (/compare/lawfully, /compare/casesignal and the rest): whether it's on Android, iPhone or the web, what it costs, what it does that PERM Tracker doesn't, what PERM Tracker does that it doesn't, and every mark with its source`,
  },
  {
    path: "/for-attorneys",
    sitemap: 6,
    card: "for-attorneys",
    llms: "product",
    about:
      "The case-management side for attorneys, paralegals and HR teams, with every deadline computed per case, reminders and calendar sync, and a check of a firm's own Excel or CSV case list in the browser, with no account",
  },
  {
    path: "/for-employers",
    sitemap: 7,
    card: "for-employers",
    llms: "product",
    about:
      "For HR, global mobility and in-house immigration staff. Search a company to see every PERM case it has at DOL counted by status, and follow it for one email on any day one of its cases is certified, denied, questioned, put on hold, withdrawn or appealed, listed by case number. Free, no account",
  },
  {
    path: "/faq",
    sitemap: 5,
    card: "faq",
    llms: "product",
    about: "Questions about PERM and about this site",
  },
  {
    path: "/email-preferences",
    sitemap: 8,
    card: "email-preferences",
    llms: "product",
    about: "See and stop everything the site emails an address",
  },
  {
    path: "/signup",
    llms: "product",
    about: "Create a free account",
  },
  {
    path: "/contact",
    sitemap: 119,
    card: "contact",
    llms: "product",
    about: "Get in touch",
  },
  // llms.txt's "Content Hub"
  {
    path: "/blog",
    sitemap: 2,
    card: "blog",
    llms: "content",
    about: CONTENT_TYPE_CONFIG.blog.description,
  },
  {
    path: "/guides",
    sitemap: 3,
    card: "guides",
    llms: "content",
    about: CONTENT_TYPE_CONFIG.guides.description,
  },
  {
    path: "/changelog",
    sitemap: 4,
    card: "changelog",
    llms: "content",
    about: CONTENT_TYPE_CONFIG.changelog.description,
  },
  // llms.txt's "Legal"
  {
    path: "/terms",
    sitemap: 120,
    card: "terms",
    llms: "legal",
  },
  {
    path: "/privacy",
    sitemap: 121,
    card: "privacy",
    llms: "legal",
  },
  {
    path: "/api-terms",
    sitemap: 95,
    card: "api-terms",
    llms: "legal",
  },
  {
    path: "/security",
    sitemap: 122,
    card: "security",
    llms: "legal",
  },
  {
    path: "/accessibility",
    sitemap: 123,
    card: "accessibility",
    llms: "legal",
  },
];

/** The pages the sitemap's pages.xml lists, in its order. */
export const SITEMAP_PAGES: readonly (PageRecord & { sitemap: number })[] = PAGE_RECORD.filter(
  (p): p is PageRecord & { sitemap: number } => p.sitemap !== undefined,
).sort((a, b) => a.sitemap - b.sitemap);

/** One llms.txt list's entries, in this file's order. */
export function llmsList(list: NonNullable<PageRecord["llms"]>): PageRecord[] {
  return PAGE_RECORD.filter((p) => p.llms === list);
}

/** Every address known-routes.json lists, each page followed by its children, in this file's order. */
export function knownPaths(): string[] {
  return PAGE_RECORD.flatMap((p) => {
    const known = p.known === undefined ? p.sitemap !== undefined : p.known;
    const children = (p.children ?? []).map((c) => `${p.path}/${c}`);
    return known ? [p.path, ...children] : children;
  });
}

/**
 * known-routes.json's list: the addresses it already holds, in their order, less any no longer known; then a new
 * one, in this file's order. Its readers take it as a set, so it keeps the order its pages joined it.
 */
export function knownRoutes(previous: readonly string[]): string[] {
  const wanted = knownPaths();
  const keep = new Set(wanted);
  const kept = previous.filter((p) => keep.has(p));
  const had = new Set(kept);
  return [...kept, ...wanted.filter((p) => !had.has(p))];
}
