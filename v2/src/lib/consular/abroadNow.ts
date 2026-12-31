/**
 * What stands between a person abroad and an immigrant visa today, in sentences, for a question that names a consulate,
 * the National Visa Center or a visa abroad: the worldwide interview pause, and what applies to the country it names.
 * The steps alone read as if interviews were being held.
 */
import { longDate } from "@convex/lib/months";
import { normalizeText } from "@convex/lib/fuzzy";
import { travelBanCaution, TRAVEL_BAN, TRAVEL_BAN_COUNTRIES } from "@/lib/travelBan";
import { CONSULAR_PAUSE, pauseActive, SEVENTY_FIVE, type ConsularPause } from "./facts";

const ABROAD = /\b(consula\w*|embass(y|ies)|immigrant visas?|visa interviews?|nvc|national visa center|ds ?260|abroad|overseas)\b/;

const plain = (country: string) => normalizeText(country).replace(/^the /, "");
/** Countries whose name holds another country's: "Papua New Guinea" never reads as Guinea. */
const LONGER = ["Papua New Guinea", "Equatorial Guinea", "Guinea-Bissau", "Democratic Republic of the Congo", "South Sudan"];
const COUNTRIES = [...new Set([...LONGER, ...TRAVEL_BAN_COUNTRIES.map((c) => c.name), ...SEVENTY_FIVE.countries.map(([name]) => name)].map(plain))];

/** Null for a question that isn't about a visa abroad. */
export function abroadNow(question: string, pause: ConsularPause = CONSULAR_PAUSE): string[] | null {
  const text = normalizeText(question);
  if (!ABROAD.test(text)) return null;
  const said = COUNTRIES.filter((c) => ` ${text} `.includes(` ${c} `));
  const names = (country: string) => said.includes(plain(country)) && !said.some((c) => c !== plain(country) && ` ${c} `.includes(` ${plain(country)} `));
  const listed = TRAVEL_BAN_COUNTRIES.find((c) => names(c.name));
  const caution = listed ? travelBanCaution({ countryOfBirth: listed.code, consular: true }) : null;
  const refused = SEVENTY_FIVE.countries.find(([name]) => names(name));
  const lines = [
    pauseActive(pause) ? `${pause.summary} It began ${pause.sinceLabel}, as last checked ${longDate(pause.checked)}.` : null,
    caution ? `${caution.listed} It took effect ${longDate(TRAVEL_BAN.effective)}, as last checked ${longDate(TRAVEL_BAN.checked)}.` : null,
    refused ? `State refused immigrant visas to nationals of 75 countries, ${refused[0]} among them, from ${longDate(SEVENTY_FIVE.effective)} until a court ended it on ${longDate(SEVENTY_FIVE.vacated)}.` : null,
  ].filter((line) => line !== null);
  return lines.length ? lines : null;
}
