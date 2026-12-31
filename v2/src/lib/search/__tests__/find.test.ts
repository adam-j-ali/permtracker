import { describe, expect, it, vi } from "vitest";

import { likeMatches } from "@/lib/db/like";
import { unpackCourtPages, type PackedCourtPage } from "../courtPages";
import { salaryAsked } from "../salaryAsked";
import { FIND_TEXT_MAX, findTarget, type FindName, type FindReads } from "../find";

/**
 * Where a line typed into the homepage's one box goes (U1, Dec 2026): a case number or a
 * receipt opens its record, an employer or a law firm its page (a name several fit, the search that offers them), and
 * anything else the full search with its words read as filters. Names are read before filters, so "Texas Instruments"
 * is the employer, never Texas.
 */

const employer = (name: string, slug: string, cases: number): FindName => ({ kind: "employer", name, slug, cases });
const firm = (name: string, slug: string, cases: number): FindName => ({ kind: "attorney", name, slug, cases });

/** Reads that answer from a fixed list of names: each holds the words when its name does. */
function readsOf(names: FindName[], jobs: Record<string, number> = {}): FindReads & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    names: async (text) => {
      asked.push(text);
      return names.filter((n) => likeMatches(n.name, text));
    },
    jobFilings: async (text) => jobs[text.toLowerCase()] ?? 0,
    titlePage: async () => null,
    jobCode: async () => null,
    courtPages: async () => unpackCourtPages(COURTS),
  };
}

/** Two courts of one name (EOIR keeps Annandale under two codes), a court of another, and judges who share a last name. */
const COURTS: PackedCourtPage[] = [
  ["c", "miami-florida", "Miami, Florida", 300_000],
  ["c", "annandale-virginia-ann", "Annandale, Virginia", 11_652],
  ["c", "annandale-virginia-was", "Annandale, Virginia (court code WAS)", 57],
  ["c", "houston-texas", "Houston, Texas", 90_000],
  ["c", "houston-greenspoint-park", "Houston - Greenspoint Park", 60_000],
  ["j", "anna-diao", "Anna Diao", 4_000],
  ["j", "john-austin", "John Austin", 900],
  ["j", "mary-austin", "Mary Austin", 800],
];

const NAMES = [
  employer("MICROSOFT CORPORATION", "microsoft-corporation", 52_000),
  employer("MICROSOFT MOBILE INC", "microsoft-mobile", 40),
  employer("TEXAS INSTRUMENTS INCORPORATED", "texas-instruments", 4_100),
  employer("UNIVERSITY OF TEXAS AT AUSTIN", "university-of-texas-at-austin", 900),
  employer("TEXAS A&M UNIVERSITY", "texas-a-m-university", 800),
  employer("AMAZON.COM SERVICES LLC", "amazon-com-services", 30_000),
  employer("AMAZON WEB SERVICES, INC.", "amazon-web-services", 12_000),
  employer("FRAGOMEN, DEL REY, BERNSEN & LOEWY, LLP", "fragomen-employer", 60),
  firm("FRAGOMEN, DEL REY, BERNSEN & LOEWY, LLP", "fragomen-del-rey-bernsen-loewy", 180_000),
  employer("SOFTWARE ENGINEER LLC", "software-engineer-llc", 3),
  // Shapes read on the live names, Dec 2 2026: a small page named exactly what was typed, beside a far busier one.
  firm("Fragomen", "fragomen", 53),
  firm("Fragomen - San Diego", "fragomen-san-diego", 28),
  employer("Deloitte Consulting LLP", "deloitte-consulting", 1_527),
  employer("Deloitte Tax LLP", "deloitte-tax", 356),
  employer("DELOITTE TOUCHE LLP", "deloitte-touche", 179),
  employer("Deloitte LLP", "deloitte-llp", 12),
];

const master = { master: true };
const go = (line: string, reads: FindReads = readsOf(NAMES), opts = master) => findTarget(line, reads, opts);

