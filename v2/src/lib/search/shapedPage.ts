/**
 * A line that names one page by its shape ("january 2027 visa bulletin", "eb2 india priority date"): the
 * address is worked out from the words, not listed page by page. A line naming something no page is known for
 * opens the hub, so it never leads to a missing page. Pure: no reads.
 */
import { normalizeText } from "@/lib/fuzzy";
import { lineName, lineSlug } from "@/lib/bulletinLines";
import { statusPath, uscisStatusTitle } from "@/lib/uscis/statusGroups";
import { MONTH_PAGES_FROM, readQuery } from "@/lib/universalQuery";
import { NAMED_WHOLE } from "@/lib/search/searchedAs";
import { socAsked } from "@/lib/search/socAsked";
import { formAnchor } from "@/lib/formEditions";
import { FORM_PAGES } from "@/lib/uscisForms";
import { FORM_SAID, trackerHref } from "@/lib/uscisFormFaces";
import { postsNamed } from "@/lib/consular/postNamed";
import { crossingHref, crossingNamed } from "@/lib/borderWaits";
import { countryWaitHref } from "@/lib/consular/countryWaitPage";
import { immigrationStatePath, IMMIGRATION_STATES } from "@/lib/immigrationStates";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { postNameFromSlug } from "@convex/lib/consularReport";
import { MONTH_NAMES } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import type { CountryKey } from "@/lib/perm";

export interface ShapedPage {
  href: string;
  label: string;
}

/** The oldest month the bulletin archive holds, and the oldest wage request month with a page. */
const BULLETINS_FROM = "2014-10";
const PWD_MONTHS_FROM = "2024-01";

/** The countries of citizenship the by-country hub lists. */
const COUNTRIES = new Set(
  "argentina australia bangladesh brazil cambodia canada chile china colombia ecuador egypt el-salvador france germany ghana guatemala honduras india iran ireland israel italy jamaica japan jordan kenya lebanon malaysia mexico nepal nigeria pakistan peru philippines poland romania russia singapore south-africa south-korea spain sri-lanka taiwan thailand turkey ukraine united-kingdom venezuela vietnam zimbabwe".split(" "),
);

const LINE_COUNTRIES: Readonly<Record<string, CountryKey>> = {
  india: "india",
  china: "china",
  mexico: "mexico",
  philippines: "philippines",
  "rest of world": "worldwide",
  row: "worldwide",
};

/** A line asking how long a visa interview wait is, and the words that say the green card side instead. */
const VISA_WAIT_LINE = /\b(?:visas?|appointment)\b.*\bwait(?:s|ing)?\b|\bwait(?:s|ing)?\b.*\b(?:visas?|appointment)\b/i;
const IMMIGRANT_LINE = /\b(?:immigrant|green ?card|nvc|number)\b/i;

/** Every state with an immigration offices page, by its name. */
const STATE_PAGES: ReadonlyMap<string, string> = new Map(IMMIGRATION_STATES.map((c) => [normalizeText(US_STATE_NAMES[c]!), c]));
const OFFICES_IN = /^(?:uscis|immigration) offices? in (.+)$/;

/** A family preference category asked by its date ("f4 priority date"). */
const FAMILY_DATE = /\bf(?:1|2a|2b|3|4)\b.*\b(?:priority date|cutoff|pd)\b/;

const STAGES: readonly [RegExp, string, string][] = [
  [/\brfi issued\b/, "rfi-issued", "PERM RFI issued: how long cases wait"],
  [/\bsupervised recruitment\b/, "supervised-recruitment", "PERM supervised recruitment: how long cases wait"],
  [/\bbalca appeals?\b/, "balca-appeals", "PERM BALCA appeals: how long cases wait"],
];

const MONTH_WORD = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*";
const DATE_AT_END = new RegExp(`(${MONTH_WORD} \\d{1,2}(?:st|nd|rd|th)? \\d{4}|\\d{4} \\d{1,2} \\d{1,2})$`);
const MONTH_IN = new RegExp(`\\b(${MONTH_WORD}) (20\\d\\d)\\b`);

function monthIn(text: string): { month: string; said: string } | null {
  const m = MONTH_IN.exec(text);
  if (!m) return null;
  const n = MONTH_NAMES.findIndex((name) => name.toLowerCase().startsWith(m[1]!.slice(0, 3))) + 1;
  if (n === 0) return null;
  return { month: `${m[2]}-${String(n).padStart(2, "0")}`, said: `${MONTH_NAMES[n - 1]} ${m[2]}` };
}

