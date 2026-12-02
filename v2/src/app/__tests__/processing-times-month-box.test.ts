import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { embedBySlug } from "@/lib/embeds";

/**
 * The month DOL is deciding, where a reader can act on it. DOL's page stopped printing a filing month on Oct 31
 * 2026, and this page still measures it. A reader found the answer and, 62% of the way down the page, the box that
 * emails them when DOL reaches their own month. Since Dec 2026 the processing times are the PERM board's wait
 * section (/perm-queue#wait): the board carries one email box, under its figures and its filing months, and the wait
 * section keeps a way to it. The answer and its figures can still be pasted into another site.
 */
const times = readFileSync(join(__dirname, "..", "..", "components", "board", "perm", "WaitSection.tsx"), "utf8");
// The board page renders PermBoard (shared with its embed), so its body is read there.
const queue = readFileSync(join(__dirname, "..", "..", "components", "board", "perm", "PermBoard.tsx"), "utf8");

describe("the processing times, the board's wait section", () => {
  it("leads with our own measured wait, then DOL's posted average, then its figures", () => {
    const measured = times.indexOf("{lead.measuredSentence}");
    const dol = times.indexOf("{lead.dolSentence}");
    const box = times.indexOf('data-embed="perm-processing-times"');
    expect(measured).toBeGreaterThan(0);
    expect(dol).toBeGreaterThan(measured);
    expect(box).toBeGreaterThan(dol);
  });

  it("keeps a way to the board's one email box, and carries none of its own", () => {
    expect(times.match(/<QueueAlertForm\b/g)).toBeNull();
    expect(times).toContain('href="#month-alert"');
    expect(queue.match(/<QueueAlertForm\b/g)).toHaveLength(1);
  });

  it("answers which month DOL is on in its FAQ, filled from the day's reading", () => {
    expect(times).toContain('question: "Which month is DOL processing PERM applications from now?"');
    expect(times).toContain(".replace(MONTH_NOW, monthNow)");
    // The rule in the answer is the rule the month is found by (convex/lib/permLine.ts).
    expect(times).toContain("the oldest filing month DOL has decided fewer than half of");
  });

  it("offers the answer as one dated line to copy, kept out of the embed", () => {
    expect(times).toMatch(/<div data-embed-hide[^>]*>\s*<p[^>]*>\s*<span[^>]*>To quote it:<\/span> \{citeLine\}/);
    expect(times).toContain('<CopyButton text={citeLine} label="Copy the line" />');
    expect(times).toContain("PERM Tracker's daily check of DOL's case status, ${longDate(permLine.asOf) ?? permLine.asOf}");
  });

  // A site that keeps its own processing-times page gets the box's code where the answer is: one button copies it,
  // and one link opens its card, with a preview, on the embeds page.
  it("offers the box's own code to paste, kept out of the embed", () => {
    expect(times).toContain('const embedDef = embedBySlug("perm-processing-times");');
    expect(times).toContain("const embedCode = embedDef ? embedSnippet(embedDef, SITE_URL) : null;");
    expect(times).toMatch(/<div data-embed-hide id="on-your-page"[^>]*>\s*<p[^>]*>\s*<span[^>]*>To show it on your own page:<\/span>/);
    expect(times).toContain('<CopyButton text={embedCode} label="Copy the code" />');
    expect(times).toContain('<Link href="/badges#embed-perm-processing-times" className="link">');
  });

  it("gives every embed's card an address of its own on the embeds page", () => {
    const gallery = readFileSync(join(__dirname, "..", "..", "components", "badges", "EmbedGallery.tsx"), "utf8");
    expect(gallery).toContain("<li id={`embed-${e.slug}`} className=\"flex scroll-mt-24 flex-col");
    expect(embedBySlug("perm-processing-times")?.group).not.toBe("lookup");
  });
});

describe("the board has the email box", () => {
  it("under its four figures and its filing months, with the reached months from our own check", () => {
    const figures = queue.indexOf('aria-label="The PERM queue in four figures"');
    const months = queue.indexOf('<section id="months"');
    const alert = queue.indexOf('<section id="month-alert"');
    const next = queue.indexOf('<section className="mt-6 border-2 shadow-hard', figures);
    expect(figures).toBeGreaterThan(0);
    expect(months).toBeGreaterThan(figures);
    expect(alert).toBeGreaterThan(months);
    expect(next).toBeGreaterThan(alert);
    expect(queue).toContain('<QueueAlertForm source="perm-queue" newestMonth={currentMonthUtc()} frontierMonth={line?.month ?? undefined} />');
  });
});

describe("the box another site can paste", () => {
  it("is registered against the board's wait section, which carries its marker once", () => {
    const def = embedBySlug("perm-processing-times");
    expect(def?.href).toBe("/perm-queue#wait");
    expect(times.match(/data-embed="perm-processing-times"/g)).toHaveLength(1);
  });
});
