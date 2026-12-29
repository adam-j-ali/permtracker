/**
 * A line that names one page by its shape ("january 2027 visa bulletin", "eb2 india priority date"): the
 * address is worked out from the words, not listed page by page. A line naming something no page is known for
 * opens the hub, so it never leads to a missing page. Pure: no reads.
 */
import { normalizeText } from "@/lib/fuzzy";
import { lineName, lineSlug } from "@/lib/bulletinLines";
import { statusPath, uscisStatusTitle } from "@/lib/uscis/statusGroups";
import { MONTH_PAGES_FROM, readQuery } from "@/lib/universalQuery";
import { trackerHref, TRACKER_FACES, TRACKER_FORMS } from "@/lib/uscisFormFaces";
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

/** "<form or everyday name> case status | tracker | case tracker | receipt tracker | status check". */
const TRACKING = /^(.+?) (?:case status|case tracker|receipt tracker|status check|status tracker|tracker)$/;

/** The form a line asks to track, by its number (with or without the hyphen) or an everyday name; null otherwise. */
function trackerAsked(text: string): string | null {
  const who = TRACKING.exec(text)?.[1]?.replace(/^(?:my |uscis |form )+/, "");
  if (!who) return null;
  const plain = who.replace(/[^a-z0-9]/g, "");
  return (
    TRACKER_FORMS.find((f) => f.replace("-", "").toLowerCase() === plain || TRACKER_FACES[f]!.said.some((s) => s.replace(/[^a-z0-9]/g, "") === plain)) ?? null
  );
}

export function shapedPage(
  line: string,
  now: Date = new Date(),
  cities: readonly { label: string; href: string }[] = [],
): ShapedPage | null {
  const text = normalizeText(line);
  if (!text) return null;
  const today = easternDay(now);

  // A status typed in USCIS's own words, with or without "uscis" or "meaning" around it.
  const status = uscisStatusTitle(line.replace(/\b(uscis|meaning|means)\b/gi, " "));
  if (status) return { href: statusPath(status), label: `${status}: what it means` };

  if (/\bvisa bulletin\b/.test(text)) {
    const m = monthIn(text);
    if (!m) return null;
    // The next month's bulletin comes out in the middle of this one.
    const next = new Date(`${today.slice(0, 7)}-01T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    const last = today.slice(8) >= "20" ? next.toISOString().slice(0, 7) : today.slice(0, 7);
    return m.month >= BULLETINS_FROM && m.month <= last
      ? { href: `/visa-bulletin/${m.month}`, label: `Visa Bulletin ${m.said}` }
      : { href: "/visa-bulletin", label: "Visa bulletin" };
  }

  const eb = /\beb ?([1-5])\b/.exec(text);
  if (eb && /\b(priority date|cutoff|pd)\b/.test(text)) {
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

    const city = /\bperm (?:employers|jobs|filings|sponsors|cases) in (.+)$/.exec(text)?.[1];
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

  const tracked = trackerAsked(text);
  if (tracked) return { href: trackerHref(tracked)!, label: `${tracked} case status tracker` };

  if (/\bsoftware perm\b/.test(text)) return { href: "/perm-industries", label: "PERM by industry" };

  return null;
}
