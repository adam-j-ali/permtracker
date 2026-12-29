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
  { name: "Waivers and appeals", picture: "scales", forms: ["I-601", "I-601A", "I-212", "I-612", "I-290B"] },
  { name: "Investors (EB-5)", picture: "coins", forms: ["I-526E", "I-526", "I-829", "I-956F", "I-956"] },
];

/**
 * The forms with a case status tracker of their own (/uscis-case-status/<form>): those whose usual road from the
 * receipt the sample can draw (lib/uscisNext.ts receiptPath; read Dec 29 2026), and what people call each one. `tag`
 * follows the form number in the title and heading, `tail` ends the title; `about` carries the everyday names in one
 * sentence, for the page and its description; `said` is what people type instead of the number.
 */
export interface TrackerFace {
  tag?: string;
  tail?: string;
  about: string;
  said: readonly string[];
}

export const TRACKER_FACES: Readonly<Record<string, TrackerFace>> = {
  "I-485": { tail: "Green Card", about: "The I-485 is the green card application filed inside the US, also called adjustment of status.", said: ["green card", "adjustment of status", "aos"] },
  "I-765": { tag: "EAD", about: "The I-765 is the work permit application, also called an EAD or employment authorization.", said: ["ead", "work permit", "employment authorization"] },
  "I-140": { tail: "Petition", about: "The I-140 is the employer's green card petition, filed after DOL certifies the PERM, or by you for an NIW.", said: ["niw", "eb2", "eb3"] },
  "I-130": { tail: "Family", about: "The I-130 is the family petition a citizen or green card holder files for a relative.", said: ["family petition", "relative petition"] },
  "I-131": { tag: "Advance Parole", about: "The I-131 asks for advance parole, a reentry permit or a refugee travel document.", said: ["advance parole", "travel document", "reentry permit"] },
  "I-129": { tag: "H-1B", about: "The I-129 is the work visa petition an employer files for an H-1B, L-1, O-1 or other temporary worker.", said: ["h1b", "h 1b", "l1", "o1"] },
  "I-539": { tail: "Change of Status", about: "The I-539 asks to extend or change your status, often for an H-4 or L-2 spouse.", said: ["h4 extension", "change of status", "extend status"] },
  "I-90": { tail: "Renew Green Card", about: "The I-90 renews or replaces a green card.", said: ["green card renewal", "replace green card"] },
  "I-751": { tail: "Conditions", about: "The I-751 removes the conditions on a marriage green card that lasts two years.", said: ["remove conditions"] },
  "N-400": { tail: "Citizenship", about: "The N-400 is the application for naturalization, the way to become a US citizen.", said: ["citizenship", "naturalization"] },
  "I-821D": { tag: "DACA", about: "The I-821D asks for DACA, Deferred Action for Childhood Arrivals, or renews it.", said: ["daca", "daca renewal"] },
  "I-129F": { tag: "K-1", about: "The I-129F is the petition for a K-1 visa, for a fiancé or fiancée.", said: ["k1", "k 1 visa", "fiance visa"] },
  "I-360": { tail: "VAWA and SIJ", about: "The I-360 covers VAWA self-petitions, special immigrant juveniles and religious workers.", said: ["vawa", "sij", "special immigrant"] },
  "I-824": { about: "The I-824 asks USCIS to act on a petition it approved, such as sending it to a consulate.", said: ["follow to join"] },
  "I-290B": { tail: "Appeal", about: "The I-290B appeals a USCIS decision or asks to reopen or reconsider it.", said: ["appeal", "motion to reopen"] },
  "I-601A": { tail: "Waiver", about: "The I-601A is the provisional waiver for unlawful presence, filed before the visa interview.", said: ["provisional waiver", "unlawful presence waiver"] },
  "I-526E": { tag: "EB-5", about: "The I-526E is an EB-5 investor's petition through a regional center.", said: ["eb5 regional center"] },
  "I-829": { tag: "EB-5", about: "The I-829 removes the conditions on an EB-5 investor's green card.", said: ["eb5 conditions"] },
  "I-730": { tail: "Refugee Family", about: "The I-730 is filed by a refugee or asylee to bring a husband, wife or child.", said: ["follow to join asylee", "refugee family"] },
  "N-600": { tail: "Certificate", about: "The N-600 asks for a certificate of citizenship for someone who got it through a parent.", said: ["certificate of citizenship"] },
  "N-600K": { tail: "Child Abroad", about: "The N-600K asks for citizenship for a child who lives outside the US.", said: ["child citizenship abroad"] },
  "N-565": { tail: "Certificate", about: "The N-565 replaces a naturalization or citizenship certificate.", said: ["replace certificate", "lost naturalization certificate"] },
  "N-336": { tail: "Appeal", about: "The N-336 asks for a hearing after USCIS denies citizenship.", said: ["citizenship denial hearing"] },
};

/** A form's tracker address, or null when it has no tracker. */
export const trackerHref = (form: string): string | null => (TRACKER_FACES[form] ? `/uscis-case-status/${form.toLowerCase()}` : null);

/** "I-765 (EAD)", the form as its tracker's heading and title name it. */
export function trackerName(form: string): string {
  const tag = TRACKER_FACES[form]?.tag;
  return tag ? `${form} (${tag})` : form;
}

/** The tracker's title, the words people type first. */
export function trackerTitle(form: string): string {
  const tail = TRACKER_FACES[form]?.tail;
  return `${trackerName(form)} Case Status Tracker${tail ? `: ${tail}` : ""}`;
}

/** The tracker forms in the order the list of forms groups them. */
export const TRACKER_FORMS: readonly string[] = FORM_GROUPS.flatMap((g) => g.forms).filter((f) => TRACKER_FACES[f]);
