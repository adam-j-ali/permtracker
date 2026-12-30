/**
 * The regulations behind each date calculator, one list each: the calculator folds it under "The rules behind it",
 * and the API and the assistants send it beside their answer (src/lib/api/dateCalculations.ts).
 */
import { I751_FILING_WINDOW_DAYS, NOID_MAX_RESPONSE_DAYS, USCIS_MAIL_DAYS } from "@/lib/perm";

export const RFI_RULES = [
  "20 CFR 656.20(a)(2): the audit letter sets a date 30 days from the date of the letter.",
  "20 CFR 656.20(d): a request for information has no set number of days. DOL's letter prints the day.",
  "20 CFR 656.20: an application whose employer doesn't respond is denied, and the employer may be placed in supervised recruitment for up to two years.",
];

export const PWD_VALIDITY_RULES = [
  "20 CFR 656.40(c): a determination is valid for no less than 90 days and no more than one year, and the employer must file the application or begin recruitment inside that period.",
];

export const I751_RULES = [
  `8 CFR 216.4(a)(1): the joint petition is filed within the ${I751_FILING_WINDOW_DAYS}-day period immediately before the second anniversary of the day conditional residence began. That anniversary is the date under "Card expires."`,
  "USCIS, When to File Your Petition to Remove Conditions: its own calculator gives April 1, 2023 as the first day for a card that expires June 30, 2023. So the 90 days end the day before the card's date.",
  "8 CFR 216.4(a)(6): not filing in the window ends the conditional status. A late petition is taken only when the petitioner shows good cause in writing. 8 CFR 103.2(a)(7)(i): a petition is filed on the day USCIS receives it.",
  "USCIS, Removing Conditions on Permanent Residence Based on Marriage: a request to waive the joint filing can be made before or after the 90 days, and a child who got status more than 90 days after the parent files a separate I-751.",
];

export const GREEN_CARD_RENEWAL_RULES = [
  "8 CFR 264.5(b)(2): a permanent resident applies for a replacement card \"When the existing card will be expiring within six months\".",
  "USCIS, Replace Your Green Card: you must replace the card if it \"is either expired or will expire within the next six months\".",
  "Form I-90 instructions, item 2.f: \"If you use this reason, and your existing card will not expire within six months, your application may be denied.\"",
  "The rule doesn't count the six months in days. This page counts calendar months and gives the first day from which six months reach the card's date.",
  "8 CFR 264.5(d): a conditional resident whose card is expiring applies to have the conditions removed instead.",
];

export const N400_RULES = [
  "INA 334(a): an application may be filed up to 3 months before the applicant first meets the continuous residence requirement. 8 CFR 334.2(b) says 90 days, and USCIS counts 90 calendar days.",
  "USCIS Policy Manual, Volume 12, Part D, Chapter 6, Section D (current as of November 20, 2026): residence first complete on June 10, 2010 means the earliest filing day is March 12, 2010. The person isn't eligible until the full period is complete.",
  "Policy Manual, Volume 12, Part G, Chapter 3: on the three-year rule, the early filing covers the residence only. The three years of marital union, with a spouse who was a citizen throughout, must be complete when you file.",
  "Physical presence is counted separately: at least 30 months (913 days) of the five years, or 18 months (548 days) of the three, in the United States. So is living 3 months in your state or USCIS district, which may fall inside the 90 days (8 CFR 334.2(b)).",
];

export const N400_TRIP_RULES = [
  "USCIS Policy Manual, Volume 12, Part D, Chapter 4: the day you leave and the day you come back count as days in the United States.",
  "Policy Manual, Volume 12, Part D, Chapter 4 and Part G, Chapter 3: at least 913 days in the United States of the five years before filing, or 548 of the three on the marriage rule.",
  "Policy Manual, Volume 12, Part D, Chapter 3: an absence over 180 days and under a year is presumed to break continuous residence, which you can overcome with evidence. A year or more breaks it unless an approved Form N-470 preserved it.",
];

export const CAP_GAP_RULES = [
  "8 CFR 214.2(f)(5)(vi)(A): an F-1 student named in a timely filed, nonfrivolous H-1B cap petition asking for a change of status keeps the status and any OPT work authorization until April 1 of that fiscal year, or the approved petition's start date if earlier.",
  "8 CFR 214.2(f)(5)(vi)(B): the extension ends on the petition's rejection, denial, revocation or withdrawal, or the change of status being denied or withdrawn.",
  "April 1 since the H-1B modernization rule, 89 FR 103054, effective January 17, 2025. It was October 1 before.",
];

export const USCIS_RFE_RULES = [
  `8 CFR 103.2(b)(8)(iv): the notice states the deadline. A request for evidence gives at most twelve weeks, a notice of intent to deny at most ${NOID_MAX_RESPONSE_DAYS} days, and no more time may be granted.`,
  `8 CFR 103.8(b): when a notice is served by mail, ${USCIS_MAIL_DAYS} days are added, and service is complete on mailing. The USCIS Policy Manual (Volume 1, Part E, Chapter 6, Section F, current as of November 20, 2026) puts the longest at 87 days from the day USCIS mailed it.`,
  "8 CFR 1.2, Day: a period whose last day is a Saturday, Sunday or federal holiday runs to the end of the next day that's none of them. The Policy Manual applies it to a mailed response.",
  "Policy Manual tables: 30 days for the I-539 and the I-601A, and 84 for every other form. A naturalization applicant generally gets 30 (33 if mailed). 8 CFR 103.2(b)(13)(i): with no response by the date, the case may be denied.",
];

export const PERM_FILING_RULES = [
  "20 CFR 656.40(c): a wage determination is valid for 90 days to one year, and recruitment begins, or the application is filed, inside it.",
  "20 CFR 656.17(e): the recruitment steps run at least 30 and no more than 180 days before filing. One of a professional job's extra steps may fall inside the 30 days, and the others count from the day each began.",
  "20 CFR 656.10(d): the notice of filing stays posted for 10 consecutive business days.",
];

export const ANNUAL_ASYLUM_FEE_RULES = [
  "H.R. 1 adds an annual fee for each year an asylum application is pending, changed each fiscal year: 91 FR 62540 (October 1, 2026) sets fiscal year 2027's.",
];

/** What every calculated date carries, on the page and in an answer. */
export const DEADLINE_NOTICE = "Calculated estimate. Verify all dates with official DOL/USCIS sources and a licensed attorney.";

/** What the cap-gap answer says about its edge cases, on its page and from the API. */
export const CAP_GAP_NOTES = {
  noGap: "The OPT runs past the H-1B start, so there's no gap to bridge.",
  optEnded:
    "The OPT had ended by the day the petition was filed. The rule extends the student's status and the OPT work authorization the student holds. With the OPT over, there's none to extend. Ask the school's DSO what the record shows.",
  ends: "It ends at once if the petition, or the change of status in it, is rejected, denied, revoked or withdrawn.",
};
