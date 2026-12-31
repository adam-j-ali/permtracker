/**
 * The US embassies and consulates not holding immigrant visa interviews now, from State's own pages, read Dec 21 2026
 * (.planning/research-iv-posts-not-processing-2026-12-21.md holds every source). A case set to one of them gets a
 * caution with State's words, where State sends its immigrant visa cases, and NVC's Public Inquiry Form for a transfer
 * (the Dec 19 2026 review: "the embassy in Kabul is not operating ... You may submit an NVC inquiry").
 *
 * Keyed by the post's page address (postSlug). `said` is State's position in one sentence, close to its own words (shown
 * as a statement with its source linked, never as a quotation); `goTo` the post State's list of immigrant visa posts
 * names instead; `transfer` whether State says NVC moves a waiting case on its own.
 */
import { postSlug } from "../../../convex/lib/consularReport";

export interface PostStatus {
  name: string;
  /** "closed": no immigrant visa interviews; "limited": only limited visa processing. */
  state: "closed" | "limited";
  said: string | null;
  goTo: string | null;
  transfer: "automatic" | "request" | null;
  source: string;
}

/** When the list was last read from State's pages. A post changed below gets its dated row in postStatusHistory.ts. */
export const POST_STATUS_READ_ON = "2026-12-21";

/** NVC's Public Inquiry Form, where a transfer to another post is asked for. */
export const NVC_INQUIRY_URL = "https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/ask-nvc.html";

const REALIGNED = "https://travel.state.gov/en/newsroom/visas/2026/realignment-of-u-s--visa-services-in-africa-to-regional-hubs.html";
const LIST_OF_POSTS = "https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/list-of-posts.html";
const realigned = (name: string, goTo: string, source = REALIGNED): PostStatus => ({
  name,
  state: "closed",
  said: "Routine visa services moved to regional hubs on August 1, 2026.",
  goTo,
  transfer: null,
  source,
});

