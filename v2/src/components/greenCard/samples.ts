import { caseRoadView, stepAt } from "@/lib/caseRoadView";
import { buildGreenCardHome } from "@/lib/greenCard/build";
import type { GreenCardHomeData } from "@/lib/greenCard/home";
import type { BlockMix } from "@/lib/uscisSample";
import { EXAMPLE_ONLINE_RECEIPT, EXAMPLE_RECEIPT, EXAMPLE_RECEIPTS } from "@/lib/uscis/exampleReceipts";

/**
 * Four made-up people at four steps, for the green card home's stories, tests and previews. Every number is one the site's
 * examples use (src/lib/uscis/exampleReceipts.ts, never a real case) or impossible (all zeros) and every figure is a sample: never a reader's case or an agency's own count.
 */

const WAITING_MIX: BlockMix = {
  total: 100,
  groups: [
    { key: "approved", label: "Approved", fill: "bg-chart-green", n: 52, share: 0.52, parts: [] },
    { key: "waiting", label: "Waiting", fill: "bg-chart-yellow", n: 44, share: 0.44, parts: [] },
    { key: "denied", label: "Denied or closed", fill: "bg-chart-red", n: 4, share: 0.04, parts: [] },
  ],
  waiting: [],
};

/** Waiting at DOL: PERM filed in April, DOL working that month now. */
export const PERM_WAITING: GreenCardHomeData = {
  firstName: "Priya",
  now: { stepName: "DOL's PERM review", days: 238 },
  road: caseRoadView({
    caseStatus: "eta9089",
    pwdFilingDate: "2025-10-06",
    pwdDeterminationDate: "2026-01-21",
    jobOrderStartDate: "2026-02-02",
    recruitmentEndDate: "2026-03-10",
    eta9089FilingDate: "2026-04-14",
  }),
  numbers: [
    {
      key: "perm",
      kind: "case",
      form: "PERM",
      number: "G-100-00000-000000",
      status: "Analyst review",
      grp: null,
      since: "2026-04-14",
      insight: "DOL's analyst review is working on your filing month now.",
      alert: "on",
      href: "/perm-case-status",
      compare: "238 days in, short of the 250 to 300 days that 8 in 10 of the PERM cases DOL decided on Dec 8, 2026 had waited.",
    },
  ],
  nowLine: "Likely decided around Jan 12, 2027, between Dec 18, 2026 and Feb 9, 2027.",
  places: [
    {
      key: "perm",
      title: "DOL's PERM line",
      ahead: { figure: "21,380", words: "cases ahead of yours" },
      lines: ["Likely decided around Jan 12, 2027, between Dec 18, 2026 and Feb 9, 2027."],
      source: "Counted from our check of DOL's case records on Dec 8, 2026. DOL decides about 620 cases a day.",
      months: [
        { key: "before:2026-01", label: "Before Jan 2026", n: 3120, own: false },
        { key: "2026-01", label: "Jan 2026", n: 4210, own: false },
        { key: "2026-02", label: "Feb 2026", n: 5880, own: false },
        { key: "2026-03", label: "Mar 2026", n: 6030, own: false },
        { key: "2026-04", label: "Apr 2026", n: 2140, own: true },
      ],
      perDay: 620,
      href: "/cases/sample-perm",
    },
    {
      key: "line",
      title: "Visa availability, EB-2 India",
      ahead: { figure: "41,000 to 58,000", words: "people ahead of your priority date, families counted" },
      lines: [
        "At the pace the visa bulletin has moved through December 2026, the Final Action date should reach your priority date from March 2038 to June 2041.",
      ],
      source: "Counted from what USCIS and the State Department publish; the line got 2,800 green cards in fiscal 2024.",
      // An illustrative two years of the line's cells for the story, its last the newest bulletin's.
      bulletin: {
        priorityDate: "2026-04-14",
        latest: { kind: "date", iso: "2013-01-01" },
        bulletinMonth: "2026-12",
        isCurrent: false,
        history: [{ month: "2025-01", cell: "01JAN12" }, { month: "2025-02", cell: "01JAN12" }, { month: "2025-03", cell: "15JAN12" }, { month: "2025-04", cell: "15JAN12" }, { month: "2025-05", cell: "01MAR12" }, { month: "2025-06", cell: "01MAR12" }, { month: "2025-07", cell: "U" }, { month: "2025-08", cell: "U" }, { month: "2025-09", cell: "01APR12" }, { month: "2025-10", cell: "15JUL12" }, { month: "2025-11", cell: "15JUL12" }, { month: "2025-12", cell: "15JUL12" }, { month: "2026-01", cell: "01OCT12" }, { month: "2026-02", cell: "01OCT12" }, { month: "2026-03", cell: "01OCT12" }, { month: "2026-04", cell: "01NOV12" }, { month: "2026-05", cell: "01NOV12" }, { month: "2026-06", cell: "U" }, { month: "2026-07", cell: "U" }, { month: "2026-08", cell: null }, { month: "2026-09", cell: "15DEC12" }, { month: "2026-10", cell: "01JAN13" }, { month: "2026-11", cell: "01JAN13" }, { month: "2026-12", cell: "01JAN13" }],
      },
      href: "/tools/i485-queue-position",
    },
  ],
  peers: {
    line: "61% of PERM cases filed in April 2026 are decided. Yours is among the 39% still waiting.",
    share: 0.61,
    standing: "waiting",
    rows: [
      { kind: "official", text: "DOL's posted analyst review time, read from DOL's page each day." },
      { kind: "measured", text: "4,102 April cases still in review today, from DOL's case records." },
      { kind: "community", text: "A median 236 days from filing to decision, from 412 people in the last six months." },
    ],
    source: "DOL's records and people's shared timelines",
    href: "/perm-queue",
  },
  next: [
    { key: "i140", label: "I-140", window: "April to August 2027", note: "USCIS's typical and posted times" },
    { key: "visa", label: "Visa availability", window: "March 2038 to June 2041", note: "How fast the State Department's visa bulletin has moved for your category and country", href: "/tools/i485-queue-position" },
    { key: "i485", label: "I-485 or consular processing", window: "September 2038 to February 2042", note: "USCIS's typical employment-based times, the last four quarters" },
  ],
  doNow: null,
  alerts: [
    { label: "Your PERM case", email: true, phone: true, telegram: false, href: "/settings?tab=notifications" },
    { label: "DOL reaching April 2026", email: true, phone: false, telegram: false, href: "/settings?tab=notifications" },
  ],
};

