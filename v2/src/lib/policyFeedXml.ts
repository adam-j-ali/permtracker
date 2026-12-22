/**
 * /policy-changes as feeds a reader can follow: RSS 2.0 (/policy-changes/feed.xml) and Atom (/policy-changes/atom.xml).
 * The same documents the page and its search list (policySearchItems' order: on public inspection, signed, the
 * Register, the agencies' announcements, bills, court and BALCA decisions, refugee and asylum rulings), newest first,
 * the newest POLICY_FEED_ITEMS. Each entry links the document at its source, as the page does, and carries the
 * source's own abstract, never a summary of ours.
 *
 * Pure: the routes pass the notices and the time; the tests pass fixtures.
 */
import { typeLabel } from "@/components/policy/docText";
import type { PolicyNotice } from "@/lib/db/policyNotices";
import type { PolicyFeed } from "@/lib/policyFeed";
import { escapeXml } from "@/lib/xml";

export const POLICY_FEED_ITEMS = 50;
export const POLICY_PAGE = "/policy-changes";
export const POLICY_RSS = "/policy-changes/feed.xml";
export const POLICY_ATOM = "/policy-changes/atom.xml";

const FEED_TITLE = "PERM Tracker: immigration policy changes";
const FEED_SUBTITLE =
  "Rules, notices, presidential actions, bills, court decisions and agency announcements on PERM, work visas, green cards, asylum, TPS and citizenship, read from each source.";

export interface PolicyFeedEntry {
  id: string;
  /** YYYY-MM-DD: the day the source published it. */
  date: string;
  kind: string;
  title: string;
  url: string;
  summary: string | null;
  agencies: string[];
}

/** The feed's entries, newest first, each document once. */
export function policyFeedEntries(feed: PolicyFeed, limit: number = POLICY_FEED_ITEMS): PolicyFeedEntry[] {
  const seen = new Set<string>();
  const all: PolicyNotice[] = [
    ...feed.filed,
    ...feed.signed,
    ...feed.register,
    ...feed.announcements,
    ...feed.bills,
    ...feed.decisions,
    ...feed.refugee,
  ];
  return all
    .filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n.publicationDate) && !seen.has(n.documentNumber) && seen.add(n.documentNumber))
    .sort((a, b) => b.publicationDate.localeCompare(a.publicationDate) || b.documentNumber.localeCompare(a.documentNumber))
    .slice(0, limit)
    .map((n) => ({
      id: n.documentNumber,
      date: n.publicationDate,
      kind: typeLabel(n.type),
      title: n.title,
      url: n.url,
      summary: n.abstract,
      agencies: n.agencies,
    }));
}

/** A day as an instant: noon UTC, so the day reads the same in every US time zone. */
const instant = (day: string) => new Date(`${day}T12:00:00Z`);

/** Each entry's lasting id: the document's own number, never a page address that could move. */
const entryId = (site: string, id: string) => `tag:${new URL(site).host},2026:policy-changes/${encodeURIComponent(id)}`;

function description(e: PolicyFeedEntry): string {
  const by = e.agencies.length > 0 ? `${e.kind}, ${e.agencies.join(", ")}.` : `${e.kind}.`;
  return e.summary ? `${by} ${e.summary}` : by;
}

export function policyRss(entries: readonly PolicyFeedEntry[], site: string, builtAt: Date): string {
  const items = entries.map(
    (e) => `    <item>
      <title>${escapeXml(e.title)}</title>
      <link>${escapeXml(e.url)}</link>
      <description>${escapeXml(description(e))}</description>
      <pubDate>${instant(e.date).toUTCString()}</pubDate>
      <guid isPermaLink="false">${escapeXml(entryId(site, e.id))}</guid>
      <category>${escapeXml(e.kind)}</category>
    </item>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(FEED_TITLE)}</title>
    <link>${site}${POLICY_PAGE}</link>
    <description>${escapeXml(FEED_SUBTITLE)}</description>
    <language>en-us</language>
    <lastBuildDate>${builtAt.toUTCString()}</lastBuildDate>
    <atom:link href="${site}${POLICY_RSS}" rel="self" type="application/rss+xml" />
${items.join("\n")}
  </channel>
</rss>`;
}

export function policyAtom(entries: readonly PolicyFeedEntry[], site: string, builtAt: Date): string {
  const updated = entries[0] ? instant(entries[0].date).toISOString() : builtAt.toISOString();
  const items = entries.map(
    (e) => `  <entry>
    <title>${escapeXml(e.title)}</title>
    <link rel="alternate" href="${escapeXml(e.url)}" />
    <id>${escapeXml(entryId(site, e.id))}</id>
    <updated>${instant(e.date).toISOString()}</updated>
    <summary>${escapeXml(description(e))}</summary>
    <category term="${escapeXml(e.kind)}" />
  </entry>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>${escapeXml(FEED_TITLE)}</title>
  <subtitle>${escapeXml(FEED_SUBTITLE)}</subtitle>
  <link rel="alternate" type="text/html" href="${site}${POLICY_PAGE}" />
  <link rel="self" type="application/atom+xml" href="${site}${POLICY_ATOM}" />
  <id>${site}${POLICY_PAGE}</id>
  <updated>${updated}</updated>
  <author><name>PERM Tracker</name></author>
${items.join("\n")}
</feed>`;
}