describe("findTarget", () => {
  it("opens a DOL case number however it's typed, dashes or none, any case", async () => {
    await expect(go("G-100-26125-868956")).resolves.toEqual({ href: "/perm-case-status?case=G-100-26125-868956", reason: "record" });
    await expect(go(" g10026125868956 ")).resolves.toEqual({ href: "/perm-case-status?case=G-100-26125-868956", reason: "record" });
    await expect(go("P-100-26125-868956")).resolves.toMatchObject({ href: "/perm-case-status?case=P-100-26125-868956" });
    await expect(go("I-200-26118-846661")).resolves.toMatchObject({ href: "/perm-case-status?case=I-200-26118-846661" });
    await expect(go("H-300-26260-241810")).resolves.toMatchObject({ href: "/perm-case-status?case=H-300-26260-241810" });
  });

  it("opens a USCIS receipt's lookup, which shows its block", async () => {
    await expect(go("IOE0000000001")).resolves.toEqual({ href: "/uscis-case-status?receipt=IOE0000000001", reason: "record" });
    await expect(go("ioe-0000000001")).resolves.toMatchObject({ href: "/uscis-case-status?receipt=IOE0000000001" });
  });

  it("sends a number cut short to the page that says what it should look like, never to a name search", async () => {
    const reads = readsOf(NAMES);
    await expect(go("G-100-2612", reads)).resolves.toEqual({ href: "/perm-case-status?case=G-100-2612", reason: "number" });
    expect(reads.asked).toEqual([]);
  });

  it("opens the range page of a receipt cut to 7 to 12 characters, whatever its case, dashes or masked ending", async () => {
    const reads = readsOf(NAMES);
    await expect(go("IOE00000", reads)).resolves.toEqual({ href: "/uscis-receipt-blocks/IOE00000", reason: "number" });
    await expect(go("ioe-0000000", reads)).resolves.toEqual({ href: "/uscis-receipt-blocks/IOE0000000", reason: "number" });
    await expect(go("IOE0000000XXX", reads)).resolves.toEqual({ href: "/uscis-receipt-blocks/IOE0000000", reason: "number" });
    // A receipt with one usual slip goes to the lookup, whose form offers the fixed number; never a PERM case page.
    await expect(go("I0E0000000012", reads)).resolves.toEqual({ href: "/uscis-case-status?receipt=I0E0000000012", reason: "number" });
    await expect(go("IOEO000000012", reads)).resolves.toEqual({ href: "/uscis-case-status?receipt=IOEO000000012", reason: "number" });
    // A whole receipt still opens its own record.
    await expect(go("IOE0000000012", reads)).resolves.toMatchObject({ reason: "record" });
    expect(reads.asked).toEqual([]);
  });

  it("opens an employer's page when the words are its name, its legal ending aside", async () => {
    await expect(go("Microsoft")).resolves.toEqual({ href: "/perm-employers/microsoft-corporation", reason: "name" });
    await expect(go("microsoft corp")).resolves.toMatchObject({ href: "/perm-employers/microsoft-corporation" });
  });

  it("reads Texas Instruments as the employer, never as Texas", async () => {
    await expect(go("Texas Instruments")).resolves.toEqual({ href: "/perm-employers/texas-instruments", reason: "name" });
  });

  it("opens a law firm's page when its name holds nearly every filing of the names with those words", async () => {
    await expect(go("Fragomen")).resolves.toEqual({ href: "/perm-attorneys/fragomen-del-rey-bernsen-loewy", reason: "name" });
  });

  it("passes over a small page named exactly what was typed when a far busier one holds the words", async () => {
    // "Fragomen" is the firm with 180,000 filings, not the 53 filed under the bare word; "Deloitte" is several, not
    // the 12 under "Deloitte LLP".
    await expect(go("Fragomen")).resolves.toMatchObject({ href: "/perm-attorneys/fragomen-del-rey-bernsen-loewy" });
    await expect(go("Deloitte")).resolves.toEqual({ href: "/case-search?q=Deloitte", reason: "search" });
  });

  it("sends a name several employers fit to the search, which lists them to pick from", async () => {
    await expect(go("Amazon")).resolves.toEqual({ href: "/case-search?q=Amazon", reason: "search" });
  });

  it("narrows the search to the employer when the name comes with filters", async () => {
    const got = await go("Texas Instruments 2025 denied");
    expect(got.reason).toBe("name-search");
    const url = new URL(got.href, "https://x.test");
    expect(url.pathname).toBe("/case-search");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      employer: "texas-instruments",
      groups: "denied",
      filed: "2025",
    });
  });

  it("reads anything else as the full search, its state and year as filters", async () => {
    const got = await go("software engineer texas 2025");
    expect(got.reason).toBe("search");
    const url = new URL(got.href, "https://x.test");
    expect(url.pathname).toBe("/case-search");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "software engineer",
      state: "TX",
      filed: "2025",
    });
  });

  it("reads a state on its own as the state, though employers hold its name", async () => {
    await expect(go("texas")).resolves.toEqual({ href: "/case-search?state=TX", reason: "search" });
  });

  it("searches a job title busier than a company of that name", async () => {
    const reads = readsOf(NAMES, { "software engineer": 250_000 });
    await expect(go("Software Engineer", reads)).resolves.toEqual({ href: "/case-search?q=Software+Engineer", reason: "search" });
  });

  // Dec 6 2026: "visa bulletin", "nvc", "self petition" and "i140 processing time" all went to the case search, and
  // "ds-260" opened the case lookup as a number. A line that names one of the site's pages (its name, or a question it
  // answers) now opens that page; names, numbers, states and programs keep their places.
  it("opens the page a line names, before the case search", async () => {
    const page = (href: string) => ({ href, reason: "page" });
    await expect(go("visa bulletin")).resolves.toEqual(page("/visa-bulletin"));
    await expect(go("i140 processing time")).resolves.toEqual(page("/uscis-processing-times/i-140"));
    await expect(go("PERM processing time")).resolves.toEqual(page("/perm-queue#wait"));
    await expect(go("nvc")).resolves.toEqual(page("/nvc-processing-times"));
    await expect(go("receipt block")).resolves.toEqual(page("/uscis-receipt-blocks"));
    await expect(go("self petition")).resolves.toEqual(page("/self-petition"));
    // Since Dec 9 2026 a page is named for the NIW, so the word alone opens it; its first link is /self-petition.
    await expect(go("NIW")).resolves.toEqual(page("/niw-processing-time"));
    await expect(go("niw processing time")).resolves.toEqual(page("/niw-processing-time"));
    await expect(go("green card without an employer")).resolves.toEqual(page("/self-petition"));
  });

  it("reads a form's name as the page about it, never as a number cut short", async () => {
    await expect(go("DS-260")).resolves.toEqual({ href: "/consular-posts#interview", reason: "page" });
  });

  it("keeps a name, a number, a state and a program where they went before", async () => {
    await expect(go("Microsoft")).resolves.toMatchObject({ reason: "name" });
    await expect(go("texas")).resolves.toEqual({ href: "/case-search?state=TX", reason: "search" });
    await expect(go("G-100-2612")).resolves.toMatchObject({ reason: "number" });
    await expect(go("h1b")).resolves.toMatchObject({ reason: "search" });
  });

  it("opens a consulate by its city or its country, and a country's several as their list", async () => {
    const consulate = (href: string) => ({ href, reason: "consulate" });
    const reads = readsOf([...NAMES, employer("MUMBAI GRILL INC", "mumbai-grill-inc", 4)]);
    await expect(go("Mumbai", reads)).resolves.toEqual(consulate("/consular-posts/mumbai"));
    await expect(go("Mongolia", reads)).resolves.toEqual(consulate("/consular-posts/ulaanbaatar"));
    await expect(go("hyderabad consulate", reads)).resolves.toEqual(consulate("/consular-posts/hyderabad"));
    await expect(go("US consulate India", reads)).resolves.toEqual(consulate("/consular-posts?q=India#every-post"));
    await expect(go("India", reads)).resolves.toEqual(consulate("/consular-posts?q=India#every-post"));
    expect(reads.asked).toEqual([]);
  });

  it("opens a country's visa wait page for a temporary visa's wait, and leaves a green card's to the consulates", async () => {
    const reads = readsOf(NAMES);
    await expect(go("india visa wait", reads)).resolves.toEqual({ href: "/visa-wait-times/india", reason: "page" });
    await expect(go("visa wait times mexico", reads)).resolves.toEqual({ href: "/visa-wait-times/mexico", reason: "page" });
    expect((await go("immigrant visa interview wait india", reads))?.href).not.toBe("/visa-wait-times/india");
  });

  it("keeps a US state and a city with a USCIS office from the consulate of the same name", async () => {
    await expect(go("Georgia")).resolves.toEqual({ href: "/case-search?state=GA", reason: "search" });
    await expect(go("San Jose")).resolves.toEqual({ href: "/i485-by-field-office/san-jose-california", reason: "page" });
    await expect(go("Georgia embassy")).resolves.toMatchObject({ href: "/consular-posts/tbilisi" });
  });

  it("leaves a line two pages fit about equally to the search", async () => {
    await expect(go("green card")).resolves.toMatchObject({ reason: "search" });
  });

  it("sends a typo to the search, whose did-you-mean offers the name", async () => {
    await expect(go("Microsfot")).resolves.toEqual({ href: "/case-search?q=Microsfot", reason: "search" });
  });

  it("sends an empty box to the full search, and reads nothing", async () => {
    const reads = readsOf(NAMES);
    await expect(go("", reads)).resolves.toEqual({ href: "/case-search", reason: "empty" });
    await expect(go("   ", reads)).resolves.toEqual({ href: "/case-search", reason: "empty" });
    expect(reads.asked).toEqual([]);
  });

  it("cuts a long line to the search's own cap before anything reads it", async () => {
    const reads = readsOf(NAMES);
    const got = await go("nurse ".repeat(50), reads);
    expect(reads.asked.every((t) => t.length <= FIND_TEXT_MAX)).toBe(true);
    const q = new URL(got.href, "https://x.test").searchParams.get("q") ?? "";
    expect(q.length).toBeGreaterThan(0);
    expect(q.length).toBeLessThanOrEqual(FIND_TEXT_MAX);
  });

  it("searches the words when the names can't be read, never claiming there's no such name", async () => {
    const reads: FindReads = { names: vi.fn().mockRejectedValue(new Error("down")), jobFilings: vi.fn().mockResolvedValue(0), titlePage: vi.fn().mockResolvedValue(null), jobCode: vi.fn().mockResolvedValue(null) };
    await expect(go("Microsoft", reads)).resolves.toEqual({ href: "/case-search?q=Microsoft", reason: "search" });
  });

  it("sends a line holding two or more case numbers to the search as one list, reading no name (Dec 2 2026)", async () => {
    // Arrange
    const reads = readsOf(NAMES);

    // Act
    const got = await go("G-100-26125-868956, i20026100000011\nA-23043-00641", reads);

    // Assert
    expect(got.reason).toBe("batch");
    const url = new URL(got.href, "https://x.test");
    expect(url.pathname).toBe("/case-search");
    expect(Object.fromEntries(url.searchParams)).toEqual({ numbers: "G-100-26125-868956,I-200-26100-000011,A-23043-00641" });
    expect(reads.asked).toEqual([]);
  });

  it("reads a whole pasted list, however far past the words' cap it runs", async () => {
    const twelve = Array.from({ length: 12 }, (_, i) => `G-100-26125-${String(i).padStart(6, "0")}`).join(" ");
    expect(twelve.length).toBeGreaterThan(FIND_TEXT_MAX);
    const got = await go(twelve);
    expect(new URL(got.href, "https://x.test").searchParams.get("numbers")!.split(",")).toHaveLength(12);
  });

  it("carries a list's receipts in the order pasted, then its mistyped numbers, so the search lists the receipts and names what it left out", async () => {
    const got = await go("G-100-26125-868956 IOE0000000002 G-100-2612-86895 G-100-26125-868957");
    expect(new URL(got.href, "https://x.test").searchParams.get("numbers")).toBe(
      "G-100-26125-868956,IOE0000000002,G-100-26125-868957,G-100-2612-86895",
    );
  });

  it("opens one number given twice as that one case, and reads two receipts as a list (Dec 9 2026)", async () => {
    await expect(go("G-100-26125-868956\ng10026125868956")).resolves.toEqual({ href: "/perm-case-status?case=G-100-26125-868956", reason: "record" });
    await expect(go("IOE0000000002 IOE0000000003")).resolves.toEqual({
      href: "/case-search?numbers=IOE0000000002%2CIOE0000000003",
      reason: "batch",
    });
    // One number with words beside it is still read as before.
    await expect(go("G-100-26125-868956 status")).resolves.not.toMatchObject({ reason: "batch" });
  });

  it("writes the earlier search's address while the master search is off", async () => {
    const off = { master: false };
    await expect(go("software engineer texas 2025", readsOf(NAMES), off)).resolves.toEqual({
      href: "/case-search?q=software+engineer+texas+2025",
      reason: "search",
    });
    // A name still opens its page, and a record its record.
    await expect(go("Microsoft", readsOf(NAMES), off)).resolves.toMatchObject({ href: "/perm-employers/microsoft-corporation" });
    await expect(go("Texas Instruments 2025", readsOf(NAMES), off)).resolves.toMatchObject({
      href: "/case-search?q=Texas+Instruments+2025",
    });
    // The earlier search has no list of numbers, so a list goes as its words, as before.
    await expect(go("G-100-26125-868956 G-100-26125-868957", readsOf(NAMES), off)).resolves.not.toMatchObject({ reason: "batch" });
  });

  it("opens a pasted list of employer names as the search of exactly those employers, naming the ones it can't place", async () => {
    await expect(go("Microsoft\nTexas Instruments Incorporated\n1. Amazon Web Services, Inc.")).resolves.toEqual({
      href: "/case-search?employer=microsoft-corporation%2Ctexas-instruments%2Camazon-web-services",
      reason: "names",
    });
    const some = await go("Microsoft; Deloitte; No Such Company LLC");
    expect(some.href).toBe("/case-search?employer=microsoft-corporation&left=Deloitte&left=No+Such+Company+LLC");
    // A law firm is no employer of a list, and a name with commas is one name.
    await expect(go("Fragomen, Del Rey, Bernsen & Loewy, LLP")).resolves.toMatchObject({ reason: "name" });
    // None of it an employer: read as words.
    await expect(go("nobody here; nor here")).resolves.toMatchObject({ reason: "search" });
  });

  it("opens an immigration court or judge named as one, and leaves a bare city or a shared name to the search", async () => {
    const court = (href: string) => ({ href, reason: "court" });
    await expect(go("annandale immigration court")).resolves.toEqual(court("/immigration-courts/annandale-virginia-ann"));
    await expect(go("Miami court")).resolves.toEqual(court("/immigration-courts/miami-florida"));
    await expect(go("immigration judge Diao")).resolves.toEqual(court("/immigration-judges/anna-diao"));
    await expect(go("anna diao")).resolves.toEqual(court("/immigration-judges/anna-diao"));
    for (const line of ["annandale", "houston court", "judge austin", "miami florida", "diao"]) {
      await expect(go(line), line).resolves.not.toMatchObject({ reason: "court" });
    }
  });

  it("still answers when the courts can't be read", async () => {
    const reads = { ...readsOf(NAMES), courtPages: async () => { throw new Error("down"); } };
    await expect(go("annandale immigration court", reads)).resolves.toMatchObject({ reason: expect.stringMatching(/search|page/) });
  });
});