/** A regular (not premium) I-140, filed in September. */
export const I140_REGULAR: GreenCardHomeData = {
  firstName: "Rajeev",
  now: { stepName: "the I-140", days: 97 },
  road: caseRoadView({
    caseStatus: "i140",
    ebCategory: "EB-2",
    pwdFilingDate: "2025-06-02",
    pwdDeterminationDate: "2025-09-15",
    eta9089FilingDate: "2025-11-03",
    eta9089CertificationDate: "2026-08-20",
    i140FilingDate: "2026-09-02",
  }),
  numbers: [
    {
      key: "i140",
      kind: "receipt",
      form: "I-140",
      number: EXAMPLE_RECEIPTS[4],
      status: "Case Was Received",
      grp: "waiting",
      since: "2026-09-03",
      insight: "USCIS has decided at least half the I-140s filed through August (50%, premium cases included). Yours was filed in September.",
      road: {
        source: "history",
        visits: [
          { status: "Case Was Received", grp: "waiting", firstSeen: "2026-09-03", lastSeen: "2026-12-07", uscOn: "2026-09-03" },
        ],
      },
      block: { id: EXAMPLE_RECEIPTS[4].slice(0, 8), form: "I-140", mix: WAITING_MIX },
      alert: "on",
      href: "/uscis-case-status",
    },
    {
      key: "perm",
      kind: "case",
      form: "PERM",
      number: "G-100-00000-000001",
      status: "Certified",
      grp: "approved",
      since: "2026-08-20",
      insight: null,
      alert: "off",
      href: "/perm-case-status",
    },
  ],
  peers: {
    line: "44% of I-140s filed in September are decided. Yours is among the 56% still waiting.",
    share: 0.44,
    standing: "waiting",
    rows: [
      { kind: "official", text: "8 in 10 EB-2 I-140s decided within 3.5 months, USCIS's posted time on November 20." },
      { kind: "measured", text: "Half the I-140s with IOE numbers filed in August are decided, premium and regular together." },
      { kind: "community", text: "Too few regular EB-2 I-140s shared in the last year to give a median." },
    ],
    source: "USCIS's posted times, our large sample of USCIS receipts, and people's shared timelines",
    href: "/uscis-processing-times/i-140",
  },
  nowLine: "Likely decided December 2026 to February 2027.",
  places: [
    {
      key: "line",
      title: "Visa availability",
      ahead: null,
      lines: ["Add your country of birth to the case, and this shows whether your date is current."],
      asks: "countryOfBirth",
      href: "/tools/i485-queue-position",
    },
  ],
  next: [
    { key: "visa", label: "Visa availability", window: null, note: "Add your country of birth to the case to date this step.", asks: "countryOfBirth", href: "/tools/i485-queue-position" },
    {
      key: "i485", label: "I-485 or consular processing",
      window: null,
      note: "Add your country of birth to the case to date this step.",
      asks: "countryOfBirth",
      usual: { figure: "6 to 8 months", source: "USCIS's typical employment-based times, the last four quarters" },
    },
  ],
  doNow: null,
  alerts: [
    { label: "Your I-140 receipt", email: true, phone: false, telegram: true, href: "/settings?tab=notifications" },
    { label: "The EB-2 India cutoff", email: true, phone: false, telegram: false, href: "/settings?tab=notifications" },
  ],
};

