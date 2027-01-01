/**
 * What each public read answers, in words. The assistant tools at /mcp (mcpTools.ts) and the site's own assistant
 * (`chatRecordWords`, for src/app/api/chat/create-tools.ts and src/lib/ai/tools.ts) both describe their tools from
 * these, so a read that changes is described again in one place. Keyed by the operation's id (openapi.ts); a phrase
 * with no capital and no full stop goes inside a sentence of either. Which chat tool answers which read is
 * PUBLIC_RECORD_TOOLS in create-tools.ts.
 *
 * Kept short: the whole list of tools is read before every question, and paid for each time.
 */
import { OPT_UNEMPLOYMENT_DAYS, STEM_OPT_UNEMPLOYMENT_DAYS } from "../../../convex/lib/perm/calculators/f1Dates";

export const READ_WORDS = {
  getCase: "One DOL case by its number: status, filing date, employer and, once decided, DOL's record. PERM, prevailing wage, H-1B LCA, H-2A, H-2B and CW-1.",
  findCases:
    "DOL cases by any of employer, job title, law firm, place, wage, filing day or decision day. One is enough. Each comes with its number, status, job and filing day.",
  estimateDecision:
    "When a pending PERM case, PERM wage request or H-2A, H-2B or CW-1 application is likely to be decided, with the range and caveats. An estimate from DOL's measured pace, never a promise.",
  getQueue:
    "DOL only (PERM, prevailing wage, H-2A, H-2B, CW-1): processing times, the PERM filing month it's deciding now (perm.decidingNow, from our check: DOL stopped printing one on Oct 31 2026), cases waiting (perm.pending, and by filing month) and decided on each of the last 14 days (perm.decidedByDay, a day DOL was closed marked; perm.closedToday when it is today).",
  getVisaBulletin: "The State Department's visa bulletin: employment and family charts, final action dates and dates for filing.",
  searchNames: "Finds employers, law firms or occupations whose name matches, best first, each with its PERM record and the slug",
  permRecord:
    "certified and denied counts, median days to decision, the last 12 months (an employer's filings, a law firm's decisions) and cases pending at DOL now, by stage. An employer adds the median wage offered on its PERM filings; an occupation its SOC code and the same median.",
  searchGroups: "City, industry, country and state find DOL's PERM decisions by that field.",
  group: "A city, industry or country has decisions by year and who filed most; a state its denial rate, biggest occupations and employers.",
  calculateDate:
    "A date from the person's own dates, by the site's calculators. values is a query string of these keys. perm_filing: determined (wage determination issued), firstStep, lastStep (last day of the job order, ads and notice; extra steps count from their first day, except the last to begin), noSundayPaper (yes or no). pwd_validity: determined. perm_audit: letterDate. uscis_rfe: noticeDate, responseDays, mailed (yes or no). cap_gap: requestedStart, filed, optEnds, approvedStart. i751_window and green_card_renewal: cardExpires. citizenship_early_filing: residentSince, basis (five_years, married_three_years), marriedOn. citizenship_trips (days abroad): filingOn, basis, trips (left:returned, comma-separated). work_permit_extension: cardExpires, category (like C09), renewalReceived, sameCategory, i94Until. annual_asylum_fee: filed (the I-589). asylum_clock (work permit clock): filed, where (uscis, court), daysSoFar or stoppedAt, or court hearings (day:code, comma-separated), decided, remanded, recommendedApproval, cardExpires. unlawful_presence (3 and 10-year bars): cameIn (dated, ds, uninspected), from, left (day or no), noneOfThese (yes, no). job_change (layoff, AC21): stage, status, reason, newJob, i140Approved, withdrawn, withdrawnLate, i485, i485Filed, lastDay. cspa_age (will a child age out): birthDate, category, country, priorityDate, petitionFiled, petitionApproved (or pending), childFiled (or no). A calculated estimate, not legal advice.",
  lookupSoc: "the SOC codes for a job title, or a code's own details",
  getLcaWages: "what employers offered in certified H-1B LCAs, with the median and spread (an offer, never what a person was paid)",
  getWageLevels: "DOL's Level I to IV prevailing wages in each wage area of a state",
  receiptSample: "Shares approved in PERM Tracker's sample of USCIS receipts: estimates with a 95% margin.",
  noWholeReceipt: "Takes no whole receipt number.",
  getUscisProcessingTimes: "what USCIS posts by form and office, and whether it went up or down; with a form its edition and fees; zip or state: the offices that serve it",
  getUscisStepTimes: "how long each step took in our receipt sample",
  getUscisMonthSoFar: "a form's approvals this month by day, its pace, this week against last, and which filing months are being approved",
  getUscisDecisions: "a form's approvals and denials over any time, our count and USCIS's kept apart, and each week's median wait",
  getUscisRelatives: "where USCIS holds the waiting petitions, and each field office's pace",
  getUscisAsylum: "I-589s at each asylum office to Dec 2024, and the waits people reported, as totals",
  getCitizenshipWaits: "when an N-400 is likely decided, by field office and month filed",
  getBorderWaits: "CBP's wait at the US land crossings with Canada and Mexico",
  getAirportWaits: "passport control waits at US airports by hour",
  getImmigrationPrograms: "where the diversity visa, refugee and parole programs stand",
  getAccountNextCodes: "what usually came next after a USCIS account code",
  getAccountUpdates: "how often USCIS account updates, silent ones and codes, came and what came next",
  getUscisFilingCharts: "which visa bulletin chart USCIS accepts for an I-485",
  uscisCounts: "receipts, approvals, denials and pending",
  getUscisPremium: "each filing's premium clock, fee and how often USCIS met it",
  getSixYearLimit: "the day six years of H-1B end and the last day to file the PERM",
  getUscisRfeRates: "evidence requests on I-129 petitions",
  getUscisQuarterlyFigures: "DACA, TPS, U, T, VAWA, juvenile, waiver or EB-5 figures",
  consulates:
    "State's immigrant visa interview lines: every consulate, or with slug one, its history and visas issued by month (K-1 too). interviewPause: the worldwide pause. The list has the National Visa Center (nationalVisaCenter), who waits there (waitingList), CEAC status meanings (visaStatuses) and travel ban countries (entryProclamation).",
  getCourt: "cases waiting, decisions, median days and how they ended",
  getJudge: "decisions and shares by year, shares only from 10 decisions; they follow the cases assigned and predict nothing",
  getTimelines:
    "How long each green card, OPT, H-4 or I-539 step took for people who reported their own cases, each counted once: median and quartile days by month, and who's still waiting. Employment-based unless basis is family; the two are never mixed.",
  selfReported: "The figures are self-reported.",
  getAccuracy:
    "How close PERM Tracker's estimates land: each one's check, the PERM backtest on real decisions and the daily graded sample.",
} as const;

