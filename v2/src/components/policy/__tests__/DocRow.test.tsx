import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { billNumber } from "@convex/lib/billNumber";
import type { CommentCount } from "@/lib/db/policyComments";
import type { PolicyNotice } from "@/lib/db/policyNotices";
import { BALCA_TYPE, BILL_TYPE, COURT_TYPE, FILING_TYPE, type PolicyFeed } from "@/lib/policyFeed";

import { DocRow } from "../DocRow";
import { commentsLine, dateLine, typeLabel } from "../docText";
import { OflcArchive } from "../OflcArchive";

const base: PolicyNotice = {
  documentNumber: "2026-18631", publicationDate: "2026-09-11", type: "Proposed Rule", title: "Grace periods",
  abstract: null, url: "https://www.federalregister.gov/d/2026-18631", agencies: ["Homeland Security Department"],
  topics: [], effectiveOn: null, commentsCloseOn: "2026-11-10", commentUrl: "https://www.regulations.gov/commenton/x",
  citation: null, action: null, dates: null, correctionOf: null, pdfUrl: null, source: "federal-register",
  status: "published", piFiled: null, signingDate: null, supersededBy: null,
};
const count: CommentCount = {
  documentNumber: "2026-18631", comments: 26697, countedBy: "regulations.gov", changedAt: 1,
  docketUrl: "https://www.regulations.gov/docket/USCIS-2026-0364/comments", commentUrl: null, commentEnd: "2026-11-10",
};

describe("a bill's row", () => {
  const bill: PolicyNotice = {
    ...base, documentNumber: "bill-119-hr-2315", publicationDate: "2025-03-25", type: BILL_TYPE, source: "congress",
    title: "Fairness for High-Skilled Americans Act of 2025", url: "https://www.congress.gov/bill/119th-congress/house-bill/2315",
    agencies: ["House"], commentsCloseOn: null, commentUrl: null, status: null,
    action: "Referred to the Subcommittee on Immigration Integrity, Security, and Enforcement.", dates: "2026-10-22",
  };
  it("names its number, its introduction and its latest action, and links congress.gov", () => {
    const out = renderToStaticMarkup(<DocRow doc={bill} today="2026-10-27" />);
    expect(typeLabel(BILL_TYPE)).toBe("Bill");
    expect(out).toContain(">H.R. 2315<");
    expect(out).toContain("Introduced Mar 25, 2025");
    expect(dateLine(bill, "2026-10-27")).toBe(
      "Latest action Oct 22, 2026: Referred to the Subcommittee on Immigration Integrity, Security, and Enforcement",
    );
    expect(out).toContain(">Read it on congress.gov<");
    // Its `dates` is a day, not a DATES paragraph to quote.
    expect(out).not.toContain("Dates, as published");
  });
  it("prints Congress's numbers the way Congress does, the same as the evening check", () => {
    const fx = JSON.parse(readFileSync(join(process.cwd(), "scripts/fixtures/bill_numbers.json"), "utf8")) as {
      cases: Record<string, string | null>;
    };
    expect(Object.keys(fx.cases).length).toBeGreaterThanOrEqual(5);
    for (const [doc, printed] of Object.entries(fx.cases)) expect(billNumber(doc), doc).toBe(printed);
  });
});

describe("a court filing's row", () => {
  it("is headed by its case name and docket number, so one name on two dockets reads as two cases", () => {
    const row = (citation: string) =>
      renderToStaticMarkup(<DocRow doc={{ ...base, type: FILING_TYPE, title: "Smith v. National Alliance", citation, commentsCloseOn: null }} today="2026-12-24" />);
    const heading = (html: string) => /<h3[^>]*>(.*?)<\/h3>/.exec(html)![1]!.replace(/<[^>]*>/g, "");
    expect(heading(row("No. 26A841"))).toBe("Smith v. National Alliance, No. 26A841");
    // A reporter's citation isn't a docket.
    expect(heading(row("146 S. Ct. 2079"))).toBe("Smith v. National Alliance");
  });
});

describe("the comment count on an open proposal", () => {
  it("is shown while comments are open, with whose count it is", () => {
    const out = renderToStaticMarkup(<DocRow doc={base} today="2026-10-27" comments={count} />);
    expect(out).toContain("26,697 comments posted so far");
    expect(out).toContain("The count is regulations.gov&#x27;s");
    expect(out).toContain(">The posted comments<");
  });
  it("is gone once the window shuts, and says one comment, not one comments", () => {
    expect(renderToStaticMarkup(<DocRow doc={base} today="2026-11-11" comments={count} />)).not.toContain("posted so far");
    expect(commentsLine({ ...count, comments: 1 }, true)).toBe("1 comment posted so far");
    expect(commentsLine(null, true)).toBeNull();
  });
});