/** The ways people end "<form or everyday name> tracker", shortest first: a name can end in "status" itself. */
const TRACKING = [
  "tracker", "tracking", "status", "case tracker", "case tracking", "case status", "receipt tracker", "status tracker",
  "status check", "check status", "case status check", "case status tracker",
];
const TIMING = /^(.+?) processing times?$/;
const EDITION_ASKED = / (?:form )?(?:edition|edition dates?|version dates?)$/;

/** Everyday names with a processing time page of their own. */
const OWN_TIMES = new Set(["niw", "o1"]);

const squeeze = (text: string) => text.replace(/[^a-z0-9]/g, "");

/** Each form by its number, with or without the letter (where only one form has it), and by its everyday names. */
const FORM_NAMED: ReadonlyMap<string, string> = (() => {
  const named = new Map<string, string>();
  const bare = new Map<string, string[]>();
  for (const { form } of FORM_PAGES) {
    const number = squeeze(form.toLowerCase()).slice(1);
    bare.set(number, [...(bare.get(number) ?? []), form]);
    for (const name of [form.toLowerCase(), ...(FORM_SAID[form] ?? [])]) named.set(squeeze(name), form);
  }
  for (const [number, forms] of bare) if (forms.length === 1) named.set(number, forms[0]!);
  return named;
})();

/** The form a line's words name, after "my", "uscis", "check" or "form", and either way round ("i 765 ead"). */
function formNamed(words: string): { form: string; name: string } | null {
  const name = squeeze(words.replace(/^(?:(?:my|uscis|check|form) )+/, ""));
  const form = FORM_NAMED.get(name);
  if (form) return { form, name };
  // A number beside its own name: "i 765 ead".
  for (const [known, f] of FORM_NAMED) {
    const rest = name.startsWith(known) ? name.slice(known.length) : null;
    if (rest && FORM_NAMED.get(rest) === f) return { form: f, name: rest };
  }
  return null;
}

/** The edition dates page with the form picked, for a line that asks a form's edition: "i-485j edition date". */
function editionAsked(text: string): ShapedPage | null {
  const end = EDITION_ASKED.exec(text);
  if (!end) return null;
  const said = text.slice(0, end.index);
  const code = /^([ign])(\d{1,4})([a-z]{0,3})$/.exec(squeeze(said.replace(/^(?:(?:my|uscis|check|form) )+/, "")));
  const form = formNamed(said)?.form ?? (code ? `${code[1]!.toUpperCase()}-${code[2]}${code[2] === "485" && code[3] ? ` Supplement ${code[3].toUpperCase()}` : code[3]!.toUpperCase()}` : null);
  return form ? { href: `/uscis-form-editions#${formAnchor(form)}`, label: `${form} edition date` } : null;
}

/** A form's tracker or processing time page, for a line that asks for one. */
function formPageAsked(text: string): ShapedPage | null {
  const tracked = TRACKING.filter((end) => text.endsWith(` ${end}`))
    .map((end) => formNamed(text.slice(0, -end.length - 1)))
    .find((found) => found !== null);
  if (tracked) {
    const href = trackerHref(tracked.form);
    return href ? { href, label: `${tracked.form} case status tracker` } : { href: "/uscis-case-status", label: "USCIS case status" };
  }
  const timed = formNamed(TIMING.exec(text)?.[1] ?? "");
  if (!timed || OWN_TIMES.has(timed.name)) return null;
  return { href: `/uscis-processing-times/${timed.form.toLowerCase()}`, label: `${timed.form} processing time` };
}

