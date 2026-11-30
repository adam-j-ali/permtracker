import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { SITES, cleanName, employerFromJsonLd, extractEmployer, isGoogleSearch, siteFor, sponsorshipSays } from "../src/extract";

// One fixture per job site, written from each site's public markup. The
// selectors WILL break when a site redesigns; when one does, its fixture
// here is the thing to update first, then the selector.

function page(file: string): Document {
  const html = readFileSync(join(__dirname, "fixtures", file), "utf8");
  return new DOMParser().parseFromString(html, "text/html");
}

describe("employer on each job site", () => {
  it.each([
    ["linkedin-guest.html", "https://www.linkedin.com/jobs/view/4012345678", "Google", "linkedin"],
    ["linkedin-signed-in.html", "https://www.linkedin.com/jobs/search/?currentJobId=4012345678", "Stripe", "linkedin"],
    ["indeed.html", "https://www.indeed.com/viewjob?jk=abc123", "Mayo Clinic", "indeed"],
    ["glassdoor.html", "https://www.glassdoor.com/job-listing/senior-consultant-deloitte-JV_IC1128808.htm", "Deloitte", "glassdoor"],
    ["handshake.html", "https://app.joinhandshake.com/stu/jobs/98765", "Bank of America", "handshake"],
    ["wellfound.html", "https://wellfound.com/jobs/3012345-backend-engineer", "Notion Labs & Co", "json-ld"],
    ["dice.html", "https://www.dice.com/job-detail/e2795202-129c-49a8-b677-9e8280c2705c", "Example Federal Systems", "json-ld"],
  ])("%s", (file, url, name, source) => {
    expect(extractEmployer(page(file), new URL(url))).toMatchObject({ name, source });
  });

  it("finds Dice's employer by its profile link when the structured data is missing", () => {
    const doc = page("dice.html");
    doc.querySelector('script[type="application/ld+json"]')?.remove();
    expect(extractEmployer(doc, new URL("https://www.dice.com/job-detail/1"))).toMatchObject({ name: "Example Federal Systems", source: "dice" });
    expect(extractEmployer(doc, new URL("https://www.dice.com/jobs?q=x"))).toBeNull();
  });

  it("reads what the posting's own words say about sponsorship, from its structured data", () => {
    expect(extractEmployer(page("dice.html"), new URL("https://www.dice.com/job-detail/1"))?.sponsorship).toEqual({
      says: "no",
      quote: "We are unable to sponsor visas for this position.",
    });
  });

  it("reads JSON-LD first, even on a listed site", () => {
    // Wellfound has a selector too; the structured data wins because it's the
    // site's own statement of who's hiring.
    expect(extractEmployer(page("wellfound.html"), new URL("https://wellfound.com/jobs/1"))?.source).toBe("json-ld");
  });
});

describe("any page with a JobPosting, on a click", () => {
  it("reads hiringOrganization from @graph, given as a plain string, past a broken block", () => {
    expect(employerFromJsonLd(page("greenhouse-jsonld.html"))).toBe("Datadog, Inc.");
  });

  it("finds nothing on a page with no JobPosting", () => {
    expect(employerFromJsonLd(page("no-posting.html"))).toBeNull();
    expect(extractEmployer(page("no-posting.html"), new URL("https://example.com/post"))).toBeNull();
  });

  it("on an unlisted site uses the structured data and nothing else", () => {
    expect(extractEmployer(page("greenhouse-jsonld.html"), new URL("https://boards.greenhouse.io/datadog/jobs/1"))).toEqual({
      name: "Datadog, Inc.",
      source: "json-ld",
      sponsorship: null,
    });
    // Glassdoor's markup on a site we don't list is just markup.
    expect(extractEmployer(page("glassdoor.html"), new URL("https://example.com/copy"))).toBeNull();
  });
});