describe("a decision's row", () => {
  const court: PolicyNotice = {
    ...base, documentNumber: "cl-11045835", publicationDate: "2026-10-26", type: COURT_TYPE, source: "courtlistener",
    title: "E. v. U.S. Department of State", url: "https://www.courtlistener.com/opinion/11045835/e-v-u-s-department-of-state/",
    agencies: ["District Court, District of Columbia"], citation: "No. 2026-0092", commentsCloseOn: null, commentUrl: null, status: null,
  };
  it("says when it was decided, names the court and the docket, and links CourtListener", () => {
    const out = renderToStaticMarkup(<DocRow doc={court} today="2026-10-27" />);
    expect(typeLabel(COURT_TYPE)).toBe("Court");
    expect(out).toContain("Decided Oct 26, 2026");
    expect(out).toContain("District Court, District of Columbia");
    expect(out).toMatch(/>Docket<\/dt>/);
    expect(out).toContain(">Read the opinion on CourtListener<");
  });
  it("gives BALCA's kind of decision as its line", () => {
    const balca: PolicyNotice = { ...court, documentNumber: "balca-x", type: BALCA_TYPE, source: "balca", action: "En banc decision",
      agencies: ["Board of Alien Labor Certification Appeals"], url: "https://www.dol.gov/agencies/oalj/x" };
    expect(dateLine(balca, "2026-10-27")).toBe("En banc decision");
    expect(renderToStaticMarkup(<DocRow doc={balca} today="2026-10-27" />)).toContain(">See it on OALJ&#x27;s caselist<");
  });
});

describe("a document's own title", () => {
  it("is a <cite>, so its source's punctuation stays its own", () => {
    const out = renderToStaticMarkup(<DocRow doc={{ ...base, title: "Visa Fraud Audit\u2014Targeting Employers" }} today="2026-12-07" />);
    expect(out).toMatch(/<h3[^>]*><cite class="not-italic">Visa Fraud Audit\u2014Targeting Employers<\/cite><\/h3>/);
  });
});

describe("a ruling's passage", () => {
  it("is quoted as the court's words, while another document's abstract stays a paragraph", () => {
    // Arrange: a court opinion's passage carries the court's own punctuation (Dec 8 2026: an em dash held a build)
    const ruling: PolicyNotice = {
      ...base, documentNumber: "cl-1", type: COURT_TYPE, source: "courtlistener", title: "A. v. Noem",
      abstract: "the court’s preliminary injunction — and provisional class certification",
      url: "https://www.courtlistener.com/opinion/1/a-v-noem/", commentsCloseOn: null, commentUrl: null, status: null,
    };
    const notice: PolicyNotice = { ...base, abstract: "This rule changes the grace periods." };
    // Act
    const quoted = renderToStaticMarkup(<DocRow doc={ruling} today="2026-12-08" />);
    const plain = renderToStaticMarkup(<DocRow doc={notice} today="2026-12-08" />);
    // Assert
    expect(quoted).toMatch(/<blockquote[^>]*><p>the court’s preliminary injunction — and provisional class certification<\/p><\/blockquote>/);
    expect(plain).toContain("<p>This rule changes the grace periods.</p>");
    expect(plain).not.toContain("<blockquote");
  });
});

describe("a document our own article explains", () => {
  it("links the explainer first among the row's links, in the site's own words", () => {
    // Arrange
    const release: PolicyNotice = { ...base, documentNumber: "oig-OIG-Press-Release-120426", commentsCloseOn: null, commentUrl: null };
    // Act
    const out = renderToStaticMarkup(<DocRow doc={release} today="2026-12-08" explainer="/blog/dol-h1b-perm-audit" />);
    const plain = renderToStaticMarkup(<DocRow doc={release} today="2026-12-08" />);
    // Assert
    expect(out).toMatch(/<a [^>]*href="\/blog\/dol-h1b-perm-audit"[^>]*>What it means, in plain words<\/a>/);
    expect(plain).not.toContain("What it means, in plain words");
  });

  it("draws the link only for a path on this site, never a scheme or another host", () => {
    // Arrange
    const release: PolicyNotice = { ...base, documentNumber: "oig-OIG-Press-Release-120426", commentsCloseOn: null, commentUrl: null };
    // Act and assert
    for (const bad of ["javascript:alert(1)", "//example.com/x", "https://example.com/x", "/blog/../x", "blog/x"]) {
      expect(renderToStaticMarkup(<DocRow doc={release} today="2026-12-08" explainer={bad} />)).not.toContain("What it means, in plain words");
    }
    expect(renderToStaticMarkup(<DocRow doc={release} today="2026-12-08" explainer="/guides/what-a-perm-audit-means" />)).toContain(
      "What it means, in plain words",
    );
  });
});

describe("the agencies' archive", () => {
  it("passes each newest row its explainer, so the inspector general's release links the article (Dec 8 2026)", () => {
    // Live, Dec 8 2026: the release sits in the agencies' archive, which drew its rows without the explainer.
    // Arrange
    const release: PolicyNotice = {
      ...base, documentNumber: "oig-OIG-Press-Release-120426", publicationDate: "2026-12-04", type: "DOL OIG",
      commentsCloseOn: null, commentUrl: null, source: "oig",
    };
    const feed = { register: [], filed: [], signed: [], announcements: [release], decisions: [], refugee: [] } as unknown as PolicyFeed;
    const explainers = new Map([["oig-OIG-Press-Release-120426", "/blog/dol-h1b-perm-audit"]]);
    // Act
    const out = renderToStaticMarkup(<OflcArchive feed={feed} list="agencies" today="2026-12-08" explainers={explainers} />);
    // Assert
    expect(out).toMatch(/<a [^>]*href="\/blog\/dol-h1b-perm-audit"[^>]*>What it means, in plain words<\/a>/);
  });
});
