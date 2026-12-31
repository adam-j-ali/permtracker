/**
 * What stands between a person abroad and an immigrant visa today, in sentences, for a question that names a consulate,
 * the National Visa Center or a visa abroad: the worldwide interview pause, and what applies to the country it names.
 * The steps alone read as if interviews were being held.
 */
import { longDate } from "@convex/lib/months";
import { normalizeText } from "@convex/lib/fuzzy";
import { travelBanCaution, TRAVEL_BAN, TRAVEL_BAN_COUNTRIES, type TravelBanScope } from "@/lib/travelBan";
import { CONSULAR_PAUSE, pauseActive, SEVENTY_FIVE, type ConsularPause } from "./facts";

const ABROAD = /\b(consula\w*|embass(y|ies)|immigrant visas?|visa interviews?|nvc|national visa center|ds ?260|abroad|overseas)\b/;

/** "Their I-130 was approved, when is the interview?" names no consulate and is about one. */
const RELATIVE = /\b(i ?130|parents?|mother|father|spouse|wife|husband|fiancee?|brother|sister|siblings?|relatives?|family)\b/;
const VISA_STEP = /\b(interviews?|visas?|green cards?)\b/;
/** Filed and decided inside the US, or no visa at all. */
const INSIDE = /\b(i ?485|adjust\w*|i ?751|n ?400|naturali[sz]\w*|citizenship|oath|asylum)\b/;
const aboutAVisaAbroad = (text: string, countryNamed: boolean) =>
  ABROAD.test(text) || (!INSIDE.test(text) && VISA_STEP.test(text) && (countryNamed || (RELATIVE.test(text) && /\binterviews?\b/.test(text))));

/** The travel proclamation itself, or State's older pause for 75 countries, asked about by name. */
const PROCLAMATION = /\b(proclamation|travel ban|entry ban|10998|10949)\b/;
const SEVENTY_FIVE_SAID = /\b(75|seventy five) countr/;

const banned = (scope: TravelBanScope) => TRAVEL_BAN_COUNTRIES.filter((c) => c.scope === scope).map((c) => c.name).join(", ");
const listLine = () =>
  `${TRAVEL_BAN.name}, in effect since ${longDate(TRAVEL_BAN.effective)}, suspends immigrant visas for nationals of ${TRAVEL_BAN_COUNTRIES.length} countries who are outside the US without a valid visa, with named exceptions. In full: ${banned("full")}. In part: ${banned("partial")}. No other country is listed (last checked ${longDate(TRAVEL_BAN.checked)}). It doesn't stop an I-485 filed inside the US.`;

const plain = (country: string) => normalizeText(country).replace(/^the /, "");
/** Countries whose name holds another country's: "Papua New Guinea" never reads as Guinea. */
const LONGER = ["Papua New Guinea", "Equatorial Guinea", "Guinea-Bissau", "Democratic Republic of the Congo", "South Sudan"];
const COUNTRIES = [...new Set([...LONGER, ...TRAVEL_BAN_COUNTRIES.map((c) => c.name), ...SEVENTY_FIVE.countries.map(([name]) => name)].map(plain))];

/** Null for a question that isn't about a visa abroad. */
export function abroadNow(question: string, pause: ConsularPause = CONSULAR_PAUSE): string[] | null {
  const text = normalizeText(question);
  const said = COUNTRIES.filter((c) => ` ${text} `.includes(` ${c} `));
  const [proclamation, seventyFive] = [PROCLAMATION.test(text), SEVENTY_FIVE_SAID.test(text)];
  if (!proclamation && !seventyFive && !aboutAVisaAbroad(text, said.length > 0)) return null;
  const names = (country: string) => said.includes(plain(country)) && !said.some((c) => c !== plain(country) && ` ${c} `.includes(` ${plain(country)} `));
  const listed = TRAVEL_BAN_COUNTRIES.find((c) => names(c.name));
  const caution = listed ? travelBanCaution({ countryOfBirth: listed.code, consular: true }) : null;
  const refused = SEVENTY_FIVE.countries.find(([name]) => names(name));
  const lines = [
    pauseActive(pause) ? `${pause.summary} It began ${pause.sinceLabel}, as last checked ${longDate(pause.checked)}. It doesn't reach an I-485 filed inside the US, or a work, student or visitor visa. Only a notice from the National Visa Center or the consulate says an interview is on.` : null,
    caution ? `${caution.listed} It took effect ${longDate(TRAVEL_BAN.effective)}, as last checked ${longDate(TRAVEL_BAN.checked)}.` : null,
    proclamation ? listLine() : null,
    refused || seventyFive
      ? `State refused immigrant visas to nationals of 75 countries${refused ? `, ${refused[0]} among them,` : ""} from ${longDate(SEVENTY_FIVE.effective)} until a court ended it on ${longDate(SEVENTY_FIVE.vacated)}. That pause is over, and it isn't the worldwide interview pause.`
      : null,
  ].filter((line) => line !== null);
  return lines.length ? lines : null;
}