export const IV_POST_STATUS: Readonly<Record<string, PostStatus>> = {
  kabul: { name: "Kabul", state: "closed", said: "The consular section at the U.S. Embassy in Kabul is closed.", goTo: "Islamabad", transfer: "request", source: "https://af.usembassy.gov/visas/" },
  moscow: { name: "Moscow", state: "closed", said: "Immigrant visa services at the U.S. Embassy in Moscow are suspended.", goTo: "Warsaw", transfer: "automatic", source: "https://ru.usembassy.gov/immigrant-visas/" },
  vladivostok: { name: "Vladivostok", state: "closed", said: "Consular services remain in suspended status.", goTo: "Warsaw", transfer: "automatic", source: "https://ru.usembassy.gov/visas/" },
  yekaterinburg: { name: "Yekaterinburg", state: "closed", said: "Consular services remain in suspended status.", goTo: "Warsaw", transfer: "automatic", source: "https://ru.usembassy.gov/visas/" },
  minsk: { name: "Minsk", state: "closed", said: "Visa services are not available in Minsk.", goTo: "Warsaw", transfer: null, source: "https://by.usembassy.gov/visas/" },
  caracas: { name: "Caracas", state: "closed", said: null, goTo: "Bogota", transfer: null, source: LIST_OF_POSTS },
  sanaa: { name: "Sanaa", state: "closed", said: "Visa services at the U.S. Mission to Yemen have been suspended.", goTo: null, transfer: null, source: "https://ye.usembassy.gov/visas/" },
  damascus: { name: "Damascus", state: "closed", said: "Neither U.S. passports nor visas to the United States will be issued in Damascus.", goTo: "Amman", transfer: null, source: "https://sy.usembassy.gov/visas/" },
  khartoum: { name: "Khartoum", state: "closed", said: "U.S. Embassy Khartoum no longer offers routine visa services.", goTo: "Cairo", transfer: "automatic", source: "https://sd.usembassy.gov/visas/" },
  tripoli: { name: "Tripoli", state: "closed", said: "The U.S. Embassy in Tripoli remains closed.", goTo: "Tunis", transfer: "request", source: "https://ly.usembassy.gov/services/" },
  "port-au-prince": { name: "Port-au-Prince", state: "closed", said: "Immigrant visa services are suspended until further notice.", goTo: "Nassau", transfer: "request", source: "https://ht.usembassy.gov/overview-of-visa-services/" },
  asmara: { name: "Asmara", state: "closed", said: "U.S. Embassy Asmara no longer offers routine visa services.", goTo: "Nairobi", transfer: null, source: "https://er.usembassy.gov/visas/" },
  juba: { name: "Juba", state: "closed", said: "U.S. Embassy Juba no longer offers routine visa services.", goTo: "Nairobi", transfer: null, source: "https://ss.usembassy.gov/visas/" },
  bamako: { name: "Bamako", state: "closed", said: "U.S. Embassy Bamako does not process immigrant or nonimmigrant visas for Mali.", goTo: "Dakar", transfer: null, source: "https://ml.usembassy.gov/visas/" },
  niamey: { name: "Niamey", state: "closed", said: "U.S. Embassy Niamey has suspended all routine visa services.", goTo: "Abidjan", transfer: null, source: "https://ne.usembassy.gov/visas/" },
  ouagadougou: { name: "Ouagadougou", state: "closed", said: "The embassy has temporarily paused all routine visa services.", goTo: "Dakar", transfer: null, source: "https://bf.usembassy.gov/visas/" },
  bangui: { name: "Bangui", state: "closed", said: "Visa services are not available in Bangui at this time.", goTo: "Yaoundé", transfer: null, source: "https://cf.usembassy.gov/visas/" },
  mogadishu: { name: "Mogadishu", state: "closed", said: "The U.S. Embassy in Somalia is unable to provide visa services at this time.", goTo: "Nairobi", transfer: null, source: "https://so.usembassy.gov/visas/" },
  harare: { name: "Harare", state: "closed", said: "Visa issuance at the U.S. Embassy in Harare is currently paused.", goTo: "Johannesburg", transfer: null, source: "https://zw.usembassy.gov/visas/" },
  kinshasa: { name: "Kinshasa", state: "closed", said: "The embassy has temporarily paused all visa services.", goTo: null, transfer: null, source: "https://cd.usembassy.gov/visas/" },
  baghdad: { name: "Baghdad", state: "closed", said: "Routine visa processing is not available in Iraq at this time.", goTo: null, transfer: null, source: "https://iq.usembassy.gov/visas/" },
  erbil: { name: "Erbil", state: "closed", said: "Routine visa processing is not available in Iraq at this time.", goTo: null, transfer: null, source: "https://iq.usembassy.gov/visas/" },
  riyadh: { name: "Riyadh", state: "closed", said: "Routine visa processing is not available in Saudi Arabia at this time.", goTo: null, transfer: null, source: "https://sa.usembassy.gov/visas/" },
  jeddah: { name: "Jeddah", state: "closed", said: "Routine visa processing is not available in Saudi Arabia at this time.", goTo: null, transfer: null, source: "https://sa.usembassy.gov/visas/" },
  dhahran: { name: "Dhahran", state: "closed", said: "Routine visa processing is not available in Saudi Arabia at this time.", goTo: null, transfer: null, source: "https://sa.usembassy.gov/visas/" },
  "abu-dhabi": { name: "Abu Dhabi", state: "limited", said: "Limited visa processing is available at this time.", goTo: null, transfer: null, source: "https://ae.usembassy.gov/" },
  dubai: { name: "Dubai", state: "limited", said: "Limited visa processing is available at this time.", goTo: null, transfer: null, source: "https://ae.usembassy.gov/" },
  doha: { name: "Doha", state: "limited", said: "Limited visa processing is available at this time.", goTo: null, transfer: null, source: "https://qa.usembassy.gov/visas/" },
  abuja: realigned("Abuja", "Lagos"),
  antananarivo: realigned("Antananarivo", "Johannesburg", "https://mg.usembassy.gov/visas/"),
  banjul: realigned("Banjul", "Dakar"),
  brazzaville: realigned("Brazzaville", "Kinshasa, itself paused", "https://cg.usembassy.gov/visas/"),
  bujumbura: realigned("Bujumbura", "Nairobi", "https://bi.usembassy.gov/visas/"),
  conakry: realigned("Conakry", "Dakar", "https://gn.usembassy.gov/visas/"),
  cotonou: realigned("Cotonou", "Abidjan", "https://bj.usembassy.gov/visas/"),
  freetown: realigned("Freetown", "Monrovia", "https://sl.usembassy.gov/visas/"),
  gaborone: realigned("Gaborone", "Johannesburg", "https://bw.usembassy.gov/visas/"),
  libreville: realigned("Libreville", "Yaoundé", "https://ga.usembassy.gov/visas/"),
  lilongwe: realigned("Lilongwe", "Nairobi", "https://mw.usembassy.gov/visas/"),
  lusaka: realigned("Lusaka", "Johannesburg", "https://zm.usembassy.gov/visas/"),
  maputo: realigned("Maputo", "Johannesburg", "https://mz.usembassy.gov/visas/"),
  maseru: realigned("Maseru", "Johannesburg", "https://ls.usembassy.gov/visas/"),
  mbabane: realigned("Mbabane", "Johannesburg", "https://sz.usembassy.gov/visas/"),
  "n-djamena": realigned("N'Djamena", "Yaoundé", "https://td.usembassy.gov/visas/"),
  nouakchott: realigned("Nouakchott", "Dakar", "https://mr.usembassy.gov/visas/"),
  windhoek: realigned("Windhoek", "Johannesburg", "https://na.usembassy.gov/visas/"),
  lome: { name: "Lome", state: "closed", said: "Lome will no longer be offering immigrant visa services.", goTo: "Abidjan", transfer: null, source: "https://tg.usembassy.gov/visas/" },
  kampala: { name: "Kampala", state: "closed", said: null, goTo: "Nairobi", transfer: null, source: LIST_OF_POSTS },
};

