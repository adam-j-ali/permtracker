import type { BoldPictureName } from "@/lib/boldPictures";

/**
 * How each USCIS form is shown to someone who knows it by what it does and not by its number: the words people use for
 * it, and its picture. `called` sits over the figure on the form's own page; `title` is the same thing short enough to
 * follow "I-730 Processing Time: " in a search result (the title keeps to 60 characters with the brand).
 *
 * A form without `title` keeps the title it's already found under (FOUND_TITLES in the page).
 */
export interface FormFace {
  called: string;
  picture: BoldPictureName;
  title?: string;
}

export const FORM_FACES: Readonly<Record<string, FormFace>> = {
  "I-140": { called: "Employer's green card petition", picture: "employer" },
  "I-485": { called: "Green card application inside the US", picture: "card" },
  "I-765": { called: "Work permit (EAD)", picture: "card" },
  "I-131": { called: "Travel document and advance parole", picture: "passport" },
  "I-129": { called: "Work visa petition: H-1B, L-1, O-1 and more", picture: "employer" },
  "I-539": { called: "Extending or changing status", picture: "passport" },
  "I-130": { called: "Petition for a husband, wife or relative", picture: "family" },
  "I-360": { called: "VAWA, juvenile and special immigrant petition", picture: "shield" },
  "I-824": { called: "Action on an approved case", picture: "folder" },
  "I-290B": { called: "Appeal or motion", picture: "scales" },
  "I-751": { called: "Removing conditions on a marriage green card", picture: "card" },
  "I-90": { called: "Green card renewal or replacement", picture: "card" },
  "N-400": { called: "Citizenship by naturalization", picture: "certificate" },
  "I-589": { called: "Asylum application", picture: "shield", title: "Asylum" },
  "I-129F": { called: "K-1 visa for a fiancé(e)", picture: "family", title: "K-1 Fiancé(e) Visa" },
  "I-526": { called: "EB-5 investor's own petition", picture: "coins", title: "EB-5 Investor" },
  "I-526E": { called: "EB-5 investor in a regional center project", picture: "coins", title: "Regional Center EB-5" },
  "I-829": { called: "Removing conditions on an EB-5 green card", picture: "coins", title: "EB-5 Condition Removal" },
  "I-956": { called: "Becoming an EB-5 regional center", picture: "coins", title: "New Regional Center" },
  "I-956F": { called: "Approval of an EB-5 project", picture: "coins", title: "EB-5 Project Approval" },
  "I-821": { called: "Temporary Protected Status (TPS)", picture: "shield", title: "TPS" },
  "I-821D": { called: "DACA, first time or renewal", picture: "shield", title: "DACA" },
  "I-601": { called: "Waiver of inadmissibility", picture: "scales", title: "Inadmissibility Waiver" },
  "I-601A": { called: "Provisional waiver for unlawful presence", picture: "scales", title: "Provisional Waiver" },
  "I-212": { called: "Permission to come back after removal", picture: "passport", title: "Return After Removal" },
  "I-192": { called: "Entering on a temporary visa while inadmissible", picture: "scales", title: "Entry Waiver" },
  "I-612": { called: "Waiver of the J-1 two-year home stay", picture: "scales", title: "J-1 Two-Year Waiver" },
  "I-730": { called: "Bringing a refugee's or asylee's family", picture: "family", title: "Refugee/Asylee Family" },
  "I-914": { called: "T visa, for victims of trafficking", picture: "shield", title: "T Visa" },
  "I-918": { called: "U visa, for victims of crimes", picture: "shield", title: "U Visa" },
  "I-929": { called: "Family of someone with a U visa", picture: "family", title: "U Visa Family" },
  "I-817": { called: "Family Unity benefits", picture: "family", title: "Family Unity" },
  "I-600": { called: "Adopting an orphan from abroad", picture: "family", title: "Orphan Adoption" },
  "I-600A": { called: "Approval before adopting an orphan", picture: "family", title: "Orphan Pre-Approval" },
  "I-800": { called: "Adopting from a Hague Convention country", picture: "family", title: "Hague Adoption" },
  "I-800A": { called: "Approval before a Hague adoption", picture: "family", title: "Hague Pre-Approval" },
  "N-336": { called: "Hearing after a citizenship denial", picture: "scales", title: "Citizenship Hearing" },
  "N-648": { called: "Disability exception to the citizenship test", picture: "certificate", title: "Test Exception" },
  "N-565": { called: "Replacing a citizenship certificate", picture: "certificate", title: "Replace a Certificate" },
  "N-600": { called: "Certificate of citizenship", picture: "certificate", title: "Proof of Citizenship" },
  "N-600K": { called: "Citizenship for a child living abroad", picture: "certificate", title: "Child Living Abroad" },
  "I-102": { called: "Replacing an I-94", picture: "passport", title: "Replace an I-94" },
  "I-129CW": { called: "CW-1 worker in the Northern Marianas", picture: "employer", title: "CW-1 Worker" },
  "I-407": { called: "Giving up a green card", picture: "card", title: "Give Up a Green Card" },
  "I-765V": { called: "Work permit for an abused spouse", picture: "card", title: "Abused Spouse EAD" },
  "G-325A": { called: "Deferred action (other than DACA)", picture: "shield", title: "Deferred Action" },
};

