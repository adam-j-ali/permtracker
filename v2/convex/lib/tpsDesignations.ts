/**
 * Every country with a TPS designation in force at any time since January 1 2025, from its newest Federal Register
 * notice, read on Sunday, December 13 2026 (the notices' full text through federalregister.gov's API, and USCIS's TPS
 * page and each country's page, updated as dated below). Each date is the notice's own, or, where a court moved a
 * termination's effective day after the notice (Mullin v. Doe, decided June 25 2026), USCIS's own country page, which
 * prints the moved day; the Federal Register printed no notice of those orders. Where the notice and USCIS's page
 * disagree with nothing to explain it, no day is kept.
 *
 * El Salvador, Sudan and Ukraine: the periods their January 17 2025 notices set have ended and no later notice was
 * printed; USCIS's pages (updated December 1 2026) say holders keep TPS until DHS announces more. No re-registration
 * window is open for any country today: the last ones closed March 18 2025.
 */
import type { TpsDesignation } from "./tps";

const FR = "https://www.federalregister.gov/documents";
const USCIS = "https://www.uscis.gov";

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
  },
  {
    country: "HT",
    name: "Haiti",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2026-07-27",
    notice: { citation: "90 FR 54733", published: "2025-11-28", url: `${FR}/2025/11/28/2025-21379/termination-of-the-designation-of-haiti-for-temporary-protected-status` },
    uscis: { words: "The Haiti TPS designation is terminated, effective July 27, 2026.", updated: "2026-07-27", url: `${USCIS}/archive/temporary-protected-status-designated-country-haiti` },
  },
  {
    country: "HN",
    name: "Honduras",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2025-09-08",
    notice: { citation: "90 FR 30089", published: "2025-07-08", url: `${FR}/2025/07/08/2025-12621/termination-of-the-designation-of-honduras-for-temporary-protected-status` },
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
      updated: "2026-12-10",
      url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-lebanon`,
    },
  },
  {
    // The notice says August 5 2025 and USCIS's page "TPS Continues Through: Aug. 20, 2025": no day is kept.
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
  },
  {
    country: "NI",
    name: "Nicaragua",
    status: "terminated",
    period: null,
    reregistration: null,
    endsOn: "2025-09-08",
    notice: { citation: "90 FR 30086", published: "2025-07-08", url: `${FR}/2025/07/08/2025-12688/termination-of-the-designation-of-nicaragua-for-temporary-protected-status` },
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
  },
  {
    country: "SD",
    name: "Sudan",
    status: "designated",
    period: { from: "2025-04-20", to: "2026-10-19" },
    reregistration: { opens: "2025-01-17", closes: "2025-03-18" },
    endsOn: null,
    notice: { citation: "90 FR 5944", published: "2025-01-17", url: `${FR}/2025/01/17/2025-00770/extension-of-the-designation-of-sudan-for-temporary-protected-status` },
    uscis: {
      words:
        "An announcement on Sudan’s TPS will be made at the appropriate time. Until such announcement is made, Sudanese individuals present in the U.S. under TPS retain protection including work authorization.",
      updated: "2026-12-01",
      url: `${USCIS}/humanitarian/temporary-protected-status/temporary-protected-status-designated-country-sudan`,
    },
    continues: true,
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
  },
  {
    country: "UA",
    name: "Ukraine",
    status: "designated",
    period: { from: "2025-04-20", to: "2026-10-19" },
    reregistration: { opens: "2025-01-17", closes: "2025-03-18" },
    endsOn: null,
    notice: { citation: "90 FR 5936", published: "2025-01-17", url: `${FR}/2025/01/17/2025-00771/extension-of-the-designation-of-ukraine-for-temporary-protected-status` },
    uscis: {
      words:
        "An announcement on Ukraine’s TPS will be made at the appropriate time. Until such announcement is made, Ukrainian individuals present in the U.S. under TPS retain protection including work authorization.",
      updated: "2026-12-01",
      url: `${USCIS}/humanitarian/temporary-protected-status/TPS-Ukraine`,
    },
    continues: true,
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
  },
];