/** An I-485 moved to a field office. */
export const I485_FIELD_OFFICE: GreenCardHomeData = {
  firstName: "Sam",
  now: { stepName: "the I-485", days: 210 },
  road: caseRoadView({
    caseStatus: "i485",
    greenCardPath: "adjustment",
    ebCategory: "EB-3",
    pwdFilingDate: "2024-08-05",
    pwdDeterminationDate: "2024-11-18",
    eta9089FilingDate: "2025-01-13",
    eta9089CertificationDate: "2025-11-04",
    i140FilingDate: "2025-11-20",
    i140ApprovalDate: "2025-12-03",
    i485FilingDate: "2026-05-12",
    i485BiometricsDate: "2026-06-20",
    eadApprovalDate: "2026-09-15",
  }),
  numbers: [
    {
      key: "i485",
      kind: "receipt",
      form: "I-485",
      number: EXAMPLE_ONLINE_RECEIPT,
      status: "Case Was Transferred And A New Office Has Jurisdiction",
      grp: "waiting",
      since: "2026-11-02",
      insight: "USCIS has decided at least half the I-485s filed through March (52%). Yours was filed in May.",
      road: {
        source: "history",
        visits: [
          { status: "Case Was Received", grp: "waiting", firstSeen: "2026-05-13", lastSeen: "2026-06-19", uscOn: "2026-05-12" },
          { status: "Fingerprint Fee Was Received", grp: "waiting", firstSeen: "2026-06-20", lastSeen: "2026-11-01", uscOn: null },
          { status: "Case Was Transferred And A New Office Has Jurisdiction", grp: "waiting", firstSeen: "2026-11-02", lastSeen: "2026-12-07", uscOn: "2026-11-02" },
        ],
      },
      block: { id: "IOE00000", form: "I-485", mix: WAITING_MIX },
      alert: "on",
      href: "/uscis-case-status",
      compare: "210 days in, inside the 6 to 10 months within which USCIS decides 8 in 10 employment-based I-485s (USCIS's posted time, Nov 20, 2026).",
    },
    {
      key: "i765",
      kind: "receipt",
      form: "I-765",
      number: EXAMPLE_RECEIPT,
      status: "Card Was Delivered To Me By The Post Office",
      grp: "approved",
      since: "2026-09-22",
      insight: "Your work permit runs to September 2028.",
      alert: "off",
      href: "/uscis-case-status",
    },
  ],
  peers: {
    line: "30% of I-485s filed in May are decided. Yours is among the 70% still waiting.",
    share: 0.3,
    standing: "waiting",
    rows: [
      { kind: "official", text: "Employment-based I-485s decided in a median 6 months, April to June." },
      { kind: "measured", text: "52% of the I-485s with IOE numbers filed in March are decided, every kind together." },
      { kind: "community", text: "A median 287 days from filing to approval at the Newark field office, from 34 people." },
    ],
    source: "USCIS's quarterly figures, our large sample of USCIS receipts, and people's shared timelines",
    href: "/i485-by-field-office",
  },
  nowLine: "USCIS's posted time puts the decision between Nov 10, 2026 and Mar 12, 2027.",
  next: [
    { key: "i485Decision", label: "Your interview or approval", window: "February to May 2027", href: "/uscis-processing-times/i-485" },
    { key: "card", label: "Your card in the mail", window: "about two weeks after approval" },
  ],
  doNow: null,
  alerts: [
    { label: "Your I-485 receipt", email: true, phone: true, telegram: false, href: "/settings?tab=notifications" },
    { label: "The receipt block, IOE00000", email: true, phone: false, telegram: false, href: "/settings?tab=notifications" },
  ],
};

