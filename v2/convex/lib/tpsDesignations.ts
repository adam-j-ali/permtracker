/**
 * Every country with a TPS designation in force at any time since January 1 2025, from its newest Federal Register
 * notice, read on Sunday, December 13 2026 (the notices' full text through federalregister.gov's API, and USCIS's TPS
 * page and each country's page, updated as dated below). Each date is the notice's own, or, where a court moved a
 * termination's effective day after the notice (Mullin v. Doe, decided June 25 2026), USCIS's own country page, which
 * prints the moved day; the Federal Register printed no notice of those orders. Where the notice and USCIS's page
 * disagree with nothing to explain it, no day is kept.
 *
 * El Salvador: the period its January 17 2025 notice set has ended and no later notice was printed; USCIS's page
 * (updated December 1 2026) says holders keep TPS until DHS announces more. No re-registration window is open for any
 * country today: the last ones closed March 18 2025.
 *
 * Ukraine: extended by itself for six months, through April 19 2027, by a notice filed for public inspection on
 * December 31 2026 and printed January 4 2027, read whole that morning with USCIS's Ukraine page, which says the same.
 *
 * Sudan: terminated by a notice printed December 17 2026. Read on Tuesday, December 22 2026, with every country page
 * here and USCIS's TPS page (updated December 17 2026) once more; nothing else moved. The Venezuela application's response
 * came December 18 and the government's reply December 21 2026, with no further order on the docket.
 *
 * Read again on Monday, December 14 2026: USCIS's TPS page (updated December 10 2026), every country page here, each
 * notice's DATES line through federalregister.gov's API (`noticeEndsOn` where a court or USCIS later moved the day),
 * and the Supreme Court's docket. One change: on December 11 2026 Justice Kagan stayed the district court's September 5
 * 2025 order on Venezuela (No. 26A841) pending further order, a response due December 18 2026, so the terminations
 * stand; USCIS's Venezuela page (updated October 20 2026) doesn't mention it yet. Each court order is kept as its own
 * source words it (`courts`): the docket's, or USCIS's country page where USCIS names the order. USCIS's pages that
 * print a moved day cite Mullin v. Doe and name no other order, so no other is named here.
 */
import type { TpsCourtOrder, TpsDesignation } from "./tps";

const FR = "https://www.federalregister.gov/documents";
const USCIS = "https://www.uscis.gov";

/** USCIS's line on the pages that print a termination day moved after its notice, with the page it's on. */
const mullinVDoe = (url: string, words: string): TpsCourtOrder => ({
  day: "2026-06-25",
  court: "Supreme Court",
  words,
  cites: "Mullin v. Doe, 609 U.S. ____ (2026)",
  url,
});
const MULLIN_SIMILAR = "On June 25, 2026, the U.S. Supreme Court issued a favorable decision in a similar case concerning TPS terminations.";
const MULLIN = "On June 25, 2026, the U.S. Supreme Court issued a favorable decision concerning TPS terminations.";

/** The two orders USCIS's Honduras, Nepal and Nicaragua pages name, each from that country's page. */
const vacatedThenStayed = (url: string): TpsCourtOrder[] => [
  {
    day: "2025-12-31",
    court: "District court, Northern District of California",
    words: "A single judge in the U.S. Northern District of California issued an order vacating the Secretary’s TPS termination decision.",
    cites: "National TPS Alliance et al. v. Noem et al., No. 25-cv-05687-TLT (N.D. Cal.)",
    url,
  },
  {
    day: "2026-02-09",
    court: "Court of appeals, 9th Circuit",
    words: "The 9th Circuit Court of Appeals stayed the district court’s order.",
    cites: "National TPS Alliance et al. v Noem et al., 26-199 (9th Cir. 2026)",
    url,
  },
];

