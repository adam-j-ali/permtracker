/**
 * What the site calls the two kinds of USCIS receipt number, in one place.
 *
 * An IOE number means the case is in USCIS's electronic system, whatever way it was filed: USCIS writes to people who
 * "did not file your case online but have a receipt number that begins with 'IOE'" (IOE_SOURCE, read December 27 2026).
 * So no page calls these online filings, or says paper filings are missing from a count of them
 * (src/app/__tests__/ioe-never-says-how-filed.test.ts). The code, the stored rows and the API keep "online" as the name
 * of the run of numbers (`BlockSeries`): it's a value people's programs read, and its descriptions say what it holds.
 */
export const IOE_NUMBERS = "IOE numbers";
export const CENTER_NUMBER = "service center number";
export const CENTER_NUMBERS = `${CENTER_NUMBER}s`;

/** The cases a count of IOE numbers holds: "I-485s with IOE numbers". */
export const withIoeNumbers = (cases: string): string => `${cases} with ${IOE_NUMBERS}`;

/** What the letters IOE name, where another receipt's letters name a center. */
export const IOE_SYSTEM = "USCIS's electronic system";

/** Said once on the receipt blocks page and once in the methodology, each beside a link to IOE_SOURCE. */
export const IOE_NOT_HOW_FILED = `An IOE number doesn't show how a case was filed. It means the case is in ${IOE_SYSTEM}, and some cases filed on paper have one too.`;
export const IOE_SOURCE = "https://www.uscis.gov/file-online/how-to-create-a-uscis-online-account";