describe("a line asking what is paid on an H-1B", () => {
  // The title is far busier than any employer whose name holds it.
  const reads = (): FindReads => ({ ...readsOf(NAMES, { "software engineer": 1_000_000 }), jobCode: async (title) => (title === "software engineer" ? "15-1252" : null) });

  it("opens the lookup with the employer and job, however they're ordered", async () => {
    for (const line of ["microsoft software engineer h1b salary", "software engineer salary at microsoft", "microsoft h1b salary software engineer"]) {
      await expect(go(line, reads())).resolves.toEqual({ href: "/lca-wages?employer=microsoft-corporation&soc=15-1252", reason: "name" });
    }
  });

  it("opens an employer's list of jobs, a job's figure, or the lookup itself", async () => {
    await expect(go("microsoft h1b salary", reads())).resolves.toEqual({ href: "/perm-employers/microsoft-corporation#h1b-jobs", reason: "name" });
    await expect(go("software engineer h1b salary", reads())).resolves.toEqual({ href: "/lca-wages?soc=15-1252", reason: "page" });
    await expect(go("h1b salary lookup", reads())).resolves.toEqual({ href: "/lca-wages", reason: "page" });
  });
});

describe("a state in a line about H-1B pay", () => {
  const reads = (): FindReads => ({ ...readsOf(NAMES, { "software engineer": 1_000_000 }), jobCode: async (title) => (title === "software engineer" ? "15-1252" : null) });

  it("goes into the address, with a job, an employer or neither", async () => {
    const job = "/lca-wages?soc=15-1252&state=TX";
    await expect(go("software engineer h1b salary texas", reads())).resolves.toMatchObject({ href: job });
    await expect(go("software engineer h1b salary TX", reads())).resolves.toMatchObject({ href: job });
    await expect(go("h1b salary in california", reads())).resolves.toMatchObject({ href: "/lca-wages?state=CA" });
    await expect(go("software engineer salary at microsoft in washington", reads())).resolves.toMatchObject({
      href: "/lca-wages?employer=microsoft-corporation&soc=15-1252&state=WA",
    });
    await expect(go("microsoft h1b salary washington", reads())).resolves.toMatchObject({ href: "/lca-wages?employer=microsoft-corporation&state=WA" });
  });

  it("leaves a state that's part of a name alone", () => {
    for (const line of ["new york life h1b salary", "university of washington h1b salary", "texas instruments h1b salary", "tiffany and co h1b salary"]) {
      expect(salaryAsked(line)?.state, line).toBeNull();
    }
  });

  it("answers no rule or question about H-1B pay", () => {
    for (const line of ["h1b wage requirements", "h1b salary tax", "does h1b salary include bonus", "what is the h1b salary"]) {
      expect(salaryAsked(line), line).toBeNull();
    }
  });
});