/** The forms by what someone is doing, for the page that lists them all. Every form page is in exactly one. */
export const FORM_GROUPS: ReadonlyArray<{ name: string; picture: BoldPictureName; forms: readonly string[] }> = [
  { name: "Green cards", picture: "card", forms: ["I-140", "I-485", "I-130", "I-90", "I-751", "I-360", "I-824", "I-407"] },
  { name: "Work permits and travel", picture: "passport", forms: ["I-765", "I-131", "I-765V", "I-102"] },
  { name: "Work visas and status", picture: "employer", forms: ["I-129", "I-539", "I-129CW"] },
  { name: "Citizenship", picture: "certificate", forms: ["N-400", "N-600", "N-600K", "N-565", "N-336", "N-648"] },
  { name: "Family and adoption", picture: "family", forms: ["I-129F", "I-730", "I-929", "I-817", "I-600", "I-600A", "I-800", "I-800A"] },
  { name: "Asylum, TPS and protection", picture: "shield", forms: ["I-589", "I-821D", "I-821", "I-918", "I-914", "G-325A"] },
  { name: "Waivers and appeals", picture: "scales", forms: ["I-601", "I-601A", "I-192", "I-212", "I-612", "I-290B"] },
  { name: "Investors (EB-5)", picture: "coins", forms: ["I-526E", "I-526", "I-829", "I-956F", "I-956"] },
];

/**
 * The forms with a case status tracker of their own (/uscis-case-status/<form>): those whose cases the sample has
 * checked in numbers, and what people call each one. The page draws the usual road from the receipt where the sample
 * can (lib/uscisNext.ts receiptPath). `tag`
 * follows the form number in the title and heading, `tail` ends the title; `about` carries the everyday names in one
 * sentence, for the page and its description.
 */
export interface TrackerFace {
  tag?: string;
  tail?: string;
  about: string;
  /** What a status that ends this form's cases in a way of its own means, under the counts. */
  endingsNote?: string;
}

export const TRACKER_FACES: Readonly<Record<string, TrackerFace>> = {
  "I-485": { tail: "Green Card", about: "The I-485 is the green card application filed inside the US, also called adjustment of status." },
  "I-765": { tag: "EAD", tail: "Work Permit", about: "The I-765 is the work permit application, also called an EAD or employment authorization." },
  "I-140": { tail: "Petition", about: "The I-140 is the green card petition an employer files, or you file yourself for an NIW or EB-1A." },
  "I-130": { tail: "Family Petition", about: "The I-130 is the family petition a citizen or green card holder files for a relative." },
  "I-131": { tag: "Advance Parole", about: "The I-131 asks for advance parole, a reentry permit or a refugee travel document." },
  "I-129": { tag: "H-1B", about: "The I-129 is the petition an employer files for an H-1B, L-1, O-1 or other temporary worker." },
  "I-539": { tail: "Extension", about: "The I-539 asks to extend or change your status, often for an H-4 or L-2 spouse." },
  "I-90": { tail: "Green Card Renewal", about: "The I-90 renews or replaces a green card." },
  "I-751": { tail: "Remove Conditions", about: "The I-751 removes the conditions on a marriage green card that lasts two years." },
  "N-400": { tail: "Citizenship", about: "The N-400 is the application for naturalization, the way to become a US citizen." },
  "I-821D": { tag: "DACA", about: "The I-821D asks for DACA, Deferred Action for Childhood Arrivals, or renews it." },
  "I-821": {
    tag: "TPS",
    about: "The I-821 asks for temporary protected status (TPS), or renews it.",
    endingsNote: "Most cases under Revoked or ended show \"TPS Country Designation Terminated by FRN\": a Federal Register notice ended the country's TPS designation.",
  },
  "I-129F": { tag: "K-1", tail: "Visa", about: "The I-129F is the petition for a K-1 visa, for a fiancé or fiancée." },
  "I-360": { tail: "VAWA and SIJ", about: "The I-360 covers VAWA self-petitions, special immigrant juveniles and religious workers." },
  "I-824": { about: "The I-824 asks USCIS to act on a petition it approved, such as sending it to a consulate." },
  "I-290B": { tail: "Appeal", about: "The I-290B appeals a USCIS decision or asks to reopen or reconsider it." },
  "I-601A": { tail: "Waiver", about: "The I-601A is the provisional waiver for unlawful presence, filed before the visa interview." },
  "I-526E": { tag: "EB-5", about: "The I-526E is an EB-5 investor's petition through a regional center." },
  "I-829": { tag: "EB-5", about: "The I-829 removes the conditions on an EB-5 investor's green card." },
  "I-730": { tail: "Refugee Family", about: "The I-730 is filed by a refugee or asylee to bring a husband, wife or child." },
  "N-600": { tail: "Certificate", about: "The N-600 asks for a certificate of citizenship for someone who got it through a parent." },
  "N-600K": { tail: "Child Abroad", about: "The N-600K asks for citizenship for a child who lives outside the US." },
  "N-565": { tail: "Certificate", about: "The N-565 replaces a naturalization or citizenship certificate." },
  "N-336": { tail: "Appeal", about: "The N-336 asks for a hearing after USCIS denies citizenship." },
};