/** The post's status, or null for a post holding immigrant visa interviews (or one not named). */
export function postStatusOf(slug: string | null | undefined): PostStatus | null {
  return slug ? (IV_POST_STATUS[slug] ?? null) : null;
}

/** A post holding no immigrant visa interviews: nothing offers a wait for one there, or an email about its month. */
export const interviewsClosed = (slug: string | null | undefined): boolean => postStatusOf(slug)?.state === "closed";

/** What the post is doing now, and where State sends its cases, in two sentences: the note, the chat and the API. */
export function postStatusWords(s: PostStatus): { headline: string; goTo: string | null } {
  return {
    headline:
      s.state === "limited"
        ? `The US embassy or consulate in ${s.name} has only limited visa processing now.`
        : `The US embassy or consulate in ${s.name} isn't holding immigrant visa interviews now.`,
    goTo: s.goTo ? `State sends immigrant visa cases from there to ${s.goTo}.` : s.state === "closed" ? "State names no other post for these cases yet." : null,
  };
}

/** A post's status as the API and the assistants say it; null for a post holding immigrant visa interviews. */
export function postStatusOut(slug: string) {
  const s = postStatusOf(slug);
  if (!s) return null;
  const { headline, goTo } = postStatusWords(s);
  return { interviews: s.state, what: [headline, s.said, goTo].filter(Boolean).join(" "), source: s.source, readOn: POST_STATUS_READ_ON };
}

/** The posts whose immigrant visa cases State sends to this one, by name. */
export function postsSentTo(slug: string): string[] {
  return Object.values(IV_POST_STATUS).flatMap((s) => (s.goTo && postSlug(s.goTo) === slug ? [s.name] : []));
}
