/**
 * What to do at a status, for the person who filed this form. statusGroups.ts has each status's line for any form; this
 * is where a form makes it wrong: an I-140's notices go to the employer, an I-130 is appealed to the Board of
 * Immigration Appeals, an approved I-526E mails no card.
 *
 * The rules, read on Tuesday, December 29 2026 (Cornell's copy of 8 CFR, and USCIS's own page for each form):
 *  - I-130, 8 CFR 204.2(a)(3) and 1003.3(a)(2): the petitioner appeals on Form EOIR-29, "directly with the DHS office
 *    ... within 30 days of the service of the decision", filed only once "it is received".
 *    https://www.law.cornell.edu/cfr/text/8/1003.3
 *  - I-140 and I-360, 8 CFR 204.5(n)(2) and 204.2(c)(3)(ii): an appeal. I-526E, 204.6(k): "the right to appeal".
 *    I-129, 214.2(h)(12)(i); I-129F, 214.2(k)(4); N-600, 341.5(d); N-600K, 322.5(b); N-565, 343a.1: an appeal under
 *    part 103, 30 days, 33 when mailed (103.3(a)(2)(i), 103.8(b)). https://www.law.cornell.edu/cfr/text/8/103.3
 *  - I-485, 245.2(a)(5)(ii): no appeal, and it can be renewed before an immigration judge; but a T or U visa holder's
 *    may go to the AAO (245.23(i), 245.24(f)(2)). https://www.law.cornell.edu/cfr/text/8/245.24
 *  - I-131, 223.2(g): an appeal for "a reentry permit or refugee travel document" alone, never advance parole.
 *  - I-360, 204.2(b): a widow or widower appeals under "8 CFR 3.3", now the Board's 1003.3.
 *  - No appeal: I-90 (264.5(f)),
 *    I-751 (216.4(d)(2)), I-829 (216.6(d)(2), "the alien may seek review" in removal proceedings), I-765
 *    (274a.13(c)), I-539 (248.3(g)), I-730 (208.21(e)). A motion, 103.5(a)(1)(i): 30 days.
 *  - I-601A, 212.7(e)(11): no appeal and no motion. I-821D, 236.23(c)(3): neither. (e)(12): an approved waiver "does
 *    not take effect" before the visa interview abroad. https://www.law.cornell.edu/cfr/text/8/212.7
 *  - N-336, 8 CFR 336.9(b): a petition for review in district court "within a period of not more than 120 days after
 *    the USCIS final determination". https://www.law.cornell.edu/cfr/text/8/336.9
 *  - I-129F, 8 CFR 214.2(k)(5): an approval "shall be valid for a period of four months", and can be revalidated.
 *    https://www.law.cornell.edu/cfr/text/8/214.2
 */
import { USCIS_STATUS_GROUPS, ownNext, whatToDo } from "@/lib/uscis/statusGroups";

/** The forms whose notices go to the employer or the employer&apos;s lawyer, not the worker they're about. */
export const EMPLOYER_FILED: ReadonlySet<string> = new Set(["I-129", "I-140"]);

/**
 * What a denial can be taken to; a form not named here can be appealed or reopened. "letter": a motion for sure, and an
 * appeal only for some of the form's applications, which the receipt can't tell apart.
 */
export type DenialReview = "appeal" | "motion" | "letter" | "hearing" | "board" | "court" | "none";

const REVIEW: Readonly<Record<string, DenialReview>> = {
  "I-130": "board",
  "I-485": "letter",
  "I-131": "letter",
  "I-90": "motion",
  "I-751": "motion",
  "I-829": "motion",
  "I-765": "motion",
  "I-539": "motion",
  "I-730": "motion",
  "I-601A": "none",
  "I-821D": "none",
  "I-589": "none",
  "N-400": "hearing",
  "N-336": "court",
};

export const denialReviewOf = (form: string): DenialReview => REVIEW[form] ?? "appeal";

/** The whole deadline after "within": who has to have it, and what a mailed decision or a closed day does to it. */
const IN_TIME = "within 30 days of the date on the decision (33 if it was mailed). A last day on a weekend or holiday moves to the next working day.";
/** The whole deadline for a hearing on a denied N-400 (Form N-336), after "within". */
export const HEARING_IN_TIME = "within 30 days of the day you got the decision (33 if it was mailed). A last day on a weekend or holiday moves to the next working day.";
const APPEAL = `USCIS must get an appeal or motion (Form I-290B) ${IN_TIME} The letter says which you have.`;
const A_MOTION = `USCIS must get a motion to reopen or reconsider (Form I-290B) ${IN_TIME}`;
const MOTION = `There's no appeal. ${A_MOTION}`;

