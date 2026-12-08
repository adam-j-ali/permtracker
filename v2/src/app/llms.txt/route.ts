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

import { API_BASE, MCP_TOOLS, MCP_URL } from "@/lib/api/openapi";
import { api } from "@convex/_generated/api";
import { getAllPosts, latestPostDate } from "@/lib/content";
import type { ContentType } from "@/lib/content/types";
import { CONTENT_TYPE_CONFIG } from "@/lib/content/types";
import { getDisclosureStats } from "@/lib/db/publicData";
import { getPermLine } from "@/lib/db/permLine";
import { DISAMBIGUATION, LIVE_SINCE, NOT_LEGAL_SERVICES, PRESS_EMAIL, SABRINA } from "@/lib/constants/about";
import { SITE_URL } from "@/lib/constants/site";
import { formatInt } from "@/lib/format";
import { longDate, MONTH_NAMES, monthYear } from "@convex/lib/months";
import { RIVALS } from "@/lib/compare/rivals";
import { checkedPhrase } from "@/lib/compare/trackers";
import { FORM_PAGES } from "@/lib/uscisForms";
import { USCIS_OFFICES } from "@/lib/uscisOffices";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";
import { caseChecksPerDay, DAYTIME_CHECKS, proseClock } from "@/lib/sweepSchedule";

const BASE_URL = SITE_URL;

export const revalidate = 86400;