export const DESIGNATIONS: readonly TpsDesignation[] = [
  {
    country: "AF",
    name: "Afghanistan",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2025-07-14",
    notice: { citation: "90 FR 20309", published: "2025-05-13", url: `${FR}/2025/05/13/2025-08201/termination-of-the-designation-of-afghanistan-for-temporary-protected-status` },
  },
  {
    country: "MM",
    name: "Burma (Myanmar)",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2026-08-07",
    notice: { citation: "90 FR 53378", published: "2025-11-25", url: `${FR}/2025/11/25/2025-21069/termination-of-the-designation-of-burma-myanmar-for-temporary-protected-status` },
    uscis: { words: "The Burma (Myanmar) TPS designation is terminated, effective Aug. 7, 2026.", updated: "2026-08-07", url: `${USCIS}/archive/temporary-protected-status-designated-country-burma-myanmar` },
    noticeEndsOn: "2026-01-26",
    courts: [mullinVDoe(`${USCIS}/archive/temporary-protected-status-designated-country-burma-myanmar`, MULLIN_SIMILAR)],
  },
  {
    country: "CM",
    name: "Cameroon",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2025-08-04",
    notice: { citation: "90 FR 23697", published: "2025-06-04", url: `${FR}/2025/06/04/2025-10236/termination-of-the-designation-of-cameroon-for-temporary-protected-status` },
  },
  {
    country: "SV",
    name: "El Salvador",
    status: "designated",
    period: { from: "2025-03-10", to: "2026-09-09" },
    reregistration: { opens: "2025-01-17", closes: "2025-03-18" },
    endsOn: null,
    notice: { citation: "90 FR 5953", published: "2025-01-17", url: `${FR}/2025/01/17/2025-00626/extension-of-the-designation-of-el-salvador-for-temporary-protected-status` },
    uscis: {
      words:
        "An announcement on El Salvador’s TPS will be made at the appropriate time. Until such announcement is made, Salvadoran individuals present in the U.S. under TPS retain protection including work authorization.",
      updated: "2026-12-01",
      url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-el-salvador`,
    },
    continues: true,
  },
  {
    country: "ET",
    name: "Ethiopia",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2026-08-18",
    notice: { citation: "90 FR 58028", published: "2025-12-15", url: `${FR}/2025/12/15/2025-22746/termination-of-the-designation-of-ethiopia-for-temporary-protected-status` },
    uscis: { words: "The Ethiopia TPS designation is terminated, effective August 18, 2026.", updated: "2026-08-18", url: `${USCIS}/archive/temporary-protected-status-designated-country-ethiopia` },
    noticeEndsOn: "2026-02-13",
    courts: [mullinVDoe(`${USCIS}/archive/temporary-protected-status-designated-country-ethiopia`, MULLIN_SIMILAR)],
  },
  {
    country: "HT",
    name: "Haiti",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2026-07-27",
    notice: { citation: "90 FR 54733", published: "2025-11-28", url: `${FR}/2025/11/28/2025-21379/termination-of-the-designation-of-haiti-for-temporary-protected-status` },
    // The page prints "Last Reviewed/Updated: 07/27/2025" though it cites a June 25 2026 decision; kept as printed
    // (read Dec 14 2026; the Dec 13 read had it as 2026).
    uscis: { words: "The Haiti TPS designation is terminated, effective July 27, 2026.", updated: "2025-07-27", url: `${USCIS}/archive/temporary-protected-status-designated-country-haiti` },
    noticeEndsOn: "2026-02-03",
    courts: [mullinVDoe(`${USCIS}/archive/temporary-protected-status-designated-country-haiti`, MULLIN)],
  },
  {
    country: "HN",
    name: "Honduras",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2025-09-08",
    notice: { citation: "90 FR 30089", published: "2025-07-08", url: `${FR}/2025/07/08/2025-12621/termination-of-the-designation-of-honduras-for-temporary-protected-status` },
    courts: vacatedThenStayed(`${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-honduras`),
  },
  {
    country: "LB",
    name: "Lebanon",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2027-02-12",
    notice: { citation: "91 FR 82262", published: "2026-12-14", url: `${FR}/2026/12/14/2026-25329/termination-of-the-designation-of-lebanon-for-temporary-protected-status` },
    uscis: {
      words: "TPS benefits under the Lebanon designation will end on Feb. 12, 2027.",
      updated: "2026-12-14",
      url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-lebanon`,
    },
    workPermits: { through: "2027-02-12", cardDates: ["2026-11-27", "2026-05-27"] },
  },
  {
    // The notice and the alert on USCIS's page say August 5 2025, and the same page's table "TPS Continues Through:
    // Aug. 20, 2025", with nothing to explain it: no day is kept (read again Dec 14 2026).
    country: "NP",
    name: "Nepal",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: null,
    notice: { citation: "90 FR 24151", published: "2025-06-06", url: `${FR}/2025/06/06/2025-10363/termination-of-the-designation-of-nepal-for-temporary-protected-status` },
    uscis: {
      words: "TPS Continues Through: Aug. 20, 2025",
      updated: "2026-02-11",
      url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-nepal`,
    },
    noticeEndsOn: "2025-08-05",
    courts: vacatedThenStayed(`${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-nepal`),
  },
  {
    country: "NI",
    name: "Nicaragua",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2025-09-08",
    notice: { citation: "90 FR 30086", published: "2025-07-08", url: `${FR}/2025/07/08/2025-12688/termination-of-the-designation-of-nicaragua-for-temporary-protected-status` },
    courts: vacatedThenStayed(`${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-nicaragua`),
  },
  {
    country: "SO",
    name: "Somalia",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2026-08-14",
    notice: { citation: "91 FR 1547", published: "2026-01-14", url: `${FR}/2026/01/14/2026-00596/termination-of-the-designation-of-somalia-for-temporary-protected-status` },
    uscis: {
      words: "The Somalia TPS designation is terminated, effective August 14, 2026.",
      updated: "2026-08-14",
      url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-somalia`,
    },
    noticeEndsOn: "2026-03-17",
    courts: [mullinVDoe(`${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-somalia`, MULLIN_SIMILAR)],
  },
  {
    country: "SS",
    name: "South Sudan",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2026-08-07",
    notice: { citation: "90 FR 50484", published: "2025-11-06", url: `${FR}/2025/11/06/2025-19800/termination-of-the-designation-of-south-sudan-for-temporary-protected-status` },
    uscis: { words: "The South Sudan TPS designation is terminated, effective Aug. 7, 2026.", updated: "2026-08-07", url: `${USCIS}/archive/temporary-protected-status-designated-country-south-sudan` },
    noticeEndsOn: "2026-01-05",
    courts: [mullinVDoe(`${USCIS}/archive/temporary-protected-status-designated-country-south-sudan`, MULLIN_SIMILAR)],
  },
  {
    country: "SD",
    name: "Sudan",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2027-02-16",
    notice: { citation: "91 FR 83270", published: "2026-12-17", url: `${FR}/2026/12/17/2026-25758/termination-of-the-designation-of-sudan-for-temporary-protected-status` },
    uscis: {
      words: "TPS benefits under the Sudan designation will end on Feb. 16, 2027.",
      updated: "2026-12-17",
      url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-sudan`,
    },
    workPermits: {
      through: "2027-02-16",
      cardDates: [
        "2026-10-19",
        "2025-04-19",
        "2024-06-30",
        "2022-12-31",
        "2021-10-04",
        "2021-01-04",
        "2020-01-02",
        "2019-04-02",
        "2018-11-02",
        "2017-11-02",
      ],
      cardRange: { from: "2026-07-22", before: "2026-10-19" },
    },
  },
  {
    country: "SY",
    name: "Syria",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2026-07-27",
    notice: { citation: "90 FR 45398", published: "2025-09-22", url: `${FR}/2025/09/22/2025-18322/termination-of-the-designation-of-syria-for-temporary-protected-status` },
    uscis: { words: "The Syria TPS designation is terminated, effective July 27, 2026.", updated: "2026-07-31", url: `${USCIS}/archive/temporary-protected-status-designated-country-syria` },
    noticeEndsOn: "2025-11-21",
    courts: [mullinVDoe(`${USCIS}/archive/temporary-protected-status-designated-country-syria`, MULLIN)],
  },
  {
    country: "UA",
    name: "Ukraine",
    status: "designated",
    period: { from: "2026-10-20", to: "2027-04-19" },
    // The last window there was, for the period before this one (90 FR 5936).
    reregistration: { opens: "2025-01-17", closes: "2025-03-18" },
    extendedByItself: { decisionDue: "2027-02-18" },
    article: "/blog/ukraine-tps-extended-april-2027",
    endsOn: null,
    // The address the notice prints for itself; it goes to the filed copy until the day it's printed.
    notice: { citation: "Document 2026-26671", published: "2027-01-04", url: "https://www.federalregister.gov/d/2026-26671" },
    uscis: {
      words: "The TPS designation of Ukraine is automatically extended for 6 months, from Oct. 20, 2026, through April 19, 2027.",
      updated: "2026-12-31",
      url: `${USCIS}/humanitarian/temporary-protected-status/TPS-Ukraine`,
    },
    workPermits: {
      through: "2027-04-19",
      cardDates: ["2026-10-19", "2025-04-19", "2024-10-20", "2023-10-19"],
      cardRange: { from: "2026-04-20", before: "2026-10-19" },
    },
  },
  {
    // Two designations, both terminated: the 2021 one effective November 7 2025 (90 FR 43225), and the October 3 2023
    // one below, which the Supreme Court let take effect on October 3 2025 after the courts' orders. No one day is kept.
    country: "VE",
    name: "Venezuela",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: null,
    notice: { citation: "90 FR 9040", published: "2025-02-05", url: `${FR}/2025/02/05/2025-02294/termination-of-the-october-3-2023-designation-of-venezuela-for-temporary-protected-status` },
    uscis: {
      words: "On Oct. 3, 2025, the Supreme Court allowed the termination to take immediate effect.",
      updated: "2026-10-20",
      url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-venezuela`,
    },
    noticeEndsOn: "2025-04-07",
    courts: [
      {
        day: "2025-10-03",
        court: "Supreme Court",
        words: "On Oct. 3, 2025, the Supreme Court allowed the termination to take immediate effect.",
        cites: "USCIS's Venezuela page",
        url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-venezuela`,
      },
      {
        // The docket, read Dec 14 2026: the order stays the district court's judgment setting the terminations aside.
        day: "2026-12-11",
        court: "Supreme Court, Justice Kagan",
        words:
          "It is ordered that the September 5, 2025 order of the United States District Court of the Northern District of California, case No. 25-cv-1766, is hereby stayed pending further order of the undersigned or of the Court. It is further ordered that a response to the application be filed on or before Friday, December 18, 2026, by 12 p.m. (EST).",
        cites: "Mullin v. National TPS Alliance, No. 26A841",
        url: "https://www.supremecourt.gov/docket/docketfiles/html/public/26A841.html",
      },
    ],
  },
  {
    country: "YE",
    name: "Yemen",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2026-07-20",
    notice: { citation: "91 FR 10402", published: "2026-03-03", url: `${FR}/2026/03/03/2026-04179/termination-of-the-designation-of-yemen-for-temporary-protected-status` },
    uscis: { words: "The Yemen TPS designation is terminated, effective July 20, 2026.", updated: "2026-07-31", url: `${USCIS}/archive/temporary-protected-status-designated-country-yemen` },
    noticeEndsOn: "2026-05-04",
    courts: [mullinVDoe(`${USCIS}/archive/temporary-protected-status-designated-country-yemen`, MULLIN)],
  },
];