const W = READ_WORDS;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The site's assistant's public-record tools, each from the words above plus what only its own arguments need. */
export const chatRecordWords = {
  lookupDolCase: `${W.getCase} Several numbers at once answer each.`,
  findDolCase: `${W.findCases} For someone without their case number.`,
  estimateDecision: `${W.estimateDecision} Pass a case number, or a PERM filing date (today's, for one filed today).`,
  dolQueue: W.getQueue,
  visaBulletin: `${W.getVisaBulletin} The newest by default. With category, country and priorityDate, how many people are ahead of that date too. Which chart USCIS accepts: uscisFilingCharts.`,
  searchSponsors: `${W.searchNames} sponsorProfile takes. ${W.searchGroups}`,
  sponsorProfile: `One employer, law firm or occupation, by its slug from searchSponsors: ${W.permRecord} ${W.group}`,
  findSocCode: `From DOL's files, ${W.lookupSoc}, with each code's share.`,
  uscisFigures: `USCIS's own figures. form I-140 or I-485: ${W.uscisCounts}, and what's waiting for a visa number. I-130: how many wait, immediate relatives and family preference apart, ${W.getUscisRelatives}. I-589: ${W.getUscisAsylum}. I-129: ${W.getUscisRfeRates}, by visa. premium: ${W.getUscisPremium}. thisMonth, from our receipt sample: ${W.getUscisMonthSoFar}. time: ${W.getUscisDecisions}. family: ${W.getUscisQuarterlyFigures}.`,
  h1bSixYearLimit: `${cap(W.getSixYearLimit)}, from the person's own dates. Ask for the first day in H-1B status (or L-1, if earlier) when they haven't said; never guess a date. Say every warning it returns.`,
  receiptSample: `${W.receiptSample} By receipt block, or by receipt month with byMonth; one block with block, with approvals by day. ${W.noWholeReceipt}`,
  uscisStepTimes: `${cap(W.getUscisStepTimes)}, by form and by office. People's own reports: reportedTimelines.`,
  uscisProcessingTimes: `${cap(W.getUscisProcessingTimes)}. With a form, ours beside it: our receipt sample and people's own reports. With an office, each time's history since March 2022.`,
  lcaWages: `For one SOC code, in dollars a year: ${W.getLcaWages}, by state and fiscal year, across all employers, or with employer what one employer offered for it, the newest three fiscal years or one. With levels, ${W.getWageLevels}.`,
  n400Offices: `${cap(W.getCitizenshipWaits)}. An estimate for everyone who filed that month, never one case's date.`,
  borderWaits: `${cap(W.getBorderWaits)}: every crossing's car wait, or one crossing with its usual wait today and those nearby.`,
  airportWaits: `CBP's ${W.getAirportWaits}: every airport, or one with its usual wait by arrival hour, on one weekday if asked, and the best and worst hours.`,
  immigrationPrograms: `${cap(W.getImmigrationPrograms)}, each with the day it was read and the official pages.`,
  accountNextCodes: `${cap(W.getAccountNextCodes)} on a form, with the people and typical days, from updates people shared. For how often updates come, use accountUpdates.`,
  accountUpdates: `${cap(W.getAccountUpdates)}, with the people and day, from updates people shared. It gives no day for anyone's next update or decision, and an update doesn't mean an approval is near. For the code that usually follows a code, use accountNextCodes.`,
  uscisFilingCharts: `${cap(W.getUscisFilingCharts)}, employment and family, for each month its notice states.`,
  consulates: W.consulates,
  immigrationCourts: `From EOIR's case file. court: one court's ${W.getCourt}. judge: one judge's ${W.getJudge}. judgesAt: a court's judges, highest share of relief first. Courts and judges go by name. With none, every court.`,
  reportedTimelines: `${W.getTimelines} For everyone, one USCIS office or one consulate; view places compares places. ${W.selfReported}`,
  estimateAccuracy: W.getAccuracy,
  masterSearch:
    "Search, count, group, compare or chart by period any record the site holds: DOL's cases, USCIS receipts, the cases people shared, court decisions and every list of figures USCIS, State, DOL, CBP and ICE publish. For what no other tool gives: a figure by office, center, country, state, month, employer or category. Call it with about to find the list and its fields, then with list.",
  calculateDate: W.calculateDate,
  whichUscisForm: "Which USCIS form someone needs, one question at a time. Ask the person each question it returns; never pick an option for them.",
} as const;

/** What a question about OPT's limits is answered with, from the rules the cap-gap and OPT calculator works from. */
export const OPT_ANSWER = `OPT allows ${OPT_UNEMPLOYMENT_DAYS} days of unemployment in all, or ${STEM_OPT_UNEMPLOYMENT_DAYS} with a STEM extension, the first period included (8 CFR 214.2(f)(10)(ii)(E)). A timely filed H-1B cap petition asking for a change of status keeps F-1 status and OPT work authorization until April 1 of the fiscal year, or the approved petition's start date if earlier (8 CFR 214.2(f)(5)(vi)).`;