/** The public data surface, in the order a reader would want it. */
const DATA_PAGES: { path: string; label: string; blurb: string }[] = [
  {
    path: "/perm-case-status",
    label: "Case status lookup (PERM, prevailing wage and LCA)",
    blurb:
      "Check a case number for its live DOL status, its place in the queue, and a stage-aware decision estimate. Takes every DOL program on the same case-number counter: PERM (G-), prevailing wage requests (P-), labor condition applications for H-1B, H-1B1 and E-3 workers (I-200 to I-203), and H-2A, H-2B and CW-1 applications (H-300-, H-400-, C-500-). Works for PENDING cases as well as decided ones, because it asks DOL directly instead of reading the quarterly files. Free, no account, and it emails when the status changes. No case number? Search by employer name instead.",
  },
  {
    path: "/uscis-account-reader",
    label: "USCIS account updates and codes, read in the browser",
    blurb:
      "Paste what your own USCIS online account shows (the case data your own browser received from your USCIS account, or the list of updates) and see each update by date with what its code is known to mean: FTA0, IAF, FJ, H008, IK1 and others, each labelled as quoted from a government code list, reported by filers, or unsettled. It runs in the browser and never signs in. Nothing is sent unless you tick a box to save the updates to a green card timeline. That keeps each update's day, form and code, never a name, A-Number, date of birth, address or receipt number, and each timeline is checked before it shows.",
  },
  {
    path: "/uscis-case-statuses",
    label: "What each USCIS case status means",
    blurb:
      "USCIS's case statuses in ten kinds, from received to approved, denied or rejected: what each means, what to do next, and USCIS's own wording for each.",
  },
  {
    path: "/uscis-receipt-blocks",
    label: "USCIS receipt blocks: where approvals are now",
    blurb:
      "Type a receipt number or block, online (IOE) or paper (EAC, WAC, LIN, SRC, NBC, MSC, YSC), to see how cases filed near it are moving: the share of each online block's sampled cases USCIS shows as approved, per form, with a 95% margin, the newest block where approvals appear, and each paper block's cases checked so far by status. It opens with the receipt month USCIS has reached for each form and counts the receipts USCIS issues a day. Each block's page has a card for one form at a time (every case's status as one bar with its counts, made to screenshot), the blocks either side, when its cases were received, and the receipt numbers checked with the last status seen for each (that list is kept out of search engines). From receipt numbers checked daily on USCIS's own Case Status page. Anyone can follow a block by email: when every number is checked, when its approved share passes a quarter, a half and three quarters, and each Monday. A block can be asked for a whole check, and a fully checked one for a new check a week later.",
  },
  {
    path: "/uscis-case-status",
    label: "USCIS case status by receipt number",
    blurb:
      "Type a USCIS receipt number (three letters and ten digits, like EAC3512345678) for the last status our sample of USCIS's own Case Status page saw for that exact number, with the day it saw it. A number not checked yet gets a card saying it's queued and when its answer shows: a typed number joins the numbers the sample checks each week, with the 1,000 numbers around it. Below the answer: the numbers around yours with their statuses, the office behind the prefix and the conventional reading of the digits. A free email alert, in beta, checks the receipt with USCIS every 4 hours and writes when its status changes. USCIS's own Case Status Online gives today's answer. USCIS's record of the I-140, I-485 or I-765, distinct from the DOL PERM lookup.",
  },
  {
    path: "/after-perm",
    label: "USCIS and visas: your receipt, its block, and the steps after PERM",
    blurb:
      "The hub for the steps after PERM. It opens with what a USCIS update means: a receipt's last status in our sample, a silent update or an account code like FTA0, how the cases filed near a receipt are moving, and what each USCIS status means. Then each step in order, with its pages and calculators: the I-140, the visa bulletin, the I-485 with its work permit and travel document and the field offices, the consulate, and the dates after the green card.",
  },
  {
    path: "/tools",
    label: "Data overview",
    blurb:
      "Where DOL's PERM queue stands right now, with every calculator and dataset one click away.",
  },
  {
    path: "/perm-queue",
    label: "PERM backlog and processing times",
    blurb:
      "The PERM board, one page: which filing month DOL is deciding by PERM Tracker's daily check of every pending case, today's decisions so far with the time of the read, every filing month as bars (filed in or decided in, by month, quarter or fiscal year, each against the period before or a year earlier), each month opening its own page, its days and its cases; when DOL will likely start the next filing month; decisions by day, week, month and year against a year earlier; how many PERM cases, wage requests, H-1B LCAs and H-2A, H-2B and CW-1 filings DOL received each day; and how long PERM takes, our measured wait first and DOL's own average after it. Its sections: #today, #months, #decisions, #filings, #wait. Each day's decisions have their own address (/perm-updates/2026-11-10).",
  },
  {
    path: "/perm-decision-activity",
    label: "PERM decisions over time",
    blurb:
      "The PERM board's record: every case DOL moved on any day or range, and PERM decisions week by week since 2007, with the working week, the outcome mix and the busiest days.",
  },
  {
    path: "/debarments",
    label: "DOL debarment lists",
    blurb:
      "Every employer, attorney and agent barred from PERM, H-1B, H-2A or H-2B filings, with the period and the violation as DOL published them.",
  },
  {
    path: "/debarments/settlements",
    label: "Visa sponsor settlements and suspensions",
    blurb:
      "Every Justice Department settlement with an H-1B, H-2A or PERM sponsor since June 2025 (OpenAI, Cloudera and Instacart among them), and DOL's suspension of Cloudera's PERM processing with the 24 months without PERM it agreed to. Each sits beside what DOL's case record shows for the company.",
  },
  {
    path: "/perm-employers/under-review",
    label: "PERM employers with cases on hold, at RFI or under appeal",
    blurb:
      "Every employer with PERM cases outside DOL's normal queue (on hold, at RFI or NORD, or under the employer's own appeal), by count and share, with the date each hold began and the days DOL moved an employer's cases in bulk.",
  },
  {
    path: "/perm-rfi-audit",
    label: "PERM RFIs, audits and appeals",
    blurb:
      "How many pending cases sit in a request for information, an audit or an appeal, and the measured funnel of how RFIs resolve.",
  },
  {
    path: "/perm-rfi-audit/reconsideration-appeals",
    label: "PERM reconsideration appeals: how long cases wait",
    blurb:
      "Every PERM case waiting on a motion to reconsider a denial, with the day each wait began, DOL's last posted month for the queue, and every case answered since August 30, 2026, with where it went and how long it took. The same page exists for each review stage: rfi-issued, application-on-hold, nord-issued, request-for-review, balca-appeals.",
  },
  {
    path: "/perm-denial-risk",
    label: "PERM approval and denial rates",
    blurb:
      "How often DOL approves PERM, from its own disclosure files with the count and dates, beside the newest 30 days of decisions PERM Tracker's daily check saw. Then denial rates by ETA-9089 answer, offered wage band, occupation, state and fiscal year. Group rates only: there's deliberately no per-case risk score.",
  },
  {
    path: "/perm-wages",
    label: "PERM salaries by occupation",
    blurb:
      "Median offered annual wage for every occupation in the disclosure window, with filing volume and approval rate. These are wages employers committed to in a federal filing. They aren't survey estimates.",
  },
  {
    path: "/perm-employers",
    label: "PERM employers",
    blurb:
      "Every company that filed a PERM case, ranked by volume, with approval rate and median processing days. Each employer's page answers what people search about it. Does it sponsor green cards (its PERM filings) or H-1B visas (its LCAs and USCIS approvals)? What does it pay sponsored workers? How long do its PERM cases take, and are any on hold? Every answer comes from DOL's and USCIS's own files, and these are past filings: whether it sponsors someone now depends on the job and the employer. Each page also adds the federal records matched to it by name: DOL debarments, WARN layoff notices, Wage and Hour cases and OSHA inspections.",
  },
  {
    path: "/perm-attorneys",
    label: "PERM law firms",
    blurb:
      "Every law firm filing PERM cases, with volume, approval rate and median processing days.",
  },
  {
    path: "/perm-by-state",
    label: "PERM filings by state",
    blurb:
      "Filing volume, approval rate and wages by worksite state, on a map and in a table.",
  },
  {
    path: "/perm-cases",
    label: "PERM case search",
    blurb:
      "Every PERM case: DOL's published files, plus every pending and newly decided case from DOL's case-status service, read daily, searchable by employer, job title and filing month.",
  },
  {
    path: "/pwd-cases",
    label: "PWD case search",
    blurb:
      "The wage request board, one page: the filing day DOL is deciding PERM prevailing wage requests on by PERM Tracker's check of DOL's case status, today's determinations so far with the time of the read, every filing month as bars (filed in, by our check, or decided in, by DOL's published files, by month, quarter or fiscal year, each against the period before or a year earlier), a filing month opened to its days, what DOL did each day and the requests filed each day, how long requests take, and every request (ETA-9141), found by employer, job title and filing month, with the case number, filing date, DOL's current status and the wage DOL set. Its sections: #now, #months, #today, #days, #wait, #browse.",
  },
  {
    path: "/lca-cases",
    label: "LCA case search",
    blurb:
      "The H-1B LCA board, one page: the filing day DOL is deciding labor condition applications on by PERM Tracker's check of DOL's case status, today's certifications (DOL issues them in one batch each working morning) with the time of the read, every filing month as bars (filed in or decided in, by month, quarter or fiscal year, each against the period before or a year earlier), a filing month opened to its days, what DOL did each day and the LCAs filed each day, how many working days LCAs take, and every H-1B, H-1B1 and E-3 LCA (ETA-9035), found by employer, job title and filing month, with the case number, filing date, DOL's current status and the wage offered. Its sections: #now, #months, #today, #days, #wait, #browse.",
  },
  {
    path: "/seasonal-cases",
    label: "H-2A, H-2B and CW-1 case search",
    blurb:
      "The seasonal and CNMI work board, one page for H-2A, H-2B and CW-1 with a picker for one program or all three (?program=h-2a, h-2b or cw-1): the filing day DOL is deciding H-2B and CW-1 prevailing wage requests on by PERM Tracker's check of DOL's case status, what DOL decided on its newest working day (read early the next morning) with the time of the read, every filing month as bars (applications filed in, by our check, or decided in, by DOL's published files, by month, quarter or fiscal year, each against the same period a year earlier), a filing month opened to its days, what DOL did each day and the filings each day, how long these take, each form and DOL's decisions week by week, and every H-2A application (ETA-9142A, H-300-) or job order (ETA-790A, JO-A-300-), H-2B application (ETA-9142B, H-400-), CW-1 application (ETA-9142C, C-500-) and H-2B or CW-1 wage request (P-400-, P-500-), found by employer, job title and filing month, with DOL's current status. Its sections: #now, #months, #today, #days, #wait, #forms, #browse.",
  },
  {
    path: "/case-search",
    label: "Search every DOL program at once",
    blurb:
      "One employer, law firm, worksite state or occupation searched across PERM, prevailing wage requests, H-1B LCAs and H-2A, H-2B and CW-1 filings together. DOL runs them all off one case-number counter but publishes them separately, so an employer's record is normally split across several searches. This page returns them together, each result labelled with the program it came from.",
  },
  {
    path: "/calculators",
    label: "PERM calculators",
    blurb: "Every calculator in one place, with what each one answers.",
  },
  {
    path: "/tools/perm-timeline-calculator",
    label: "PERM decision estimator",
    blurb:
      "Reads a filing month against where DOL's queue actually is, and withholds an estimate when the cohort is too young to measure.",
  },
  {
    path: "/tools/perm-deadline-calculator",
    label: "PERM deadline calculator",
    blurb:
      "The ETA-9089 filing window, recruitment timing and the quiet period, per 20 CFR 656.17, and whether the prevailing wage expiration still limits them (recruitment begun before the determination). Copies every date as text, saves them as a calendar file with reminders, or carries them into a saved case.",
  },
  {
    path: "/tools/pwd-calculator",
    label: "Prevailing wage determination calculator",
    blurb: "PWD queue position and expiration under the OEWS wage-year rule.",
  },
  {
    path: "/tools/priority-date-calculator",
    label: "Priority date and visa bulletin history",
    blurb:
      "Whether a priority date is current, and which way the cutoff has been moving across stored visa bulletins. Cutoffs move backwards as well as forwards.",
  },
  {
    path: "/tools/i140-calculator",
    label: "I-140 queue estimator",
    blurb: "USCIS I-140 volumes and outcomes by petition subtype.",
  },
  {
    path: "/tools/green-card-timeline",
    label: "Green card timeline and planner",
    blurb: "Every step to an employment-based green card dated from the reader's own dates and today's DOL and USCIS figures, with the government fees.",
  },
  {
    path: "/lca-wages",
    label: "H-1B salary explorer",
    blurb:
      "The wage attested on certified H-1B LCAs, by occupation, worksite state and year, annualised from the unit each filing quoted: median, average and percentiles over the filings you select, from DOL's own disclosure files.",
  },
  {
    path: "/h1b-employers",
    label: "Top H-1B employers by year and state",
    blurb:
      "The 100 busiest H-1B employers each fiscal year, nationally and in each state, ranked two ways: certified LCAs from DOL's disclosure files (by worksite, and the page names the first year held) and approvals from USCIS's H-1B Employer Data Hub (FY2009 on, by the petitioner's address), with positions, median yearly wage and each employer's full record.",
  },
  {
    path: "/perm-case-alerts",
    label: "Free PERM case status email alerts",
    blurb:
      "Free email alerts with no account: a PERM, wage request, LCA, H-2A, H-2B or CW-1 case number (checked against DOL's record every 5 minutes on weekdays, a status change emailed at once), a pasted list of up to 100 case numbers confirmed by one email, a USCIS receipt's status (a beta), a receipt block's news or a daily email of the blocks that moved, a filing month DOL reaches, a visa bulletin line that moves, or an employer's PERM cases (every status change of every case, or only the days DOL moves them as a group). A case, a receipt, a receipt block and a bulletin line can send a browser notification instead.",
  },
  {
    path: "/h1b-cap-exempt-employers",
    label: "H-1B cap-exempt employers",
    blurb:
      "The colleges and universities, affiliated nonprofits and research organizations whose wage requests tell DOL that ACWIA covers them. These are the kinds of employer the H-1B cap leaves out (8 CFR 214.2(h)(8)(iii)(F)). For each: its kind, state, certified H-1B LCAs and USCIS approvals, and its LCAs month by month against everyone else's, from DOL's and USCIS's own files.",
  },
  {
    path: "/law-firm-rankings",
    label: "Top immigration law firms by year and state",
    blurb:
      "The 100 busiest immigration law firms in each fiscal year whose DOL files name the firm, nationally and in each state: PERM decisions with the certified share and median days to certify, and certified H-1B LCAs with positions, each counted where the job is. It ranks firms only and names no individual attorney. It shows volume and outcomes and gives no rating.",
  },
  {
    path: "/policy-changes",
    label: "Policy changes on the record",
    blurb:
      "Rules in the pipeline (OIRA review, public inspection, the Federal Register, and the Unified Agenda), documents filed for public inspection the day before they publish, the White House's presidential actions the day they're posted, every Federal Register rule, notice and presidential document on PERM, prevailing wages, H-1B, H-2A, H-2B, CW-1, I-140, adjustment of status, the visa bulletin and EB-5, and the announcements of USCIS (newsroom and Policy Manual), DOL and OFLC, each read from its source every 30 minutes or every weekday hour. The agencies' own words and dates, linked. No summaries, no predictions.",
  },
  {
    path: "/perm-employers/compare",
    label: "Compare two employers",
    blurb:
      "Two PERM sponsors side by side from DOL's own files: filings, certification and denial counts with their interval, median days, median wage, what's pending now, and the occupations and states each files for.",
  },
  {
    path: "/tools/compare-my-offer",
    label: "Compare my offer",
    blurb:
      "Where an offered salary sits among certified H-1B LCAs and PERM offers for the same occupation and state, as a percentile. The offer is placed in the browser and never sent to the site.",
  },
  {
    path: "/perm-case-statuses",
    label: "Every case status, explained",
    blurb: "What each DOL FLAG status means for a PERM, a prevailing wage request or an H-1B LCA (analyst review, RFI issued, on hold, appeals, certified, expired), with the regulation that defines it or a note that none does, and today's count.",
  },
  {
    path: "/visa-bulletin/categories",
    label: "The visa bulletin by category and country",
    blurb:
      "One page per employment-based bulletin line (EB-1 to EB-5, Other Workers, the EB-5 set-asides) for India, China, Mexico, the Philippines and the rest of the world: both charts this month, the final action cutoff a fiscal year at a time, and USCIS's own counts behind the line. No forecast.",
  },
  {
    path: "/visa-bulletin/family",
    label: "Family-sponsored cutoff history",
    blurb: "Every family-sponsored cutoff (F1, F2A, F2B, F3, F4) from the visa bulletin archive by country: the latest final action and dates-for-filing cutoffs, how far each moved, and every retrogression. No queue position, because USCIS publishes no family inventory.",
  },
  {
    path: "/layoffs",
    label: "Layoff notices against sponsors",
    blurb: "WARN Act layoff and closing notices as 47 states and DC publish them, matched by name to the employers in DOL's PERM record, each linked to the state's own file.",
  },
  {
    path: "/open-data",
    label: "Open data",
    blurb: "Two datasets as CSV and JSON, free for non-commercial reuse with credit under CC BY-NC 4.0 (news, research and teaching may use them in any publication): every visa bulletin cutoff (employment and family, final action and dates for filing, by category and country) back to June 2005, every one since October 2014, and every reading of DOL's PERM and prevailing wage processing-times page we've kept. Beside them, totals to quote with credit and a link, offered as no file: our USCIS case status sample, USCIS's posted processing times and quarterly figures, and the timelines people report.",
  },
  {
    path: "/developers",
    label: "API and MCP server",
    blurb: `A search for agents at ${SITE_URL}/.well-known/search?q=your+words, answering in Markdown with the matching pages, employers, law firms and articles. A free JSON API at ${API_BASE}, with keys from Settings. OpenAPI 3.1 describes it in full at ${API_BASE}/openapi.json. An MCP server at ${MCP_URL} needs no key, and its ${MCP_TOOLS.length} read-only tools match the read endpoints one for one. They look up a PERM, prevailing wage, H-1B LCA, H-2A, H-2B or CW-1 case by number, or find one without its number. A PERM decision date can be estimated, and DOL's queues and the visa bulletin read. Employer, law firm and occupation records come with the SOC codes for a job title. USCIS's I-140 and I-485 figures sit beside the approval shares by receipt block and month from our USCIS sample. The sample's step times come from the receipts it watched move. Last come each consulate's interview line, the timelines people reported (family-based ones apart), and how close our estimates land. With a key, /v1/watches follows a case or an employer for the account's webhooks. It also asks for a USCIS receipt alert or a receipt block follow, and a confirmed one's moves reach the same webhooks.`,
  },
  {
    path: "/app",
    label: "The PERM Tracker app",
    blurb: "How to add PERM Tracker to the home screen of an iPhone, iPad or Android phone, or install it on a computer. It then opens full screen like an app. Where the browser offers its own install prompt, the page has a button that opens it.",
  },
  {
    path: "/extension",
    label: "Browser extension",
    blurb: "A free Chrome extension, not in the Chrome Web Store yet. Its toolbar popup looks up a PERM, prevailing wage, H-1B LCA, H-2A, H-2B or CW-1 case by number, a USCIS receipt (its block's figures, its status on the receipt page), a receipt block, an employer and a visa bulletin line, and, signed in with a PERM Tracker account, shows the saved cases with their next deadlines, receipts and alerts. On a job posting (LinkedIn, Indeed, Glassdoor, Handshake, Wellfound, Dice, and any page with JobPosting structured data on a click) it shows the employer's PERM and H-1B record from DOL's files, and quotes the posting when it says it won't sponsor.",
  },
  {
    path: "/badges",
    label: "Badges",
    blurb: "Embeddable SVG badges of DOL's own published figures, and every calculator, estimate and chart plus the case lookup as an iframe for other sites, with the HTML to copy.",
  },
  {
    path: "/estimate-scorecard",
    label: "Estimate scorecard",
    blurb: "How close the decision-date estimates land: a nightly backtest that rebuilds DOL's queue on a past day and grades thousands of real decisions, a random sample of pending cases recorded every morning before the outcome and graded after, and the hand-recorded worked examples. Never edited.",
  },
  {
    path: "/glossary",
    label: "Glossary",
    blurb: "Every term of the employment-based green card defined in plain words with the regulation it comes from (PERM, PWD, priority date, cutoff, retrogression, RFI, audit, BALCA, portability), each linked to the page where it meets real data.",
  },
  {
    path: "/tools/rfi-deadline",
    label: "RFI response deadline",
    blurb: "The last day to answer a PERM request for information, counted from the date on DOL's letter under 20 CFR 656.20(a)(2), with the calendar around it.",
  },
  {
    path: "/tools/pwd-validity",
    label: "Prevailing wage determination validity",
    blurb: "When a prevailing wage determination expires under 20 CFR 656.40(c), including the OEWS wage-year rule, and the recruitment or filing that must start inside it.",
  },
  {
    path: "/wage-violations",
    label: "H-1B, H-2A and H-2B wage violations",
    blurb: "Every Wage and Hour case DOL concluded under the H-1B, H-2A and H-2B programs since FY2005, from DOL's own compliance file: violations, back wages the employer agreed to pay and workers owed, by fiscal year and by employer.",
  },
  {
    path: "/tools/cap-gap-calculator",
    label: "Cap-gap and OPT unemployment calculator",
    blurb: "How far a pending H-1B cap petition extends an F-1 student's status and OPT (until April 1 of the fiscal year since 89 FR 103054, effective January 17, 2025, or the approved start if earlier), and the OPT unemployment days used and left (90, or 150 with STEM OPT), counted from the EAD's start and the job dates the way SEVIS counts them, from 8 CFR 214.2(f).",
  },
  {
    path: "/tools/asylum-clock",
    label: "Asylum work permit clock",
    blurb: "When an asylum applicant may file Form I-765 (150 days on the clock, 8 CFR 208.7(a)(1)(i)) and when a card can be issued (180 days, 208.7(a)(1)(v)), counted from the filing date or the days USCIS's Case Status Online or the immigration court's line gives; what stops the clock at USCIS and in court; and when the annual asylum fee falls due.",
  },
  {
    path: "/tools/rfe-response-deadline",
    label: "USCIS RFE response deadline",
    blurb: "The day USCIS must receive the answer to a request for evidence or a notice of intent to deny: the period on the notice (at most 84 days, 30 for a NOID, 8 CFR 103.2(b)(8)(iv)), 3 days more when it was mailed (8 CFR 103.8(b)), and a weekend or federal holiday last day run to the next business day (8 CFR 1.2), as the USCIS Policy Manual states it.",
  },
  {
    path: "/tools/i751-filing-window",
    label: "I-751 filing window",
    blurb: "The 90 days to file the I-751 that removes the conditions on a two-year green card, from the date the card expires (8 CFR 216.4(a)(1)), counted as USCIS's own calculator counts them, with what happens when the window is missed.",
  },
  {
    path: "/tools/n400-early-filing",
    label: "N-400 early filing date",
    blurb: "The first day a green card holder can apply for citizenship: 90 days before five years as a permanent resident, or three married to a U.S. citizen (INA 334(a), 8 CFR 334.2(b), USCIS Policy Manual Volume 12), and no earlier than three years of marriage on that path.",
  },
  {
    path: "/tools/cspa-age-calculator",
    label: "CSPA age calculator (will my child age out?)",
    blurb: "Whether a child on a parent's green card still counts as under 21 under the Child Status Protection Act: the CSPA age (INA 203(h)(1)), the day the visa counted as available from the bulletin archive, and the one-year deadline to file, by USCIS's Policy Manual.",
  },
  {
    path: "/tools/h1b-six-year-limit",
    label: "H-1B six-year limit and the 365-day rule",
    blurb: "When H-1B status maxes out, the last day to file a PERM so one-year extensions stay available under AC21 section 106(a), and the 240-day rule (8 CFR 274a.12(b)(20)) for work while a timely extension waits. Dates with citations, no prediction.",
  },
  {
    path: "/lca-wage-sources",
    label: "H-1B prevailing wage sources",
    blurb: "Where H-1B prevailing wages come from, by fiscal year: DOL's OES data, private salary surveys (publishers and survey names) or union contracts, and the employers that use surveys most, from DOL's LCA files.",
  },
  {
    path: "/tools/ead-extension",
    label: "EAD automatic extension calculator",
    blurb: "Whether a work permit was automatically extended by its renewal, and to when: nothing for renewals received on or after October 30, 2025 (8 CFR 274a.13(e)), up to 540 days before that under 274a.13(d).",
  },
  {
    path: "/sponsor-finder",
    label: "Green card sponsor finder",
    blurb: "Employers that file PERM cases for a job, typed in plain words: each employer's filings, approval rate, median offered wage and typical time to a decision for that job and state. The list filters and sorts by any of them, and by industry, cases waiting with DOL now, H-1B transfers and likely cap-exempt status. Each employer links to its full record.",
  },
  {
    path: "/perm-by-the-numbers",
    label: "PERM by the numbers",
    blurb: "The PERM totals DOL's own case records add up to and DOL doesn't publish, recounted each time we read its case-status search in full, up to four times a day: cases waiting by stage and filing month, holds by employer with the day each began, decisions per day, new filings by week, job and employer, employers new to PERM, RFIs issued per week, wage requests waiting, and every reading of DOL's processing-times page.",
  },
  {
    path: "/today",
    label: "Where every green card step stands today",
    blurb: "The wage request, PERM, I-140 and visa bulletin on one board: how long each step is taking now (from DOL's, USCIS's and the State Department's own records), whether each line moved forward or back, the day's PERM decisions by outcome, every status cases wait in, and the newest bulletin's moves for every employment category.",
  },
  {
    path: "/perm-recruitment",
    label: "PERM recruitment: ads, steps and timing",
    blurb: "Where PERM employers recruit and how long before filing, from DOL's Form 9089 Section H over every decided case filed on the current form: the Sunday ads and the newspapers by state, the additional steps, the notice of filing, and the days from each step to filing.",
  },
  {
    path: "/perm-layoff-disclosures",
    label: "Layoffs reported on PERM applications",
    blurb: "Each employer's answer to Form 9089's layoff question (Section G, Item 12: a layoff in the job's occupation, in the area, in the six months before filing), from DOL's PERM files: the share of applications saying yes each fiscal year since FY2015, the employers and occupations with the most, how those cases ended against the rest, and every employer that said yes.",
  },
  {
    path: "/opt-employers",
    label: "Top OPT and CPT employers",
    blurb: "ICE's own top-200 lists of employers of F-1 students on OPT, STEM OPT and CPT, for every year ICE published one, as ICE printed them.",
  },
  {
    path: "/tools/h1b-lottery-odds-calculator",
    label: "H-1B lottery odds calculator",
    blurb: "The OEWS wage level an H-1B offer meets for its occupation and work areas, read live from DOL's wage search, the level 8 CFR 214.2(h)(8)(iii)(A)(4) assigns, and DHS's estimated chance of selection at that level.",
  },
  {
    path: "/tools/uscis-case-inquiry",
    label: "USCIS case inquiry date calculator",
    blurb: "From a form, an office and a receipt date: the day half of such cases were decided by (USCIS's quarterly median), the day eight in ten were (its posted processing time), and the day USCIS will take a case inquiry (its 93% rule, or six months where it posts no time). Then the steps after: an e-Request, a congressional inquiry, the CIS Ombudsman and mandamus, with a note for a congressional office drafted in the browser.",
  },
  {
    path: "/tools/job-change-check",
    label: "Changing jobs or laid off?",
    blurb: "A few answers about where a green card case stands (wage request, PERM, I-140, I-485, status) and what changing employers or a layoff does to each part: the priority date under 8 CFR 204.5(e), the I-140 under 205.1(a)(3)(iii)(C) and (D), AC21 portability under INA 204(j) and 8 CFR 245.25 (Supplement J), the PERM and wage request, and the 60-day grace period under 8 CFR 214.1(l)(2), each cited with the day it was read.",
  },
  {
    path: "/tools/priority-date-retention",
    label: "Priority date retention and I-485 portability",
    blurb: "From an I-140 approval date: when an employer's withdrawal stops revoking it, when a pending I-485 becomes portable under INA 204(j), and whether the priority date is kept.",
  },
  {
    path: "/tools/wage-levels",
    label: "Prevailing wage levels",
    blurb: "DOL's four OEWS prevailing wage levels for any occupation in any metro or non-metro area, read live from the OFLC wage search with the series year each figure belongs to. It also estimates which level a job will likely get from what it requires, by DOL's written steps.",
  },
  {
    path: "/bright-outlook-jobs",
    label: "Fast-growing jobs that get sponsored",
    blurb: "O*NET's Bright Outlook occupations (projected to grow 5% or more from 2025 to 2035, to have 75,000 or more openings, or new and emerging), each with BLS's projected growth, openings and median pay, the PERM cases DOL decided under its code and its certified H-1B LCAs.",
  },
  {
    path: "/soc-codes",
    label: "SOC code lookup",
    blurb: "Type a job title to get the SOC occupation codes employers filed it under in DOL's PERM, prevailing wage and LCA files, with each code's share of the filings. Type a code to get its title, and for a 2010 code the 2018 codes it became. Each common title has its own page, every one listed A to Z at /soc-codes/browse.",
  },
  {
    path: "/tools/green-card-fees",
    label: "Green card government fees",
    blurb: "USCIS filing fees for the employment-based green card, from Form G-1055 with its edition date: I-140 and the asylum program fee tier, premium processing, I-485, I-765 and I-131 per person.",
  },
  {
    path: "/tools/i140-trends",
    label: "I-140 filing trends",
    blurb:
      "USCIS I-140 receipts, approvals and denials over time by petition subtype, with the quarter each figure was published for.",
  },
  {
    path: "/tools/i485-queue-position",
    label: "I-485 queue position",
    blurb:
      "Where an adjustment-of-status filing sits against USCIS's published pending inventory, by category and country of chargeability.",
  },
  {
    path: "/tools/green-card-line",
    label: "The green card line: people ahead of a priority date",
    blurb:
      "Everyone ahead of a priority date in EB-2, EB-3 and EB-3 Other Workers by country: approved I-140s waiting (USCIS's count, spread by the measured PERM time), pending I-140s, and current I-485s, with families counted from DHS and years at State's FY2024 Table V pace. A range, checked against USCIS's I-485 counts where both exist.",
  },
  {
    path: "/tools/eb2-vs-eb3",
    label: "EB-2 vs EB-3 for one priority date",
    blurb:
      "EB-2 and EB-3 side by side for one country and priority date: this month's final action and dates-for-filing cutoffs, and the people ahead in each line as a range. Names one line as shorter only when the ranges don't overlap. It compares the people ahead in each line and makes no claim about waits.",
  },
  {
    path: "/tools/which-green-card",
    label: "Which employment green card category fits",
    blurb:
      "A few questions (sponsor, the job's minimum requirement, the person's qualifications, five statements) matched against 8 CFR 204.5's definitions and USCIS's national interest waiver test: which of EB-1A, EB-1B, EB-1C, EB-2, the EB-2 waiver, EB-3 and EB-3 Other Workers could apply, and what each needs. It's general information and isn't legal advice.",
  },
  {
    path: "/self-petition",
    label: "Green card without an employer: EB-2 NIW and EB-1A",
    blurb:
      "The two employment green cards a person files for themselves, with no job offer and no PERM: the EB-2 national interest waiver (8 CFR 204.5(k), Matter of Dhanasar) and EB-1A extraordinary ability (8 CFR 204.5(h)). USCIS's newest quarter of I-140 decisions for each against EB-2 with a PERM (approved and denied, and how many are waiting), the tests side by side, premium processing, the priority date and visa bulletin line, people's reported self-petition times, and what a founder sponsoring themselves through their own company faces under 20 CFR 656.17(l). General information, not legal advice.",
  },
  {
    path: "/immigration-courts",
    label: "Immigration court backlog, court by court",
    blurb:
      "Cases waiting in the US immigration courts and at each court, what each decided a fiscal year, the median wait from the court receiving a case to a decision, how the decisions ended (ordered removed, protection granted, relief granted, voluntary departure, terminated or dismissed), the share decided in absentia and the share with a representative, and asylum applications decided and granted, worked out from the Justice Department's monthly EOIR case file. A page for each court at /immigration-courts/<court>. Court totals only: no judge, person or case is named.",
  },
  {
    path: "/immigration-judges",
    label: "Immigration judges and how their cases ended",
    blurb:
      "Every US immigration judge who decided removal cases in the newest fiscal year, from the Justice Department's monthly EOIR case file: how many each decided, how the decisions ended (ordered removed, protection granted, relief granted, voluntary departure, terminated), removal orders in absentia, the court where each decided most, and each year's count. A judge's outcomes follow the cases the court assigns, so they describe that courtroom, not how a new case will go.",
  },
  {
    path: "/uscis-decisions",
    label: "USCIS decisions by day",
    blurb:
      "Every case the site's sample saw USCIS approve, deny or send an evidence request on each of the last days, read on USCIS's own Case Status page, by form, service center (online or a paper lockbox) and the month its receipt was issued. Each receipt shows as its block, linked to the block's page.",
  },
  {
    path: "/h1b-lottery-odds",
    label: "H-1B lottery odds by year",
    blurb:
      "USCIS's H-1B cap registration and selection counts for FY2021 to FY2026, the share selected each year, and DHS's own estimate (90 FR 60864) of a beneficiary's chance at each OEWS wage level under the weighted lottery that began with FY2027. Labelled as an estimate. No FY2027 count is published yet.",
  },
  {
    path: "/perm-cities",
    label: "PERM by worksite city",
    blurb:
      "Every worksite city with 20 or more PERM decisions since FY2016 (DOL's closed-year and current files), with the approval rate, the median certified wage, decisions by year, and the employers, occupations, industries and countries of citizenship behind them. One page per city.",
  },
  {
    path: "/perm-industries",
    label: "PERM by industry",
    blurb:
      "Every industry by the NAICS code the employer entered on the form, with 20 or more PERM decisions since FY2016, titled from the Census Bureau's NAICS lists: approval rate, median wage, top sponsors, jobs, cities and countries of citizenship. One page per six-digit code.",
  },
  {
    path: "/perm-countries",
    label: "PERM by the worker's country of citizenship",
    blurb:
      "Each country's PERM decisions by fiscal year from FY2008, and its sponsors, jobs, cities, industries, education and visa at filing from FY2016. From DOL's old-form files, because the form in use since mid-2023 doesn't publish citizenship.",
  },
  {
    path: "/nvc-waiting-list",
    label: "The NVC immigrant visa waiting list",
    blurb:
      "The State Department's yearly count of immigrant visa applicants waiting at the National Visa Center, by family and employment category, reconciled report against report. Consular cases only, families included. Adjustments at USCIS aren't in it.",
  },
  {
    path: "/visa-issuances",
    label: "Immigrant visas issued abroad, by month",
    blurb:
      "Every immigrant visa State's consulates issued each month since March 2017, by employment and family category, by country of chargeability and by consulate, from State's own tables. Each month is checked against State's grand total. Consular issuances only: a green card granted inside the US isn't in it.",
  },
  {
    path: "/consular-posts",
    label: "Where each US consulate stands for immigrant visas",
    blurb:
      "State's IV Scheduling Status Tool at every monthly update this site holds: for each consulate, the month of completed cases NVC is scheduling for employment, family preference and immediate relative visas, beside the immigrant visas that post issued each month. The worldwide interview pause since about August 25 2026 is dated from State's sworn court filings. A paperwork queue: it doesn't show an interview wait. Each consulate's page also has the work visas it issued (H-1B, L-1 and the rest) and every nonimmigrant class, K-1 fiancé(e) included, from State's monthly nonimmigrant tables, and the index ranks the consulates by H-1B, L-1 and K-1 visas.",
  },
  {
    path: "/visa-refusals",
    label: "Why visas are refused, by ground",
    blurb:
      "State's yearly table of visa ineligibilities by ground of the law, from the Report of the Visa Office, with each year reconciled against State's own total line. It covers public charge (212(a)(4)), 221(g) and 214(b) across the years, and every ground, for immigrant and nonimmigrant visas apart, found ineligible and overcome. Worldwide and yearly only. State's dash (not applicable) is never shown as zero.",
  },
  {
    path: "/visa-wait-times",
    label: "Visa interview wait times by consulate",
    blurb:
      "The State Department's Global Visa Wait Times table, read each month: the next interview for work visas (H-1B, L, O, P, Q), students, visitors and crew at every U.S. embassy and consulate, with each Indian consulate's work-visa wait month by month since November 2025. Nonimmigrant visas only. State's NA is kept as no figure.",
  },
  {
    path: "/green-card-timelines",
    label: "Reported green card timelines",
    blurb:
      "How long the I-140, I-485, biometrics, work permit, Supplement J, interview and green card took for the people who report them (family-based cases from the I-130 on, kept apart from every employment-based figure), by step, by USCIS office and service center, with the account updates and codes (FTA0, IAF, FJ and others) people saw: the PERM dates checked against DOL's record, everything after self-reported and labelled as such. People with your priority date: pick a category, a country and a priority date month to see how many who share it reported filing the I-485, a work permit, a travel document, an interview and a green card, with each step's days from five people. Anyone can add their own dates with no account and no case number; each timeline is checked before it counts, and no case number or employer is shown.",
  },
  {
    path: "/uscis-processing-times",
    label: "USCIS processing times, the median, by form",
    blurb:
      "The median months USCIS took to decide every form last quarter, from its quarterly performance workbook, beside receipts, completions and pending, and the historical medians back to FY2016. A different number from USCIS's processing-times page, and both are shown. DACA is Form I-821D there. Its pending count, and its work permit's, include first-time requests USCIS accepts but doesn't process.",
  },
  {
    path: "/uscis-processing-times/i-485",
    label: "One page per USCIS form",
    blurb:
      `A page for each of the ${FORM_PAGES.map((f) => f.form).join(", ")} at /uscis-processing-times/<form>: USCIS's median months quarter by quarter for each kind of case, how many it received, decided and had waiting (its backlog), and its FY2016 to FY2024 medians where it published them.`,
  },
  {
    path: "/i485-by-field-office",
    label: "The I-485 by USCIS field office",
    blurb:
      "I-485 applications received, approved, denied and pending at every USCIS field office and service center per quarter, employment-based and family-based apart, the busiest offices, the offices holding the most family-based cases, and quarters of work at each office's pace. From USCIS's quarterly count. Withheld cells stay withheld.",
  },
  {
    path: "/i485-by-field-office/hartford-connecticut",
    label: "One page per USCIS field office and service center",
    blurb:
      `A page for each of the ${USCIS_OFFICES.length} offices in USCIS's quarterly I-485 file at /i485-by-field-office/<office> (for example hartford-connecticut, newark-new-jersey, national-benefits-center): employment-based and family-based I-485s received, approved, denied and pending there for the last four quarters, each kind with its own pace and table. Each page shows where the office's pending pile ranks among the others, and the one processing time USCIS posts for employment-based cases at every field office together. A field office's page also gives the family-based time USCIS posts for that office, with every posting since March 2022. These are USCIS's own counts. No employment-based wait per office is published, and none is invented. Under them, the timelines people shared from that office, family-based ones apart (days from filing the I-485 to biometrics, the interview and the green card), self-reported, labelled as such, and shown as a median only once five people have shared.`,
  },
  {
    path: "/i140-awaiting-visa",
    label: "Approved I-140s awaiting a visa number",
    blurb:
      "USCIS's quarterly count of approved I-140, I-360 and I-526 petitions waiting for a visa number, by preference and country of birth, with the movement since the previous count and I-140 receipts by fiscal year for India and the top five countries.",
  },
  {
    path: "/uscis-rfe-rates",
    label: "USCIS RFE rates for H-1B, L-1, O-1 and other work visas",
    blurb:
      "How often USCIS sent a request for evidence before deciding an I-129 petition, per month and visa (H-1B, L-1A, L-1B, Blanket L, O, P, R-1, TN, H-2A, H-2B) since FY2015, with how many of those were approved, from USCIS's quarterly request-for-evidence files checked against their own totals. USCIS publishes no RFE counts for the I-140 or the I-485.",
  },
  {
    path: "/visa-bulletin",
    label: "The next visa bulletin",
    blurb:
      "What every earlier bulletin for the coming month did, per employment category and country, beside USCIS's count of I-485 applications ahead of each cutoff. Measured from the archive and never predicted. It rolls forward when the next bulletin lands.",
  },
  {
    path: "/methodology",
    label: "Methodology",
    blurb:
      "Where every figure on this site comes from, how it's computed, and what it can't tell you.",
  },
];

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