/**
 * What people type instead of a form's number, for the site's search (lib/search/shapedPage.ts and siteIndex.ts),
 * as normalizeText leaves it. A form needs no tracker to be named here.
 */
export const FORM_SAID: Readonly<Record<string, readonly string[]>> = {
  "I-485": ["green card", "adjustment of status", "aos"],
  "I-765": ["ead", "work permit", "employment authorization"],
  "I-140": ["niw"],
  "I-130": ["family petition", "relative petition"],
  "I-131": ["advance parole", "travel document", "reentry permit"],
  "I-129": ["h1b", "h 1b", "l1", "o1"],
  "I-539": ["change of status", "extend status"],
  "I-90": ["green card renewal", "replace green card"],
  "I-751": ["remove conditions"],
  "N-400": ["citizenship", "naturalization"],
  "I-589": ["asylum"],
  "I-821": ["tps"],
  "I-821D": ["daca", "daca renewal"],
  "I-129F": ["k1", "k 1 visa", "fiance visa"],
  "I-360": ["vawa", "sij", "special immigrant"],
  "I-824": ["follow to join"],
  "I-290B": ["motion to reopen"],
  "I-192": ["advance permission to enter", "nonimmigrant waiver"],
  "I-601A": ["provisional waiver", "unlawful presence waiver"],
  "I-526E": ["eb5 regional center"],
  "I-829": ["eb5 conditions"],
  "I-730": ["follow to join asylee", "refugee family"],
  "I-918": ["u visa"],
  "I-914": ["t visa"],
  "N-600": ["certificate of citizenship"],
  "N-600K": ["child citizenship abroad"],
  "N-565": ["replace certificate", "lost naturalization certificate"],
  "N-336": ["citizenship denial hearing"],
};

/** A form's tracker address, or null when it has no tracker. */
export const trackerHref = (form: string): string | null => (TRACKER_FACES[form] ? `/uscis-case-status/${form.toLowerCase()}` : null);

/** "I-765 (EAD)", the form as its tracker's heading and title name it. */
export function trackerName(form: string): string {
  const tag = TRACKER_FACES[form]?.tag;
  return tag ? `${form} (${tag})` : form;
}

/** The tags its guides carry: the form's number and what people call it, "i-129" and "h-1b". */
export function trackerTags(form: string): string[] {
  const tag = TRACKER_FACES[form]?.tag;
  return [form, ...(tag ? [tag] : [])].map((t) => t.toLowerCase().replaceAll(" ", "-"));
}

/** The tracker's title: the form, "Tracker" and "Case Status", the words people type, within 60 with the brand. */
export function trackerTitle(form: string): string {
  const { tag, tail } = TRACKER_FACES[form] ?? {};
  return `${tag ? `${form} ${tag}` : form} Tracker: ${tail ? `${tail} ` : ""}Case Status`;
}

/** The tracker forms, the most looked up first (TRACKER_FACES' order). */
export const TRACKER_FORMS: readonly string[] = Object.keys(TRACKER_FACES);