export function shapedPage(
  line: string,
  now: Date = new Date(),
  cities: readonly { label: string; href: string }[] = [],
  titles: readonly { title: string; href: string }[] = [],
): ShapedPage | null {
  const text = normalizeText(line);
  if (!text) return null;
  const today = easternDay(now);

  const soc = socAsked(line, titles);
  if (soc) return soc;

  // A status typed in USCIS's own words, with or without "uscis" or "meaning" around it.
  const status = uscisStatusTitle(line.replace(/\b(uscis|meaning|means)\b/gi, " "));
  if (status) return { href: statusPath(status), label: `${status}: what it means` };

  if (/^(?:sign ?up|register|(?:create|make|open) (?:an |a free )?account)$/.test(text)) return { href: "/signup", label: "Create a free account" };
  if (/^(?:log ?in|sign ?in|my account)$/.test(text)) return { href: "/login", label: "Sign in" };

  if (/^(?:form )?eta ?(?:form )?9089$/.test(text)) return { href: "/guides/what-is-form-eta-9089", label: "Form ETA-9089" };
  if (/^(?:form )?(?:i ?485 ?j|supplement j)$/.test(text)) return { href: "/guides/i485-vs-i485j-supplement-j", label: "I-485 Supplement J" };

  const wait = VISA_WAIT_LINE.test(text) && !IMMIGRANT_LINE.test(text) ? postsNamed(line, { consular: true })?.country : null;
  if (wait) return { href: countryWaitHref(wait), label: `${wait} visa wait times` };

  // A land crossing by its name, or its town or the town across beside a border word ("tijuana border wait").
  const crossing = crossingNamed(line);
  if (crossing) return { href: crossingHref(crossing.slug), label: `${crossing.name} border wait` };

  const officesState = STATE_PAGES.get(OFFICES_IN.exec(text)?.[1] ?? "");
  if (officesState) {
    return { href: immigrationStatePath(officesState), label: `${US_STATE_NAMES[officesState]}: immigration offices and courts` };
  }

  if (FAMILY_DATE.test(text)) return { href: "/visa-bulletin/family", label: "Family visa bulletin" };

  if (/\bvisa bulletin\b/.test(text)) {
    const m = monthIn(text);
    if (!m) return /\beb ?[1-5]\b/.test(text) ? { href: "/visa-bulletin/categories", label: "Visa bulletin by category and country" } : null;
    // The next month's bulletin comes out in the middle of this one.
    const next = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const last = today.slice(8) >= "20" ? next.toISOString().slice(0, 7) : today.slice(0, 7);
    return m.month >= BULLETINS_FROM && m.month <= last
      ? { href: `/visa-bulletin/${m.month}`, label: `Visa Bulletin ${m.said}` }
      : { href: "/visa-bulletin", label: "Visa bulletin" };
  }

  const eb = /\beb ?([1-5])\b/.exec(text);
  // Two categories named ("eb2 or eb3") is a choice between them, not one category's date.
  if (eb && new Set(text.match(/\beb ?[1-5]\b/g)).size === 1 && /\b(priority date|cutoff|pd)\b/.test(text)) {
    const country = Object.keys(LINE_COUNTRIES).find((c) => ` ${text} `.includes(` ${c} `));
    if (!country) return { href: "/visa-bulletin/categories", label: "Visa bulletin by category and country" };
    const key = LINE_COUNTRIES[country]!;
    const category = `EB${eb[1]}`;
    return { href: `/visa-bulletin/categories/${lineSlug(category, key)}`, label: lineName(category, key) };
  }

  if (/\b(pwd|prevailing wage|wage request)\b/.test(text)) {
    const m = monthIn(text);
    if (!m) return null;
    return m.month >= PWD_MONTHS_FROM && m.month <= today.slice(0, 7)
      ? { href: `/pwd-cases/${m.month}`, label: `${m.said} wage requests` }
      : { href: "/pwd-cases", label: "Wage requests" };
  }

  if (/\bperms? (?:case |cases )?filed\b/.test(text)) {
    const date = DATE_AT_END.exec(text)?.[1];
    if (date) {
      const read = readQuery(date.replace(/^(\d{4}) (\d+) (\d+)$/, "$1-$2-$3"), today);
      if (read.kind === "date") {
        return read.href && read.value.slice(0, 7) >= MONTH_PAGES_FROM
          ? { href: read.href, label: `Cases filed ${read.value}` }
          : { href: "/perm-queue", label: "PERM queue" };
      }
    }
  }

  if (/\bperm\b/.test(text)) {
    const stage = STAGES.find(([re]) => re.test(text));
    if (stage) return { href: `/perm-rfi-audit/${stage[1]}`, label: stage[2] };

    const city = /\bperm (?:approvals|employers|jobs|filings|sponsors|cases) in (.+)$/.exec(text)?.[1];
    if (city && STATE_PAGES.has(city)) return { href: "/perm-by-state", label: "PERM by state" };
    if (city) {
      const hit = cities.find((c) => {
        const name = normalizeText(c.label);
        return name === city || name.startsWith(`${city} `);
      });
      if (hit) return { href: hit.href, label: `PERM filings in ${hit.label}` };
    }

    const country = /^(.+?) perm (?:approvals?|cases?|filings)$/.exec(text)?.[1]?.replace(/ /g, "-");
    if (country && COUNTRIES.has(country)) {
      return { href: `/perm-countries/${country}`, label: `PERM cases by citizens of ${postNameFromSlug(country)}` };
    }
  }

  if (/\b(ioe|eac|wac|lin|src|msc)\b.*\breceipt blocks?\b/.test(text) || /\breceipt numbers near\b/.test(text)) {
    return { href: "/uscis-receipt-blocks", label: "USCIS receipt blocks" };
  }

  const formPage = NAMED_WHOLE.has(text) ? null : (editionAsked(text) ?? formPageAsked(text));
  if (formPage) return formPage;

  if (/\bsoftware perm\b/.test(text)) return { href: "/perm-industries", label: "PERM by industry" };

  return null;
}
