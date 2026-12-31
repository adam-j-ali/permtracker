import { trailNamesPage } from "@/lib/breadcrumbs";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/uscisPosted", () => ({ getPostedReadings: vi.fn() }));
vi.mock("@/lib/db/reportedSummary", () => ({
  stepHeld: async () => undefined,
  placeHeld: async () => undefined,
  howSoonHeld: async () => undefined,
  getReportedSummary: vi.fn(),
  getWorkDetailOutcomes: vi.fn(async () => null),
}));
// Reads the database for the freshness line; not what this file is about.
vi.mock("@/components/updates/UpdatesHere", () => ({ UpdatesHere: () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => <div data-testid="provenance" /> }));
// The timeline form is its own component, tested on its own.
vi.mock("@/components/community/ShareTimelineOnTap", () => ({ ShareTimelineOnTap: () => <div data-testid="share" /> }));

import { getReportedSummary } from "@/lib/db/reportedSummary";
import { getPostedReadings } from "@/lib/db/uscisPosted";
import type { PostedReading } from "@/lib/postedOffices";
import type { ReportedSummary } from "@/lib/reportedSummary";
import Page, { metadata } from "../(site)/(public)/niw-processing-time/page";
import REAL from "./niw-processing-time.fixture.json";

/**
 * /niw-processing-time on the real rows: every posting USCIS made for I-140 petitions asking for a national interest
 * waiver since March 2022, at the Nebraska and Texas Service Centers until July 28 2025 and at Service Center
 * Operations from September 5 2025, and the two NIW steps of the reported cases' summary, as both held them on Dec 9
 * 2026.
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
  vi.mocked(getReportedSummary).mockReset();
  vi.mocked(getReportedSummary).mockResolvedValue(REAL.summary as unknown as ReportedSummary);
});

describe("/niw-processing-time", () => {
  it("answers on its first screen: the posted time with its date, then premium processing, in 25 words", async () => {
    const { out, text } = await html();
    expect(vi.mocked(getPostedReadings)).toHaveBeenCalledWith("I-140", "136A-NIW");
    expect(out).toMatch(/<h1[^>]*>[\s\S]*NIW processing time[\s\S]*<\/h1>/);
    expect(text).toContain("NIW processing time");
    const lead = /data-answer="">([\s\S]*?)<\/p>/.exec(out)![1]!.replace(/<[^>]+>/g, "");
    expect(lead).toBe("USCIS posts 32 months for an NIW petition, as of November 20, 2026. With premium processing, it acts within 45 business days.");
    expect(lead.split(/\s+/).length).toBeLessThanOrEqual(25);
  });

  it("answers with the posted time beside premium processing's, then its history and the inquiry date", async () => {
    const { out, text } = await html();
    expect(text).toContain("32 months or 45 business days with premium");
    expect(text).toContain("Yes, it's slower: 32 months now, against 17.5 months on September 5, 2025.");
    expect(text).toContain("USCIS finishes 8 in 10 NIW petitions within this, going by the ones it decided over the past six months.");
    expect(text).toContain("USCIS posted it on November 20, 2026, for Service Center Operations (SCOPS).");
    expect(text).toContain("updated November 10, 2026.");
    expect(text).toContain("You can ask USCIS about a petition received before December 15, 2023.");
    // The history is drawn once, in its own section.
    expect(out).toContain('id="history"');
    expect(text).not.toMatch(/posted it on [^.]*for (Nebraska|Texas)/);
  });

  it("sets people's reports beside USCIS's figure, labelled as theirs, with their count and window", async () => {
    const { out, text } = await html();
    expect(text).toContain("People's reports, without premium 180 days");
    expect(text).toContain("typical time over 11 approved in the last 12 months");
    expect(text).toContain("People's reports, with premium 63 days");
    expect(text).toContain("37 days faster");
    expect(text).toContain("typical time over 43 approved in the last 6 months, against the 6 months before");
    // The official figures and the reported ones say which kind each is.
    expect([...out.matchAll(/data-source-kind="official"/g)]).toHaveLength(1);
    expect([...out.matchAll(/data-source-kind="community"/g)].length).toBeGreaterThanOrEqual(2);
    // The next card after USCIS's answer, ahead of the history.
    expect(text.indexOf("People's reports, without premium")).toBeGreaterThan(text.indexOf("USCIS posted it on"));
    expect(text.indexOf("People's reports, without premium")).toBeLessThan(text.indexOf("Every posting since"));
  });

  it("draws every posting, office by office, and dates when the centers handed NIW petitions on", async () => {
    const { out, text } = await html();
    expect(text).toContain("Every posting since March 14, 2022");
    expect(text).toContain("Posting now: 32 months on November 20, 2026");
    expect(text).toContain("Last posted a time on July 28, 2025: 18 months");
    expect(text).toContain("Last posted a time on July 28, 2025: 14 months");
    expect([...out.matchAll(/data-tip="[A-Z][a-z]{2} \d{1,2}, \d{4}\n[\d.]+ months posted"/g)]).toHaveLength(115);
    expect(text).toContain(
      "Since its September 5, 2025 posting, USCIS posts one time for NIW petitions, under Service Center Operations (SCOPS). Until its July 28, 2025 posting, the Nebraska Service Center and the Texas Service Center each posted their own.",
    );
  });

  it("draws what people reported, each step's spread, with a way to add their own", async () => {
    const { out, text } = await html();
    expect(out).toContain('id="reported"');
    expect(text).toContain("What people reported about their own NIW petitions");
    expect(text).toMatch(/From NIW cases people posted or shared/);
    expect(text).toContain("Self-reported, beside USCIS's own figures, never in place of them.");
    expect(out).toContain('href="/green-card-timelines"');
    expect(out).toContain('data-testid="share"');
  });

  it("gives premium processing's rule in USCIS's words, with the day USCIS updated its page and the day it was read", async () => {
    const { out, text } = await html();
    expect(text).toContain(
      "USCIS's premium processing page lists Form I-140 petitions for an EB-2 national interest waiver (E21 NIW), with “adjudicative action to be taken within 45 business days”.",
    );
    expect(text).toContain("A new 45 business days starts when USCIS receives your answer.");
    expect(text).toContain("which USCIS updated on November 10, 2026. We read it on December 29, 2026.");
    expect(out).toContain('href="https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing" target="_blank" rel="noopener noreferrer"');
  });

  it("says what the posted time means, and that an approved NIW waits for the EB-2 line", async () => {
    const { out, text } = await html();
    expect(text).toContain("the time within which USCIS finished 80% of the NIW petitions it decided over the past six months");
    expect(text).toMatch(/Decided within 32 months\s+8 in 10/);
    expect(text).toMatch(/Took longer\s+2 in 10/);
    expect(text).toContain("USCIS posted it on November 20, 2026.");
    expect(text).toContain("While it's rising, as it has since the September 5, 2025 posting, a petition filed today can take longer.");
    expect(text).toMatch(/An approved NIW petition isn't the green card/);
    expect(out).toContain('href="/visa-bulletin"');
  });

  it("leads on to the self-petition page, the I-140, the queue and the reader's own receipt", async () => {
    const { out } = await html();
    for (const href of ["/self-petition", "/uscis-processing-times/i-140", "/uscis-case-status", "/uscis-processing-times/i-140#queue", "/tools/uscis-case-inquiry?form=I-140"]) {
      expect(out).toContain(`href="${href}"`);
    }
  });

  it("asks only what the figures answer, the same questions in its FAQ markup", async () => {
    const { out } = await html();
    const ld = [...out.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]!));
    const faq = ld.find((x) => x["@type"] === "FAQPage");
    expect(faq.mainEntity.map((q: { name: string }) => q.name)).toEqual([
      "How long does an NIW take at USCIS?",
      "How long do people say their NIW took?",
      "How long does NIW premium processing take?",
      "Is the NIW processing time going up or down?",
      "When can I ask USCIS about my NIW petition?",
      "Does each service center post its own NIW time?",
    ]);
    // The breadcrumb bar names this page itself, so it writes the BreadcrumbList and the page writes none.
    expect(ld.some((x) => x["@type"] === "BreadcrumbList")).toBe(false);
    expect(trailNamesPage("/niw-processing-time")).toBe(true);
  });

  it("stands without people's reports when they can't be read, and keeps USCIS's figures", async () => {
    vi.mocked(getReportedSummary).mockRejectedValue(new Error("summary down"));
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { out, text } = await html();
    warn.mockRestore();
    expect(text).toContain("USCIS posts 32 months for an NIW petition");
    expect(text).not.toContain("People's reports");
    expect(out).not.toContain('id="reported"');
  });

  it("still answers premium processing when no posting can be drawn", async () => {
    vi.mocked(getPostedReadings).mockResolvedValue({ newest: null, readings: [] });
    const { text } = await html();
    expect(text).toContain("How long USCIS takes with an NIW petition, from its own posted times.");
    expect(text).toContain("With premium processing 45 business days");
    expect(text).not.toContain("Every posting since");
  });

  it("is named and addressed for the search people make", () => {
    expect(metadata.title).toBe("NIW Processing Time, Regular and Premium");
    expect(metadata.alternates?.canonical).toBe("/niw-processing-time");
    expect(String(metadata.description).length).toBeLessThanOrEqual(160);
  });
});