/** Consular processing, documentarily complete, with interviews paused. */
export const CONSULATE_PAUSED: GreenCardHomeData = {
  firstName: "Ana",
  now: { stepName: "consular processing", days: 151 },
  road: caseRoadView({
    caseStatus: "consular",
    greenCardPath: "consular",
    ebCategory: "EB-3",
    pwdFilingDate: "2024-02-05",
    pwdDeterminationDate: "2024-05-20",
    eta9089FilingDate: "2024-07-01",
    eta9089CertificationDate: "2025-05-14",
    i140FilingDate: "2025-05-30",
    i140ApprovalDate: "2025-06-12",
    nvcReceivedDate: "2025-07-02",
    nvcFeesPaidDate: "2025-08-04",
    ds260SubmittedDate: "2025-09-15",
    nvcDocumentarilyCompleteDate: "2026-07-10",
  }),
  numbers: [
    {
      key: "i140",
      kind: "receipt",
      form: "I-140",
      number: EXAMPLE_RECEIPTS[3],
      status: "Case Was Approved",
      grp: "approved",
      since: "2025-06-12",
      insight: null,
      alert: "off",
      href: "/uscis-case-status",
    },
  ],
  peers: {
    line: "At your post, Mumbai, employment interviews have been scheduled for cases complete by March 2026. Yours was complete in July.",
    share: null,
    standing: null,
    rows: [
      { kind: "official", text: "Immigrant visa interviews postponed worldwide from about August 25, 2026, no end date named." },
      { kind: "measured", text: "Mumbai's scheduling month hasn't moved since July 8, from State's own scheduling tool." },
      { kind: "community", text: "6 Mumbai interviews reported this year, the newest in August." },
    ],
    source: "State's notices, our read of State's scheduling tool, and people's reports",
    href: "/consular-posts",
  },
  next: [
    { key: "letter", label: "Your interview letter", window: null, href: "/consular-posts" },
    { key: "interview", label: "Your interview", window: null },
    { key: "visaIssued", label: "Your visa, then entering the US", window: null },
  ],
  doNow: null,
  alerts: [{ label: "Mumbai's interview schedule", email: true, phone: false, telegram: false, href: "/settings?tab=notifications" }],
};

/**
 * A new account that holds only the sample case setup gives it (convex/onboarding.ts, mid-recruitment), through the same
 * builder a real account uses: the sample's road, marked as a sample, and nothing listed as the person's own.
 */
export const SAMPLE_ONLY: GreenCardHomeData = buildGreenCardHome({
  cases: [
    {
      _id: "sample",
      isSample: true,
      caseStatus: "recruitment",
      pwdCaseNumber: "P-100-00000-000000",
      pwdFilingDate: "2026-08-10",
      pwdDeterminationDate: "2026-10-24",
      jobOrderStartDate: "2026-10-29",
      sundayAdFirstDate: "2026-11-08",
      noticeOfFilingStartDate: "2026-11-18",
    },
  ],
  receipts: [],
  figures: {},
  alerts: [],
  today: "2026-12-08",
})!;

/** The samples' day (each one's days in count to it) and each one's window as days, for the bar under its line. */
const SAMPLE_TODAY = "2026-12-08";
const startOf = (d: GreenCardHomeData) => stepAt(d.road)?.started ?? null;
PERM_WAITING.nowWindow = { step: "perm", started: startOf(PERM_WAITING), from: "2026-12-18", to: "2027-02-09", likely: "2027-01-12", opens: "2026-12-18", today: SAMPLE_TODAY };
I140_REGULAR.nowWindow = { step: "i140", started: startOf(I140_REGULAR), from: "2026-12-01", to: "2027-02-26", likely: null, today: SAMPLE_TODAY };
I485_FIELD_OFFICE.nowWindow = { step: "i485", started: startOf(I485_FIELD_OFFICE), from: "2026-11-10", to: "2027-03-12", likely: null, today: SAMPLE_TODAY };