describe("Google's jobs panel, read only on a click", () => {
  const DOC_INTEL = "SW50ZWxIYXJkd2FyZQAAAA%3D%3D";
  const open = (docid = DOC_INTEL) =>
    new URL(`https://www.google.com/search?q=hardware+engineer&udm=8#vhid=vt%3D20/docid%3D${docid}&vssid=jobs-detail-viewer`);
  const pane = (doc: Document, title: string) => doc.querySelector<HTMLElement>(`[aria-label="Job details for ${title}"]`)!;

  it("reads the open listing's employer from the line under its title, and what its description says about sponsorship", () => {
    expect(extractEmployer(page("google-jobs.html"), open())).toEqual({
      name: "Intel Corporation",
      source: "google",
      sponsorship: { says: "no", quote: "Visa sponsorship is not available for this position." },
    });
  });

  it("finds the open listing with no listing named in the address, past a hidden neighbour", () => {
    const url = new URL("https://www.google.com/search?q=hardware+engineer&udm=8");
    expect(extractEmployer(page("google-jobs.html"), url)?.name).toBe("Intel Corporation");
  });

  it("takes the listing the address names when two panes are shown", () => {
    const doc = page("google-jobs.html");
    const neighbour = pane(doc, "Firmware Engineer");
    neighbour.dataset.isPreview = "false";
    neighbour.removeAttribute("style");
    expect(extractEmployer(doc, open())?.name).toBe("Intel Corporation");
    expect(extractEmployer(doc, open("QkRvYmxkcGFyYWRlAAAAAA%3D%3D"))?.name).toBe("Example Robotics Inc");
  });

  it("still reads the line under the title when Google renames its classes", () => {
    const doc = page("google-jobs.html");
    for (const el of Array.from(doc.querySelectorAll("[class]"))) el.removeAttribute("class");
    expect(extractEmployer(doc, open())?.name).toBe("Intel Corporation");
  });

  it("falls back to the pane's top bar, then the open listing's card, and skips a date where a name should be", () => {
    const doc = page("google-jobs.html");
    pane(doc, "Hardware Validation Engineer").querySelector(".aW97bd")!.remove();
    expect(extractEmployer(doc, open())?.name).toBe("Intel Corporation");
    pane(doc, "Hardware Validation Engineer").querySelector(".knLYHc")!.textContent = "3 days ago";
    expect(extractEmployer(doc, open())?.name).toBe("Intel Corporation");
    doc.querySelector('[data-vhid$="SW50ZWxIYXJkd2FyZQAAAA=="] .a3jPc')!.textContent = "";
    expect(extractEmployer(doc, open())).toBeNull();
  });

  it("finds nothing when no listing is open, and on an ordinary search", () => {
    const doc = page("google-jobs.html");
    pane(doc, "Hardware Validation Engineer").remove();
    expect(extractEmployer(doc, new URL("https://www.google.com/search?q=hardware+engineer&udm=8"))).toBeNull();
    const web = new DOMParser().parseFromString("<p>Ten blue links</p>", "text/html");
    expect(extractEmployer(web, new URL("https://www.google.com/search?q=intel"))).toBeNull();
  });

  it("reads the older jobs layout's open listing", () => {
    const doc = new DOMParser().parseFromString(
      '<div id="tl_ditc"><div class="pE8vnd avtvi"><h2 class="KLsYvd">Data Analyst</h2><div class="nJlQNd sMzDkb">Mayo Clinic</div><div class="sMzDkb">Rochester, MN</div></div></div>',
      "text/html",
    );
    expect(extractEmployer(doc, new URL("https://www.google.com/search?q=analyst&ibp=htl;jobs#htivrt=jobs"))?.name).toBe("Mayo Clinic");
  });

  it("knows Google by its own hosts only, and its search page only", () => {
    expect(isGoogleSearch(new URL("https://www.google.com/search?q=x&udm=8"))).toBe(true);
    expect(isGoogleSearch(new URL("https://www.google.co.uk/search?q=x&udm=8"))).toBe(true);
    expect(isGoogleSearch(new URL("https://www.google.com.au/search?q=x"))).toBe(true);
    expect(isGoogleSearch(new URL("https://www.google.com.evil.example/search?q=x"))).toBe(false);
    expect(isGoogleSearch(new URL("https://notgoogle.com/search?q=x"))).toBe(false);
    expect(isGoogleSearch(new URL("https://www.google.com/maps"))).toBe(false);
    expect(isGoogleSearch(new URL("http://www.google.com/search?q=x"))).toBe(false);
    // Google is read on a click only: it's never one of the listed sites the content script runs on.
    expect(siteFor(new URL("https://www.google.com/search?q=x&udm=8"))).toBeNull();
    expect(JSON.stringify(SITES)).not.toMatch(/google/i);
  });
});

describe("site rules", () => {
  it("knows each listed site by host", () => {
    expect(siteFor(new URL("https://uk.indeed.com/viewjob?jk=1"))?.id).toBe("indeed");
    expect(siteFor(new URL("https://www.linkedin.com/feed/"))?.id).toBe("linkedin");
    expect(siteFor(new URL("https://notlinkedin.com/jobs/view/1"))).toBeNull();
    expect(siteFor(new URL("https://www.linkedin.com.evil.example/jobs/view/1"))).toBeNull();
  });

  it("reads a listed site's selectors only on its job pages", () => {
    // LinkedIn's company name also appears on its feed; that's not a posting.
    expect(extractEmployer(page("linkedin-guest.html"), new URL("https://www.linkedin.com/feed/"))).toBeNull();
  });

  it("has a fixture for every site", () => {
    const files = ["linkedin", "indeed", "glassdoor", "handshake", "wellfound", "dice"];
    expect(SITES.map((s) => s.id).sort()).toEqual([...files].sort());
  });
});

describe("cleanName", () => {
  it.each([
    ["  Google \n ", "Google"],
    ["Deloitte Logo", "Deloitte"],
    ["JPMorgan Chase &amp; Co.", "JPMorgan Chase & Co."],
    ["Acme Corp · 3 days ago", "Acme Corp"],
  ])("%j -> %j", (raw, want) => {
    expect(cleanName(raw)).toBe(want);
  });

  it.each([[""], ["A"], ["x".repeat(200)]])("refuses %j", (raw) => {
    expect(cleanName(raw)).toBeNull();
  });
});

describe("sponsorshipSays", () => {
  it.each([
    ["This role is not eligible for visa sponsorship.", "no"],
    ["We do not sponsor H-1B visas at this time.", "no"],
    ["Candidates must be able to work without sponsorship now or in the future.", "no"],
    ["Sponsorship is not available for this role.", "no"],
    ["This position requires U.S. citizenship due to a federal contract.", "citizens"],
    ["U.S. citizens only.", "citizens"],
    ["Visa sponsorship is available for the right candidate.", "yes"],
    ["Not only do we sponsor visas, we also cover relocation.", "yes"],
  ])("%s", (text, says) => {
    expect(sponsorshipSays(`About us. ${text} Apply today.`)?.says).toBe(says);
  });

  it("quotes the sentence and nothing around it, and says nothing when the posting says nothing", () => {
    expect(sponsorshipSays("Great team. We cannot provide sponsorship. Benefits include dental.")?.quote).toBe("We cannot provide sponsorship.");
    expect(sponsorshipSays("We build rockets. Benefits include dental.")).toBeNull();
  });

  it("lets a won't-sponsor line win over a we-sponsor line", () => {
    expect(sponsorshipSays("Sponsorship is available for engineers. Interns: we will not sponsor.")?.says).toBe("no");
  });
});
