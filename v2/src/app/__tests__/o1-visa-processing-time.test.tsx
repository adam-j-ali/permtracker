import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/uscisPosted", () => ({ getPostedReadings: vi.fn() }));
// State's visas, USCIS's evidence requests and the form editions: the page's later sections, empty here.
vi.mock("@/lib/db/nivIssuances", () => ({ nivSummary: vi.fn(async () => null), classMonths: vi.fn(), classesByPost: vi.fn() }));
vi.mock("@/lib/db/uscisRfe", () => ({ getRfeMonths: vi.fn(async () => []) }));
vi.mock("@/lib/db/formEditions", () => ({ getFormEditions: vi.fn(async () => null) }));
vi.mock("@/components/tools/UscisReceiptForm", () => ({ UscisReceiptForm: () => null }));
// Reads the database for the freshness line; not what this file is about.
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => <div data-testid="provenance" /> }));

import { getPostedReadings } from "@/lib/db/uscisPosted";
import type { PostedReading } from "@/lib/postedOffices";
import Page, { metadata } from "../(site)/(public)/o1-visa-processing-time/page";
import REAL from "./o1-visa-processing-time.fixture.json";

/**
 * /o1-visa-processing-time on the real rows: every posting USCIS made for O petitions (Form I-129) since March 2022,
 * at the California and Vermont Service Centers until July 28 2025 and at Service Center Operations from September 5
 * 2025, as the table held them on Dec 9 2026.
 */
async function html() {
  const out = renderToStaticMarkup(await Page());
  const text = out
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
  return { out, text };
}

beforeEach(() => {
  vi.mocked(getPostedReadings).mockReset();
  vi.mocked(getPostedReadings).mockResolvedValue({ newest: REAL.newest, readings: REAL.readings as PostedReading[] });
});

describe("/o1-visa-processing-time", () => {
  it("answers on its first screen: the posted time with its date, then premium processing, in 25 words", async () => {
    const { out, text } = await html();
    expect(vi.mocked(getPostedReadings)).toHaveBeenCalledWith("I-129", "137-O");
    expect(text).toContain("O-1 visa processing time");
    const lead = /data-answer="">([\s\S]*?)<\/p>/.exec(out)![1]!.replace(/<[^>]+>/g, "");
    expect(lead).toBe("USCIS posts 16 months for an O-1 petition, as of November 20, 2026. With premium processing, it acts within 15 business days.");
    expect(lead.split(/\s+/).length).toBeLessThanOrEqual(25);
  });

  it("answers with one posted time, says whether it moved and when USCIS takes a question", async () => {
    const { out, text } = await html();
    expect(text).toContain("16 months or 15 business days with premium");
    expect(text).toContain("Yes, it's slower: 16 months now, against 7 months on September 5, 2025.");
    expect(text).toContain("USCIS finishes 8 in 10 O petitions within this, going by the ones it decided over the past six months.");
    expect(text).toContain("USCIS posted it on November 20, 2026, for Service Center Operations (SCOPS).");
    expect(text).toContain("You can ask USCIS about a petition received before May 4, 2025.");
    // The history is drawn once, in its own section.
    expect(out).toContain('id="history"');
    // The two centers that stopped posting are history, never a figure for now.
    expect(text).not.toMatch(/posted it on [^.]*for (California|Vermont)/);
  });

  it("draws every posting, office by office, and dates when the centers handed O petitions on", async () => {
    const { out, text } = await html();
    expect(text).toContain("Every posting since March 14, 2022");
    expect(text).toContain("Posting now: 16 months on November 20, 2026");
    expect(text).toContain("Last posted a time on July 28, 2025: 10.5 months");
    expect(text).toContain("Last posted a time on July 28, 2025: 8.5 months");
    expect(out.indexOf("Service Center Operations (SCOPS)</p>")).toBeLessThan(out.indexOf("California Service Center</p>"));
    expect([...out.matchAll(/data-tip="[A-Z][a-z]{2} \d{1,2}, \d{4}\n[\d.]+ months posted"/g)]).toHaveLength(115);
    expect(text).toContain(
      "Since its September 5, 2025 posting, USCIS posts one time for O petitions, under Service Center Operations (SCOPS). Until its July 28, 2025 posting, the California Service Center and the Vermont Service Center each posted their own.",
    );
    expect(out).toContain('href="https://github.com/jzebedee/uscis"');
  });

  it("gives premium processing's rule in USCIS's words, with the day USCIS updated its page and the day it was read", async () => {
    const { out, text } = await html();
    expect(text).toContain("“adjudicative action to be taken within 15 business days”");
    expect(text).toContain("which USCIS updated on November 10, 2026. We read it on December 29, 2026.");
    expect(out).toContain('href="https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing" target="_blank" rel="noopener noreferrer"');
  });

  it("leads on to the I-129, the self-petition road and the reader's own receipt", async () => {
    const { out } = await html();
    for (const href of ["/uscis-processing-times/i-129", "/self-petition", "/uscis-case-status", "/visa-wait-times"]) expect(out).toContain(`href="${href}"`);
  });

  it("asks only what the figures answer, the same questions in its FAQ markup", async () => {
    const { out } = await html();
    const ld = [...out.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));
    const faq = ld.find((x) => x["@type"] === "FAQPage");
    expect(faq.mainEntity.map((q: { name: string }) => q.name)).toEqual([
      "How long does an O-1 petition take at USCIS?",
      "How long does O-1 premium processing take?",
      "Is the O-1 processing time going up or down?",
      "When can I ask USCIS about my O-1 petition?",
      "Does each service center post its own O-1 time?",
    ]);
  });

  it("still answers premium processing when no posting can be drawn", async () => {
    vi.mocked(getPostedReadings).mockResolvedValue({ newest: null, readings: [] });
    const { text } = await html();
    expect(text).toContain("How long USCIS takes with an O-1 petition, from its own posted times.");
    expect(text).toContain("15 business days With premium processing, USCIS acts within this.");
    expect(text).not.toContain("Every posting since");
  });

  it("is named and addressed for the search people make", () => {
    expect(metadata.title).toBe("O-1 Visa Processing Time, Regular and Premium");
    expect(metadata.alternates?.canonical).toBe("/o1-visa-processing-time");
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
  });
});