const DENIED: Readonly<Record<string, string>> = {
  "I-140": `The employer or the employer's lawyer acts on this, or you if you filed for yourself. ${APPEAL}`,
  "I-129": `The employer or the employer's lawyer acts on this. ${APPEAL} Ask a lawyer now whether you can stay.`,
  "I-130": "Whoever filed can appeal to the Board of Immigration Appeals (Form EOIR-29), which USCIS must get within 30 days of the decision. A last day on a weekend or holiday moves to the next working day. A new I-130 can be filed too.",
  "I-131": `A denied reentry permit or refugee travel document can be appealed, and a denied advance parole can't. USCIS must get that appeal, or a motion (Form I-290B), ${IN_TIME}`,
  "I-360": `${APPEAL} A widow or widower appeals to the Board of Immigration Appeals instead (Form EOIR-29).`,
  "I-485": `There's usually no appeal, and the letter says if there is. ${A_MOTION} An immigration judge can look at the application again if you're put in removal proceedings. See a lawyer now.`,
  "I-539": `${MOTION} Your stay may already be over, so ask a lawyer now.`,
  "I-751": `${MOTION} An immigration judge can also review the decision. See a lawyer now.`,
  "I-829": `${MOTION} An immigration judge can also review the decision. See a lawyer now.`,
  "I-589": "Read the decision letter, which says whether the case goes to immigration court, where a judge can decide again.",
  "I-601A": "There's no appeal or motion. A new I-601A can be filed. Talk to a lawyer first.",
  "I-821D": "There's no appeal or motion. You can ask again with a new I-821D, after talking to a lawyer.",
  "N-400": `USCIS must get a hearing request (Form N-336) ${HEARING_IN_TIME}`,
  "N-336": "The next step is federal district court, within 120 days of USCIS's final decision. See a lawyer now.",
};

/** The titles that say the case was approved, apart from those about a card, a document or a ceremony. */
export const APPROVAL_TITLES: ReadonlySet<string> = new Set([
  "Case Approved",
  "Case Was Approved",
  "Approval Case Decision Rendered",
  "Case Was Approved And My Decision Was Emailed",
  "Case Approval Was Certified By USCIS",
  "Approved in Part/Notice Sent",
]);

/** An approval of a form whose next step isn't "a card comes in the mail". */
const APPROVED: Readonly<Record<string, string>> = {
  "I-485": "Watch the mail for the approval notice and your green card.",
  "I-140": "The approval notice goes to the employer or the employer's lawyer, or to you if you filed for yourself. There's no card. Next, watch your priority date in the visa bulletin.",
  "I-130": "This gives no card or status by itself. Once a visa number is open, your relative files an I-485 in the US or waits for the National Visa Center abroad.",
  "I-129": "The approval notice goes to the employer or the employer's lawyer, so ask for a copy. From outside the US, you usually get a visa at a consulate next.",
  "I-539": "Watch the mail for the approval notice, and check the new end date on the I-94 in the same envelope.",
  "I-765": "Watch the mail for the work permit card, which shows the days you can work.",
  "I-131": "Watch the mail for the document. With advance parole, don't leave the US before the document is in your hands.",
  "I-821D": "Watch the mail for the approval notice. The work permit comes as a separate card, from the I-765.",
  "I-129F": "The petition goes on to the National Visa Center and the consulate, where your fiancé or fiancée asks for the K-1 visa. The approval lasts four months and can be extended.",
  "I-360": "There's no card from this form. The notice says what comes next, often an I-485 once a visa number is open.",
  "I-824": "USCIS does what you asked, such as sending the approval to a consulate. There's no card.",
  "I-290B": "Read the decision. A granted appeal or motion can send the case back to be decided again.",
  "I-601A": "This is no visa or status. You still go to the visa interview abroad, and the waiver takes effect only if the officer finds you otherwise eligible.",
  "I-526E": "There's no card from this form. Once a visa number is open, you ask for a visa at a consulate or file an I-485 in the US.",
  "I-730": "A relative abroad is called to a consulate next. One in the US should watch the mail for the notice.",
  "N-400": "You're not a citizen yet. Watch for the oath ceremony notice: you become one when you take the oath.",
  "N-600": "Watch the mail for the notice about the certificate and any oath ceremony.",
  "N-600K": "Watch the mail for the notice. The child takes the oath in the US and gets the certificate there.",
  "N-565": "Watch the mail for the new certificate.",
  "N-336": "Read the decision. If USCIS reversed the denial, watch for the oath ceremony notice.",
};

/** A form's own line for one status, over any form's. */
const OWN: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  "I-290B": {
    "Appeal/Motion Was Dismissed": "The appeal or motion didn't succeed. The decision says why. Ask a lawyer what's left, which can be one motion or a court, and by when.",
  },
  "N-600": { "Oath Ceremony Was Scheduled": "Go on the day and time the notice gives, with the notice and your green card if you have one." },
  "N-600K": { "Oath Ceremony Was Scheduled": "Take the child on the day and time the notice gives, with the notice and the papers listed there." },
};

const FILER_WAITS = "Nothing is due unless a notice asks for something. Notices go to the employer or the employer's lawyer, so ask them to tell you when one comes.";
const FILER_ANSWERS = "The employer or the employer's lawyer answers by the deadline printed on the notice. Ask them what USCIS wants, since they may need your papers.";

/** What to do at a status for this form (`whatToDo` where the form changes nothing). */
export function whatToDoFor(form: string | null | undefined, title: string): string | null {
  if (!form) return whatToDo(title);
  const own = OWN[form]?.[title];
  if (own) return own;
  if (title === "Case Was Denied") return DENIED[form] ?? (denialReviewOf(form) === "motion" ? MOTION : APPEAL);
  if (APPROVAL_TITLES.has(title)) return APPROVED[form] ?? whatToDo(title);
  if (EMPLOYER_FILED.has(form) && !ownNext(title)) {
    const group = USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title))?.key;
    if (group === "waiting") return FILER_WAITS;
    if (group === "rfe") return FILER_ANSWERS;
  }
  return whatToDo(title);
}
