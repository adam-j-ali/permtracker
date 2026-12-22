import { typeLabel } from "@/components/policy/docText";
import { commentWindow, REFUGEE_TOPIC, type PolicyFeed } from "@/lib/policyFeed";

/**
 * One document for the policy page's search: prepared on the server, so the browser gets strings and a flag
 * rather than the Register's whole record. The page sends only the search box's parts (`PolicyFacets`); the
 * documents load from /policy-changes/search.json the first time someone uses the box. They had ridden in
 * every page load: 1,147 documents, 0.89 MB of the page's 3.1 MB (measured Oct 28 2026).
 */
export interface PolicyItem {
  id: string;
  date: string;
  /** "Final rule", "Proposed rule", "Notice", "OFLC". */
  kind: string;
  title: string;
  url: string;
  agencies: string;
  /** Title, abstract, agencies and citation, lower-cased once. */
  text: string;
  commentsOpen: boolean;
  /** Who it affects (`AUDIENCES` keys), by the words the document itself uses. None, one or several. */
  who: AudienceKey[];
}

/**
 * The filter's five groups. A document is in a group when its title, abstract, topic or type says so: nothing is
 * judged by hand, so one that never names its people is in no group.
 */
export const AUDIENCES = [
  {
    key: "waiting",
    label: "People waiting",
    topics: ["PERM", "I-140", "Adjustment of status", "Visa bulletin", "Work permits"],
    types: [],
    words: /\b(green cards?|priority dates?|permanent residen(t|ce|cy)|employment-based)\b/i,
  },
  {
    key: "employers",
    label: "Employers and attorneys",
    topics: ["PERM", "Prevailing wage", "H-1B", "H-2A", "H-2B", "CW-1"],
    types: ["BALCA decision"],
    words: /\b(employers?|attorneys?|I-9|worksite)\b/i,
  },
  {
    key: "students",
    label: "Students",
    topics: [],
    types: [],
    words: /\b(students?|F-1|SEVP|SEVIS|optional practical training|STEM OPT|curricular practical training)\b/i,
  },
  {
    key: "asylum",
    label: "Asylum and TPS",
    topics: [REFUGEE_TOPIC],
    types: [],
    words: /\b(asylum|asylees?|refugees?|temporary protected status|TPS|DACA|deferred action)\b/i,
  },
  {
    key: "abroad",
    label: "Visitors and visas abroad",
    topics: [],
    types: ["Embassy notice", "State Department visa news"],
    words: /\b(consulates?|consular|embass(y|ies)|visa (interviews?|appointments?|waiver)|(?<!exchange )visitors?|B-?1\/B-?2)\b/i,
  },
] as const;

export type AudienceKey = (typeof AUDIENCES)[number]["key"];

export function audiencesOf(n: { title: string; abstract: string | null; type: string; topics: readonly string[] }): AudienceKey[] {
  const said = `${n.title}\n${n.abstract ?? ""}`;
  return AUDIENCES.filter(
    (a) =>
      (a.types as readonly string[]).includes(n.type) ||
      (a.topics as readonly string[]).some((t) => n.topics.includes(t)) ||
      a.words.test(said),
  ).map((a) => a.key);
}

/** What the search box needs before the documents arrive. */
export interface PolicyFacets {
  kinds: string[];
  /** Newest first. */
  years: string[];
  anyOpen: boolean;
  count: number;
}

/**
 * Everything the page's lists hold, as strings the search can match, newest first. The OFLC years folded under
 * their summaries are included on purpose: those are the titles a reader can't otherwise find without opening
 * every year.
 */
export function policySearchItems(feed: PolicyFeed, today: string): PolicyItem[] {
  return [
    ...feed.filed,
    ...feed.signed,
    ...feed.register,
    ...feed.announcements,
    ...feed.bills,
    ...feed.decisions,
    ...feed.refugee,
  ]
    .map((n) => ({
      id: n.documentNumber,
      date: n.publicationDate,
      kind: typeLabel(n.type),
      title: n.title,
      url: n.url,
      agencies: n.agencies.join(", "),
      text: [n.title, n.abstract, n.agencies.join(" "), n.citation, n.documentNumber]
        .filter(Boolean)
        .join(" ")
        .toLowerCase(),
      commentsOpen: commentWindow(n, today)?.state === "open",
      who: audiencesOf(n),
    }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

export function policyFacets(items: readonly PolicyItem[]): PolicyFacets {
  return {
    kinds: [...new Set(items.map((i) => i.kind))].sort(),
    years: [...new Set(items.map((i) => i.date.slice(0, 4)))].sort().reverse(),
    anyOpen: items.some((i) => i.commentsOpen),
    count: items.length,
  };
}
