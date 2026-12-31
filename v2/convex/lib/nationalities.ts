/**
 * A country's people as a question names them ("a Nigerian national", "my Salvadoran employee"), turned into the
 * country, so a record kept by country's name is found by either. Every country on the TPS list, the travel
 * proclamation and State's 75 has its word here (nationalities.test.ts). "Congolese" and "Dominican" name two countries
 * each and are left as they're said. Pure.
 */
import { normalizeText } from "./fuzzy";

/** People's word, as normalizeText writes it, to the country's name. */
export const PEOPLE: Readonly<Record<string, string>> = {
  afghan: "Afghanistan", albanian: "Albania", algerian: "Algeria", angolan: "Angola", antiguan: "Antigua and Barbuda",
  armenian: "Armenia", azerbaijani: "Azerbaijan", bahamian: "Bahamas", bangladeshi: "Bangladesh", barbadian: "Barbados",
  belarusian: "Belarus", belizean: "Belize", beninese: "Benin", bhutanese: "Bhutan", bosnian: "Bosnia and Herzegovina",
  brazilian: "Brazil", burkinabe: "Burkina Faso", burmese: "Burma", burundian: "Burundi", cambodian: "Cambodia",
  cameroonian: "Cameroon", "cape verdean": "Cape Verde", chadian: "Chad", colombian: "Colombia", cuban: "Cuba",
  egyptian: "Egypt", "equatorial guinean": "Equatorial Guinea", eritrean: "Eritrea", ethiopian: "Ethiopia", fijian: "Fiji",
  gabonese: "Gabon", gambian: "The Gambia", georgian: "Georgia", ghanaian: "Ghana", grenadian: "Grenada",
  guatemalan: "Guatemala", guinean: "Guinea", haitian: "Haiti", honduran: "Honduras", iranian: "Iran", iraqi: "Iraq",
  ivorian: "Cote d'Ivoire", jamaican: "Jamaica", jordanian: "Jordan", kazakh: "Kazakhstan", kosovar: "Kosovo",
  kuwaiti: "Kuwait", kyrgyz: "Kyrgyz Republic", laotian: "Laos", lebanese: "Lebanon", liberian: "Liberia", libyan: "Libya",
  macedonian: "North Macedonia", malawian: "Malawi", malian: "Mali", mauritanian: "Mauritania", moldovan: "Moldova",
  mongolian: "Mongolia", montenegrin: "Montenegro", moroccan: "Morocco", myanmar: "Burma", nepalese: "Nepal", nepali: "Nepal",
  nicaraguan: "Nicaragua", nigerian: "Nigeria", nigerien: "Niger", pakistani: "Pakistan", russian: "Russia",
  rwandan: "Rwanda", salvadoran: "El Salvador", salvadorian: "El Salvador", senegalese: "Senegal",
  "sierra leonean": "Sierra Leone", somali: "Somalia", "south sudanese": "South Sudan", sudanese: "Sudan", syrian: "Syria",
  tanzanian: "Tanzania", thai: "Thailand", togolese: "Togo", tongan: "Tonga", tunisian: "Tunisia", turkmen: "Turkmenistan",
  ugandan: "Uganda", ukrainian: "Ukraine", uruguayan: "Uruguay", uzbek: "Uzbekistan", venezuelan: "Venezuela",
  yemeni: "Yemen", zambian: "Zambia", zimbabwean: "Zimbabwe",
};

/** The longest first, so "South Sudanese" is never read as Sudan's. "Kyrgyz Republic" is already the country. */
// eslint-disable-next-line security/detect-non-literal-regexp -- built from the words above, never from a question
const SAID = new RegExp(`\\b(${Object.keys(PEOPLE).sort((a, b) => b.length - a.length).join("|")})s?\\b(?! republic)`, "g");

/** The line in plain lower-case words, each nationality turned into its country. */
export const nationalitiesAsCountries = (line: string): string => normalizeText(line).replace(SAID, (_, people: string) => normalizeText(PEOPLE[people]!));