export async function GET() {
  const allPosts = getAllPosts();

  const [disclosure, dol, line] = await Promise.all([
    getDisclosureStats().catch(softFail("llms.txt/route.getDisclosureStats", null)),
    queryStatic(api.dolProcessingTimes.getLatest, {}, revalidate).catch(softFail("llms.txt/route.queryStatic", null)),
    // Where DOL is by our own daily check: the month once DOL's page stopped printing one (Oct 31 2026).
    getPermLine().catch(softFail("llms.txt/route.getPermLine", null)),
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
    "> PERM Tracker (permtracker.app) is a free web app for the US Department of Labor PERM (Program Electronic Review Management) labor certification process, for both the person waiting on a case and the attorney managing one. Without an account, you can look a case up by NUMBER for its live DOL status and a stage-aware decision estimate, with email alerts on changes. The lookup takes every DOL program: PERM (G-), prevailing wage request (P-), labor condition application for H-1B, H-1B1 or E-3 (I-200 to I-203) and H-2A, H-2B and CW-1 (H-300/H-400/C-500). With no case number at all, you can find a case by employer name and filing date (the finder under every case-number box lists what that employer filed that day), or by law firm, worksite state or occupation. Past PERM, a USCIS receipt number (an I-140, I-485 or I-765) shows the last status our daily sample of USCIS's Case Status page saw for it, and an email alert follows its changes. Each receipt block, online or paper, shows how the cases filed with it are moving. Timeline calculators cover every green-card stage (PWD, PERM, I-140, I-485), the visa bulletin and each consulate's line are tracked, and DOL's own disclosure and queue data can be browsed as searchable datasets. With a free account: case-management software that computes every interdependent PERM deadline per case. It also keeps each case's USCIS receipts with one-click alerts, family-based cases from the I-130, and appointments on its calendar.",
    "",
    DISAMBIGUATION,
    "",
    ...(newest ? [`Last updated: ${longDate(newest)}.`, ""] : []),
    `Where the figures come from: the Department of Labor's own records (its FLAG case-status service, read ${caseChecksPerDay()} for every pending case and every ${DAYTIME_CHECKS.everyMinutes} minutes through DOL's working day for the cases it's deciding; its quarterly OFLC disclosure files; its published processing times), the State Department's visa bulletins, and USCIS's published reports. Each figure carries the date or window it covers, and how each is counted is on the methodology page. Where the data can't support a number, the site says so instead of guessing one. There's no per-case denial-risk score.`,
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
    "- Cost: free. A case lookup, the calculators and the data pages need no account. The case app (every PERM deadline, a case's USCIS receipts with one-click alerts, family-based cases) needs a free one.",
    `- Source of every case status: the Department of Labor's own FLAG case-status service, read ${caseChecksPerDay()} for every pending case and every ${DAYTIME_CHECKS.everyMinutes} minutes on weekdays from ${proseClock(DAYTIME_CHECKS.first)} to ${proseClock(DAYTIME_CHECKS.last)} Eastern for the cases DOL is deciding, plus DOL's quarterly OFLC disclosure files for decided cases. A USCIS receipt's status is the one USCIS's public Case Status page showed our sample, with the day it was read.`,
    "- Programs covered: PERM, prevailing wage requests, H-1B, H-1B1 and E-3 labor condition applications, and H-2A, H-2B and CW-1 applications. Past PERM: USCIS receipts (I-140, I-485, I-765, I-131 and the other forms on USCIS's Case Status page), the visa bulletin and the consulates.",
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
  if (figures.length > 0) {
    lines.push(
      "## Current figures",
      "",
      ...figures,
      "",
      "These refresh when DOL publishes. Cite the date alongside the number.",
      "",
    );
  }

  lines.push("## Data and calculators", "");
  for (const d of DATA_PAGES) {
    lines.push(`- [${d.label}](${BASE_URL}${d.path}): ${d.blurb}`);
  }
  lines.push("");

  lines.push(
    "## Product",
    "",
    `- [Home](${BASE_URL}/): What the product does, for the person waiting and the person managing cases`,
    `- [About](${BASE_URL}/about): Who runs PERM Tracker (an immigration attorney), since when, and what it isn't`,
    `- [Press](${BASE_URL}/press): What DOL's and USCIS's records and people's own reports on this site can tell a reporter, how to credit PERM Tracker, and the press contact`,
    `- [Reviews](${BASE_URL}/reviews): Every review left by someone outside the team, newest first, with the average rating`,
    `- [PERM trackers compared](${BASE_URL}/compare): ${RIVALS.length} other PERM case trackers and green card sites checked beside this one on their own pages (${checkedPhrase(RIVALS.map((t) => t.checkedOn))}): what each looks up, where its data comes from, how fresh it is and what it costs, each mark quoted and linked`,
    `- [For professionals](${BASE_URL}/for-attorneys): The case-management side for attorneys, paralegals and HR teams, with every deadline computed per case, reminders and calendar sync`,
    `- [For employers](${BASE_URL}/for-employers): For HR, global mobility and in-house immigration staff. Search a company to see every PERM case it has at DOL counted by status, and follow it for one email on any day one of its cases is certified, denied, questioned, put on hold, withdrawn or appealed, listed by case number. Free, no account`,
    `- [FAQ](${BASE_URL}/faq): Questions about PERM and about this site`,
    `- [Email preferences](${BASE_URL}/email-preferences): See and stop everything the site emails an address`,
    `- [Sign up](${BASE_URL}/signup): Create a free account`,
    `- [Contact](${BASE_URL}/contact): Get in touch`,
    "",
  );

  lines.push("## Content Hub", "");
  const contentTypes: ContentType[] = ["blog", "guides", "changelog"];
  for (const type of contentTypes) {
    const config = CONTENT_TYPE_CONFIG[type];
    lines.push(`- [${config.plural}](${BASE_URL}/${type}): ${config.description}`);
  }
  lines.push("");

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

  lines.push(
    "## Legal",
    "",
    `- [Terms of service](${BASE_URL}/terms)`,
    `- [Privacy policy](${BASE_URL}/privacy)`,
    `- [Security](${BASE_URL}/security)`,
    `- [Accessibility](${BASE_URL}/accessibility)`,
    "",
  );

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
