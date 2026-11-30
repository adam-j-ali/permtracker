/**
 * Who's hiring, read off a job posting.
 *
 * FIRST the page's own structured data: a schema.org JobPosting's
 * `hiringOrganization`, which Greenhouse, Lever, Ashby, Workday, Wellfound and
 * most applicant-tracking pages publish for search engines. It's the site's
 * own statement of the employer, so it wins wherever it exists.
 *
 * THEN, on the listed job sites only, a few selectors per site, kept in the
 * one table below. They will break when a site redesigns. Each has a fixture
 * in __tests__/fixtures; when a site changes, update its fixture first.
 *
 * Nothing here reads anything but the employer's name.
 */

export type SiteId = "linkedin" | "indeed" | "glassdoor" | "handshake" | "wellfound" | "dice";

export interface SiteRule {
  id: SiteId;
  label: string;
  /** Chrome match patterns: the content script runs here, and the manifest's host permissions are these. */
  matches: string[];
  /** Hosts, for reading a URL without a match-pattern parser. A leading "." means any subdomain. */
  hosts: string[];
  /** A job posting on this site. Off it, the selectors aren't read. */
  jobPage: RegExp;
  /** Tried in order; the first that yields a usable name wins. */
  selectors: string[];
  /** Where the posting's own text sits, read only for what it says about sponsorship; never sent anywhere. */
  description: string[];
}

export const SITES: SiteRule[] = [
  {
    id: "linkedin",
    label: "LinkedIn",
    // All of LinkedIn, because it opens a posting from the feed without a page
    // load, which a script limited to /jobs/ would never see. `jobPage` keeps
    // it from reading anything but a posting.
    matches: ["https://www.linkedin.com/*"],
    hosts: ["www.linkedin.com"],
    jobPage: /^\/jobs\//,
    selectors: [
      ".job-details-jobs-unified-top-card__company-name a",
      ".job-details-jobs-unified-top-card__company-name",
      "a.topcard__org-name-link",
      ".topcard__org-name-link",
    ],
    description: [".jobs-description__content", ".jobs-box__html-content", ".show-more-less-html__markup", ".description__text"],
  },
  {
    id: "indeed",
    label: "Indeed",
    matches: ["https://*.indeed.com/*"],
    hosts: [".indeed.com"],
    jobPage: /^\/(viewjob|jobs|q-|cmp\/[^/]+\/jobs|m\/viewjob)/,
    selectors: ['[data-testid="inlineHeader-companyName"]', '[data-company-name="true"]', ".jobsearch-CompanyInfoContainer a"],
    description: ["#jobDescriptionText"],
  },
  {
    id: "glassdoor",
    label: "Glassdoor",
    matches: ["https://www.glassdoor.com/*"],
    hosts: ["www.glassdoor.com"],
    jobPage: /^\/(job-listing|Job)\//,
    selectors: ['[class*="EmployerProfile_employerNameHeading"]', '[data-test="employer-name"]', '[data-test="employerName"]'],
    description: ['[class*="JobDetails_jobDescription"]', '[data-test="jobDescriptionContent"]'],
  },
  {
    id: "handshake",
    label: "Handshake",
    matches: ["https://*.joinhandshake.com/*"],
    hosts: [".joinhandshake.com"],
    jobPage: /\/(jobs|job-search)\b/,
    selectors: ['[data-hook="employer-profile-link"]', 'a[href*="/employers/"]'],
    description: ['[data-hook="job-description"]', '[class*="job-description"]'],
  },
  {
    id: "wellfound",
    label: "Wellfound",
    matches: ["https://wellfound.com/*"],
    hosts: ["wellfound.com"],
    jobPage: /^\/(jobs|company\/[^/]+\/jobs)/,
    selectors: ['a[href^="/company/"] h2', 'a[href^="/company/"]'],
    description: ['[class*="description"]'],
  },
  {
    id: "dice",
    label: "Dice",
    // A posting is its own page (/job-detail/<id>), and it publishes the posting's structured data, which wins.
    matches: ["https://www.dice.com/*"],
    hosts: ["www.dice.com"],
    jobPage: /^\/job-detail\//,
    selectors: ['a[href*="/company-profile/"]'],
    description: ['[class*="jobDescription"]'],
  },
];

export function siteFor(url: URL): SiteRule | null {
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  return (
    SITES.find((s) => s.hosts.some((h) => (h.startsWith(".") ? host.endsWith(h) || host === h.slice(1) : host === h))) ?? null
  );
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** A printed name, tidied; null when it can't be an employer's name. */
export function cleanName(raw: string | null | undefined): string | null {
  if (typeof raw !== "string" || raw.length > 600) return null;
  let s = raw
    .replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi, (whole, body: string) => {
      if (body[0] === "#") {
        const n = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
      }
      return ENTITIES[body.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, " ")
    .trim();
  // "Acme Corp · 3 days ago": the name is the part before the separator.
  s = s.split(/\s[·•|]\s/)[0]!.trim();
  // An image's alt text ("Deloitte Logo") sometimes stands in for the name.
  s = s.replace(/\s+logo$/i, "").trim();
  return s.length >= 2 && s.length <= 120 ? s : null;
}

function isJobPosting(node: Record<string, unknown>): boolean {
  const t = node["@type"];
  return t === "JobPosting" || (Array.isArray(t) && t.includes("JobPosting"));
}

function hiringName(node: Record<string, unknown>): string | null {
  const org = node.hiringOrganization;
  if (typeof org === "string") return cleanName(org);
  if (org && typeof org === "object" && !Array.isArray(org)) {
    return cleanName((org as Record<string, unknown>).name as string | undefined);
  }
  if (Array.isArray(org) && org[0]) return hiringName({ hiringOrganization: org[0] });
  return null;
}

/** The first JobPosting's employer in the page's JSON-LD, or null. */
export function employerFromJsonLd(doc: Document): string | null {
  return jobPostingFromJsonLd(doc)?.name ?? null;
}

/** HTML in a JSON-LD description, as plain words. */
function plainText(html: string): string {
  return html
    .replace(/<(br|\/p|\/li|\/div|\/h\d)\b[^>]*>/gi, ". ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first JobPosting in the page's JSON-LD that names its employer: the name, and its description as plain text. */
export function jobPostingFromJsonLd(doc: Document): { name: string; description: string | null } | null {
  for (const script of Array.from(doc.querySelectorAll('script[type="application/ld+json"]'))) {
    const text = script.textContent ?? "";
    if (text.length > 500_000) continue;
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      continue;
    }
    const queue: unknown[] = [data];
    for (let seen = 0; queue.length > 0 && seen < 500; seen++) {
      const node = queue.shift();
      if (Array.isArray(node)) {
        queue.push(...node);
        continue;
      }
      if (!node || typeof node !== "object") continue;
      const obj = node as Record<string, unknown>;
      if (isJobPosting(obj)) {
        const name = hiringName(obj);
        if (name) {
          const d = obj.description;
          return { name, description: typeof d === "string" && d.length < 200_000 ? plainText(d) : null };
        }
      }
      if (Array.isArray(obj["@graph"])) queue.push(...(obj["@graph"] as unknown[]));
    }
  }
  return null;
}

export interface Extracted {
  name: string;
  source: "json-ld" | SiteId;
  /** What the posting's own words say about sponsorship, when they say anything. */
  sponsorship: SponsorshipSays | null;
}

/** The employer of the posting on this page, or null when there isn't one to read. */
export function extractEmployer(doc: Document, url: URL): Extracted | null {
  const site = siteFor(url);
  const onPosting = !!site && site.jobPage.test(url.pathname);
  const fromSite = () => {
    if (!site || !onPosting) return null;
    for (const selector of site.description) {
      const text = doc.querySelector(selector)?.textContent;
      if (text && text.trim().length > 40) return text;
    }
    return null;
  };
  const fromData = jobPostingFromJsonLd(doc);
  if (fromData) {
    return { name: fromData.name, source: "json-ld", sponsorship: sponsorshipSays(fromData.description ?? fromSite() ?? "") };
  }
  if (!site || !onPosting) return null;
  for (const selector of site.selectors) {
    for (const el of Array.from(doc.querySelectorAll(selector))) {
      const name = cleanName(el.textContent);
      if (name) return { name, source: site.id, sponsorship: sponsorshipSays(fromSite() ?? "") };
    }
  }
  return null;
}

export interface SponsorshipSays {
  /** "no": it says it won't sponsor; "citizens": it asks for U.S. citizens only; "yes": it says it sponsors. */
  says: "no" | "citizens" | "yes";
  /** The posting's own sentence, so the reader judges it. */
  quote: string;
}

/** The longest quote shown. */
const QUOTE_MAX = 180;

const NO_SPONSOR = [
  /\b(?:no|not|without|unable to|cannot|can ?not|will not|won't|does not|doesn't|do not|don't|are not able to|is not able to|not able to|isn't able to)\b[^.!?;]{0,50}\b(?:visa )?sponsor(?:ship|ing)?\b/i,
  /\bsponsorship\b[^.!?;]{0,30}\b(?:is |are )?(?:not (?:available|offered|provided|possible)|unavailable)\b/i,
];
const CITIZENS = /\b(?:U\.?S\.? citizens? only|must be (?:a )?U\.?S\.? citizens?|U\.?S\.? citizenship (?:is )?required|requires? U\.?S\.? citizenship)\b/i;
const YES_SPONSOR =
  /\b(?:visa sponsorship (?:is )?(?:available|offered|provided)|will sponsor|H-?1B sponsorship (?:is )?(?:available|offered|provided)|sponsorship (?:is )?available|we (?:can |do )?sponsor)\b/i;
/** "Not only do we sponsor": a "not" that doesn't negate. */
const NOT_ONLY = /\bnot only\b/i;

/** The sentence around a match, trimmed to a quote. */
function sentenceAround(text: string, index: number, length: number): string {
  const start = Math.max(text.lastIndexOf(".", index), text.lastIndexOf("!", index), text.lastIndexOf("?", index), text.lastIndexOf("\n", index)) + 1;
  const ends = [".", "!", "?", "\n"].map((c) => text.indexOf(c, index + length)).filter((i) => i >= 0);
  const end = ends.length > 0 ? Math.min(...ends) + 1 : text.length;
  const s = text.slice(start, end).replace(/\s+/g, " ").trim();
  return s.length > QUOTE_MAX ? `${s.slice(0, QUOTE_MAX - 1).trimEnd()}…` : s;
}

/**
 * What a posting's own words say about visa sponsorship, read on this page and never sent anywhere. A "won't
 * sponsor" or "U.S. citizens only" line wins over a "we sponsor" one; the quote is shown so the reader can tell a
 * misread.
 */
export function sponsorshipSays(text: string): SponsorshipSays | null {
  const t = text.length > 200_000 ? text.slice(0, 200_000) : text;
  for (const re of NO_SPONSOR) {
    const m = re.exec(t);
    if (m && !NOT_ONLY.test(m[0])) return { says: "no", quote: sentenceAround(t, m.index, m[0].length) };
  }
  const c = CITIZENS.exec(t);
  if (c) return { says: "citizens", quote: sentenceAround(t, c.index, c[0].length) };
  const y = YES_SPONSOR.exec(t);
  if (y) return { says: "yes", quote: sentenceAround(t, y.index, y[0].length) };
  return null;
}
