/**
 * What each USCIS case status means, grouped the way our USCIS sample reads them (generated Nov 25 2026 from the
 * sample's own status groups; USCIS's titles are its public wording). The page /uscis-case-statuses draws it.
 */
export interface UscisStatusGroup {
  key: string;
  name: string;
  means: string;
  next: string;
  titles: readonly string[];
  /** The guide that says what can be done, where one does. */
  guide?: { href: string; title: string };
}

const DECISION_GUIDE = { href: "/guides/i-290b-appeal-or-motion", title: "Appeal or motion on Form I-290B" };

export const USCIS_STATUS_GROUPS: readonly UscisStatusGroup[] = [
  {
    key: "waiting",
    name: "Still in progress",
    means: "USCIS has the case and hasn't decided. Fingerprints, a review, an interview and a move to another office are all steps on the way.",
    next: "Nothing is due from you unless a notice asks for something. Keep the receipt notice and watch the mail.",
    titles: [
      "Biometrics Appointment Was Scheduled",
      "Cancellation Notice for Request for Additional Evidence",
      "Case Is Being Actively Reviewed By USCIS",
      "Case Is Pending at a Local Office",
      "Case Migrated To ELIS",
      "Case Remains Pending",
      "Case Required USCIS To Send A Notice",
      "Case Transferred And New Office Has Jurisdiction",
      "Case Transferred To Another Office",
      "Case Was Changed To A Premium Processing Case",
      "Case Was Received",
      "Case Was Received At Another USCIS Office",
      "Case Was Received and A Receipt Notice Was Sent",
      "Case Was Reopened",
      "Case Was Returned To USCIS By The Executive Office for Immigration Review",
      "Case Was Submitted For Quality Review Based On An Approval Recommendation",
      "Case Was Transferred And A New Office Has Jurisdiction",
      "Case Was Updated To Show Fingerprints Were Taken",
      "Case Was Updated To Show That No One Appeared for In-Person Processing",
      "Case is Ready to Be Scheduled for An Interview",
      "Correspondence Was Received And USCIS Is Reviewing It",
      "DACA Renewal Converted To Initial",
      "Department of State Sent Case to USCIS For Review",
      "Eligibility Notice Was Mailed",
      "Expedite Request Approved",
      "Expedite Request Denied",
      "Fees Were Waived",
      "Fingerprint Fee Was Received",
      "Immigration Parole Fee Notice Issued",
      "Interview Cancelled",
      "Interview Cancelled And Notice Ordered",
      "Interview Was Completed And My Case Must Be Reviewed",
      "Interview Was Scheduled",
      "Issue with Payment",
      "Notice Explaining USCIS' Actions Was Mailed",
      "Premium Processing Clock Started for My Case",
      "Premium Processing Clock Was Restarted for My Case",
      "Premium Processing Clock Was Stopped For My Case",
      "Premium Processing Fee Will Be Refunded",
      "Request For Premium Processing Services Was Received",
      "Response Was Received And My Premium Processing Clock Was Restarted",
      "Response To USCIS' Notice of Intent Was Received",
      "Response To USCIS' Request For Evidence Was Received",
      "Response To USCIS' Request Was Received",
      "USCIS Is currently Processing the Case",
      "Visa Bulletin Not Current Or Case Held In Abeyance",
      "Withdrawal Request Received",
      "Application Was Received",
      "Application Is Pending",
      "Next Step Is Adjudication",
      "Next Step Is an Interview",
      "Interview Is Scheduled",
      "Request to Reschedule Was Received",
      "Interview Is Being Rescheduled",
      "Failure to Appear for Biometrics Appointment",
      "Failure to Appear for Interview",
      "Decision Is Pending",
    ],
  },
  {
    key: "rfe",
    name: "USCIS wants more evidence",
    means: "USCIS asked for evidence before deciding, or sent a notice of intent to deny, which gives a last chance to answer.",
    next: "Answer by the deadline printed on the notice. The case waits until USCIS has the reply.",
    titles: [
      "Notice of Intent to Deny Was Sent",
      "Request for Additional Evidence Was Sent",
      "Request for Initial Evidence Was Sent",
      "Request for Initial and Additional Evidence Was Mailed",
    ],
  },
  {
    key: "approved",
    name: "Approved",
    means: "USCIS approved the case, or a step that follows an approval happened, such as a card mailed or an oath ceremony scheduled.",
    next: "Watch the mail for the approval notice, and for the card or document if the form gives one. A card USCIS mailed should arrive within a few weeks.",
    titles: [
      "Advance Parole Document Was Produced",
      "Approval Case Decision Rendered",
      "Approved in Part/Notice Sent",
      "Card Destroyed",
      "Card Is Being Produced",
      "Card Is Being Returned to USCIS by Post Office",
      "Card Was Delivered To Me By The Post Office",
      "Card Was Destroyed",
      "Card Was Determined As Undeliverable By The Post Office",
      "Card Was Mailed To Me",
      "Card Was Picked Up By The United States Postal Service",
      "Card Was Produced",
      "Card Was Returned To USCIS",
      "Case Approval Was Certified By USCIS",
      "Case Approved",
      "Case Was Approved",
      "Case Was Approved And My Decision Was Emailed",
      "Case Was Approved And USCIS Notified The U.S. Consulate or Port of Entry",
      "Case Was Provisionally Approved",
      "Case Was Sent To The Department of State",
      "Certificate Of Naturalization Was Issued",
      "Document Destroyed",
      "Document Was Mailed",
      "Document Was Mailed To Me",
      "Document Was Returned As Undeliverable",
      "Document Was Returned To USCIS",
      "New Card Is Being Produced",
      "Oath Ceremony Notice Was Mailed",
      "Oath Ceremony Was Scheduled",
      "Oath Ceremony Will Be Scheduled",
      "Reentry Permit Was Produced",
      "Refugee Travel Document Was Produced",
      "Reminder Notice To Submit I-751",
      "Replacement Certificate Was Issued",
      "Special Immigrant Juvenile Deferred Action Granted",
      "Special Immigrant Juvenile Deferred Action Not Granted",
      "Special Immigrant Juvenile Form I-360 Approved With Deferred Action",
      "Travel Document Was Destroyed",
      "Travel Document Was Destroyed After USCIS Held It For 60 Days",
      "Travel Document Was Mailed",
    ],
  },
  {
    key: "denied",
    name: "Denied",
    means: "USCIS denied or terminated the case.",
    next: "The decision letter says why, and whether you can appeal or file a motion, and by when. The deadline is short, so read the letter the day you get one.",
    guide: DECISION_GUIDE,
    titles: [
      "Case Was Denied",
      "Case Was Denied Because No IMDAC Data",
      "Case Was Terminated",
      "Primary And Ancillary Benefits Were Denied",
      "Termination Notice Sent",
    ],
  },
  {
    key: "withdrawn",
    name: "Withdrawn or abandoned",
    means: "The case was withdrawn by whoever filed, or USCIS treated the case as abandoned, for example after missed fingerprint appointments.",
    next: "A withdrawn case is over. To go on, the form usually has to be filed again.",
    titles: [
      "Abandoned for Other Reasons",
      "Abandoned for Undeliverable Requests to Appear for Fingerprinting",
      "Case Was Withdrawn",
      "Withdrawal Acknowledgement Notice Was Sent",
    ],
  },
  {
    key: "closed",
    name: "Closed or dismissed",
    means: "USCIS closed the case without approving it, closed the case administratively, or dismissed an appeal or motion.",
    next: "The notice says why. A case closed because the benefit came another way needs nothing more.",
    titles: [
      "Appeal Dismissed by AAO",
      "Appeal/Motion Was Dismissed",
      "Case Administratively Closed",
      "Case Closed Benefit Received By Other Means",
      "Case Was Administratively Closed",
      "Case Was Closed",
      "I-131 Automatically Terminated",
      "Application Was Closed",
    ],
  },
  {
    key: "revoked",
    name: "Revoked, or a notice of intent to revoke",
    means: "USCIS approved the case and later revoked the approval, or sent a notice of intent to revoke the approval.",
    next: "A notice of intent to revoke gives a deadline to answer. Answer in time, and ask a lawyer.",
    guide: DECISION_GUIDE,
    titles: [
      "Case Approval Was Revoked",
      "Case Was Automatically Revoked",
      "I-765 Automatically Revoked",
      "Intent to Revoke Notice Was Issued",
      "Intent to Revoke Notice Was Sent",
      "Notice Of USCIS' Intent To Terminate My Status Was Mailed",
      "Revocation Notice Was Issued",
      "Revocation Notice Was Sent",
      "TPS Country Designation Terminated by FRN",
      "Withdrawal Notice Was Sent",
    ],
  },
  {
    key: "rejected",
    name: "Rejected, so never filed",
    means: "USCIS sent the filing back unaccepted, most often for a wrong fee, a missing signature or an old version of the form.",
    next: "Fix what the rejection notice names and send the filing again. A rejected filing has no place in line.",
    titles: [
      "Case Rejected Because I Sent An Incorrect Fee",
      "Case Rejected Because The Version Of The Form I Sent Is No Longer Accepted",
      "Case Rejected For Form Not Signed And Incorrect Form Version",
      "Case Rejected For Incorrect Fee And Form Not Signed",
      "Case Rejected For Incorrect Fee And Incorrect Form Version",
      "Case Rejected For Incorrect Fee, Payment Not Signed And Incorrect Form Version",
      "Case Was Rejected",
      "Case Was Rejected Because I Did Not Sign My Form",
      "Case Was Rejected Because It Was Improperly Filed",
      "Form G-28 Was Rejected Because It Was Improperly Filed",
      "Parole-based I-765, Application for Employment Authorization rejected, and fee returned",
      "Petition/Application Was Rejected For Insufficient Funds",
      "Reject After Ingest",
      "Request Was Rejected",
      "Application Was Not Accepted",
      "Application Was Not Accepted Online",
    ],
  },
  {
    key: "decided",
    name: "Decided, outcome in the letter",
    means: "USCIS decided the case, but this status doesn't say which way.",
    next: "The decision letter says the outcome. Look in the mail or in your USCIS online account.",
    titles: [
      "Review Was Completed And Decision Issued",
      "Decision Was Mailed",
      "Decision Was Picked Up",
    ],
  },
  {
    key: "no-reading",
    name: "Says nothing about where the case stands",
    means: "A notice was resent, returned by the post office, or a detail like a name or date of birth was updated. None of these tells you where the case stands.",
    next: "Nothing to do unless the notice asks for something. A notice the post office returned may mean USCIS has an old address.",
    titles: [
      "Date of Birth Was Updated",
      "Duplicate Notice Was Mailed",
      "Fee Refund Was Mailed",
      "Name Was Updated",
      "Notice Was Returned To USCIS Because The Post Office Could Not Deliver It",
      "Status Is Not Available Online",
    ],
  },
];

// Read against USCIS's own pages on Dec 21 2026: the biometric services appointment, naturalization ceremonies, how to
// track delivery of its notices and documents, and Form I-751.
/** What to do about a card or document the post office sent back, one that was destroyed after that, an approval that
 * ended, and a name or birth date USCIS changed. */
const RETURNED = "USCIS may have an old address. Correct the address in your USCIS online account, then contact the USCIS Contact Center so the mail can go out again.";
const DESTROYED = "Contact the USCIS Contact Center. The approval stands, but what USCIS mailed was destroyed after delivery failed, and USCIS generally asks for a new form before making another.";
const REVOKED = "The approval has ended. The notice says why, and whether you can appeal or file a motion, and by when. Ask a lawyer before that day.";
const UPDATED = "Nothing, unless you didn't ask for the change. Then contact the USCIS Contact Center.";
// The asylum lines were read against USCIS's asylum interview and process pages and ASAP's list on Dec 27 2026.
// 8 CFR 208.10 excuses a missed appointment whose notice never went to the address USCIS had on file.
const OLD_ADDRESS = "If the notice went to an old address though you'd told USCIS the new one, say so and show proof.";
const CARD_COMING = "Watch the mail for the card. If no card comes within a few weeks, look for the tracking number in your USCIS online account.";
const DECISION_LETTER = "Read the decision letter, which says whether USCIS granted or denied asylum, or sent the case to immigration court.";

/**
 * The statuses whose "what to do" isn't their group's: an appointment to go to, a fee to pay, a card that came back.
 * The group's line is for the rest, so a status that asks something of the person never reads "nothing is due".
 */
const STATUS_NEXT: Readonly<Record<string, string>> = {
  "Biometrics Appointment Was Scheduled": "Go on the day and time the notice gives, with the notice and a photo ID. If you can't, ask for another day in your USCIS online account at least 12 hours before.",
  "Interview Was Scheduled": "Go on the day and time the notice gives, with the notice, a photo ID and the original papers listed there.",
  "Case Was Updated To Show That No One Appeared for In-Person Processing": "Contact USCIS right away: a missed appointment can end the case. Write to the office on the notice to say why you missed the appointment, with papers as proof.",
  "Card Was Delivered To Me By The Post Office": "Check the name, the dates and the category printed there. If anything is wrong, contact the USCIS Contact Center.",
  "Interview Cancelled": "Wait for USCIS to schedule the interview again. A new notice comes in the mail.",
  "Eligibility Notice Was Mailed": "Read the notice. The status alone doesn't say what the notice covers, and isn't an approval.",
  "Interview Cancelled And Notice Ordered": "Watch the mail and your USCIS online account for the notice, which says what happens next.",
  "Notice Of USCIS' Intent To Terminate My Status Was Mailed": "USCIS intends to end a status you have. The notice says why and by when to answer. Answer in time, and ask a lawyer before that day.",
  "Immigration Parole Fee Notice Issued": "Pay the fee before the deadline on the notice.",
  "Issue with Payment": "Contact the USCIS Contact Center about the payment.",
  "Case Required USCIS To Send A Notice": "Watch the mail and your USCIS online account for the notice, and answer by the deadline if USCIS asks for something.",
  "Notice Explaining USCIS' Actions Was Mailed": "Wait for the notice, which says what USCIS did and whether you have to do anything.",
  "Premium Processing Clock Was Stopped For My Case": "USCIS usually stops the clock when asking for something. Look in the mail and your USCIS online account for a notice, and answer by the deadline.",
  "DACA Renewal Converted To Initial": "Ask a lawyer. USCIS handles a first request differently from a renewal.",
  "Withdrawal Request Received": "Nothing, unless you didn't ask to withdraw. Then contact the USCIS Contact Center.",
  "Withdrawal Acknowledgement Notice Was Sent": "Nothing, unless you didn't ask to withdraw. Then contact the USCIS Contact Center.",
  "Oath Ceremony Was Scheduled": "Go on the day and time the notice gives, with the notice (Form N-445) filled in and your green card, which you hand in there.",
  "Oath Ceremony Will Be Scheduled": "Watch the mail and your USCIS online account for the ceremony notice, which gives the day and place.",
  "Oath Ceremony Notice Was Mailed": "Read the notice for the day and place, and bring the notice with you.",
  "Certificate Of Naturalization Was Issued": "Check the name and dates on the certificate. If anything is wrong, contact USCIS.",
  "Replacement Certificate Was Issued": "Check the name and dates on the certificate. If anything is wrong, contact USCIS.",
  "Card Is Being Produced": CARD_COMING,
  "New Card Is Being Produced": CARD_COMING,
  "Card Was Produced": CARD_COMING,
  "Reminder Notice To Submit I-751": "File Form I-751 in the 90 days before the two-year green card expires.",
  "Case Was Sent To The Department of State": "The case goes to the State Department's National Visa Center. Watch your email and mail for the welcome letter.",
  "Case Was Approved And USCIS Notified The U.S. Consulate or Port of Entry": "The consulate takes over from here. For a green card, wait for the National Visa Center's letter. For a work or fiancé(e) visa, follow the consulate's own steps.",
  "Special Immigrant Juvenile Deferred Action Not Granted": "Read the notice, and ask a lawyer about the next step. This is a separate decision from the one on the I-360.",
  "Special Immigrant Juvenile Deferred Action Granted": "Read the notice for how long the approval lasts and what you can file next.",
  "Card Is Being Returned to USCIS by Post Office": RETURNED,
  "Card Was Determined As Undeliverable By The Post Office": RETURNED,
  "Card Was Returned To USCIS": RETURNED,
  "Document Was Returned As Undeliverable": RETURNED,
  "Document Was Returned To USCIS": RETURNED,
  "Notice Was Returned To USCIS Because The Post Office Could Not Deliver It": RETURNED,
  "Card Destroyed": DESTROYED,
  "Card Was Destroyed": DESTROYED,
  "Document Destroyed": DESTROYED,
  "Travel Document Was Destroyed": DESTROYED,
  "Travel Document Was Destroyed After USCIS Held It For 60 Days": DESTROYED,
  "Case Approval Was Revoked": REVOKED,
  "Case Was Automatically Revoked": REVOKED,
  "I-765 Automatically Revoked": REVOKED,
  "Revocation Notice Was Issued": REVOKED,
  "Revocation Notice Was Sent": REVOKED,
  "TPS Country Designation Terminated by FRN": "The Federal Register notice gives the day the protection ends. Ask a lawyer before that day what else you can file.",
  "Form G-28 Was Rejected Because It Was Improperly Filed": "Ask your attorney to file the G-28 again, the form that names your attorney.",
  "Request Was Rejected": "Wait for the rejected filing to come back, then go over the papers with an attorney before you file again.",
  "Duplicate Notice Was Mailed": "Nothing. This is a second copy of a notice USCIS already sent.",
  "Name Was Updated": UPDATED,
  "Date of Birth Was Updated": UPDATED,
  "Next Step Is Adjudication": "Nothing is due unless a notice asks for something. You can still send evidence until USCIS decides.",
  "Interview Is Scheduled": "Go on the day and time the interview notice gives, with the notice, a photo ID and the original papers. Bring an interpreter if you don't speak English.",
  "Request to Reschedule Was Received": "Wait for USCIS's written answer. Until the answer says the interview is moved, plan to go on the original day.",
  "Interview Is Being Rescheduled": "Watch the mail for the new interview notice.",
  "Failure to Appear for Biometrics Appointment": `Ask for a new appointment within 10 days of the missed one, with proof of exceptional circumstances, or USCIS can dismiss the application or send the case to immigration court. ${OLD_ADDRESS}`,
  "Failure to Appear for Interview": `Call the USCIS Contact Center at 1-800-375-5283 and ask to reschedule within 10 days of the missed date, with proof of exceptional circumstances. Otherwise USCIS can dismiss the application or send the case to immigration court. ${OLD_ADDRESS} Ask a lawyer, above all if you came to the US as a child on your own: a different rule covers you.`,
  "Case Was Provisionally Approved": "Follow the instructions in the approval notice USCIS sent.",
  "Application Was Closed": "Read the notice USCIS mailed, which says why. A closed case can have been dismissed or sent to immigration court, so read the notice the day you get one and ask a lawyer.",
  "Decision Was Mailed": DECISION_LETTER,
  "Decision Was Picked Up": DECISION_LETTER,
  "Status Is Not Available Online": "Check again later. If nothing changes, ask the USCIS Contact Center.",
};

/** What to do at a status, in USCIS's own title: its own line, or its group's; null for a title in no group. */
export function whatToDo(title: string): string | null {
  return STATUS_NEXT[title] ?? USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title))?.next ?? null;
}

/** Whether a status says USCIS sent the filing itself back, so it was never filed: an attorney's form (G-28) isn't it. */
export function filingRejected(status: unknown): boolean {
  const title = uscisStatusTitle(status);
  return !!title && !title.startsWith("Form G-28") && !!USCIS_STATUS_GROUPS.find((g) => g.key === "rejected")?.titles.includes(title);
}

/** A status's place on /uscis-case-statuses. */
export const statusAnchor = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Whether an address names one of USCIS's statuses, with a page of its own or only a place on the list. */
export const isStatusAnchor = (slug: string): boolean => USCIS_STATUS_GROUPS.some((g) => g.titles.some((t) => statusAnchor(t) === slug));

/** The wordings only an asylum application (Form I-589) shows, in the order a case goes. */
export const ASYLUM_TITLES: readonly string[] = [
  "Application Was Received",
  "Application Is Pending",
  "Next Step Is Adjudication",
  "Next Step Is an Interview",
  "Interview Is Scheduled",
  "Request to Reschedule Was Received",
  "Interview Is Being Rescheduled",
  "Failure to Appear for Biometrics Appointment",
  "Failure to Appear for Interview",
  "Decision Is Pending",
  "Decision Was Mailed",
  "Decision Was Picked Up",
  "Application Was Closed",
  "Application Was Not Accepted",
  "Application Was Not Accepted Online",
];

/** A status explained by a section of a guide rather than a page of its own. */
export const STATUS_ELSEWHERE: Readonly<Record<string, string>> = {
  "Next Step Is Adjudication": "/guides/asylum-sent-to-court-without-an-interview#what-does-next-step-is-adjudication-mean",
};

/** Where a status is explained: its guide section, else its own page, which opens its place on the list when it has none. */
export const statusPath = (title: string): string => STATUS_ELSEWHERE[title] ?? `/uscis-case-statuses/${statusAnchor(title)}`;

/** A status's own line, apart from its group's; null when the group's is all there is to say. */
export const ownNext = (title: string): string | null => STATUS_NEXT[title] ?? null;

const TITLE_BY_WORDS: ReadonlyMap<string, string> = new Map(
  USCIS_STATUS_GROUPS.flatMap((g) => g.titles.map((t) => [t.toLowerCase(), t] as const)),
);

/**
 * A status in USCIS's own words, as its list of case statuses above names it ("Case Was Received"), whatever its
 * casing and spacing; null for any other words. What's kept of a person's own USCIS account takes a status only this
 * way (src/lib/uscis/scrub.ts, convex/lib/uscisAccountReads.ts), so a sentence that names someone never passes for one.
 */
export function uscisStatusTitle(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 200) return null;
  return TITLE_BY_WORDS.get(raw.trim().replace(/\s+/g, " ").toLowerCase()) ?? null;
}

/** A group's statuses that have their own line, one entry per instruction with every wording it covers. */
export function askingLines(titles: readonly string[]): { next: string; titles: string[] }[] {
  const by = new Map<string, string[]>();
  for (const t of titles) {
    const next = ownNext(t);
    if (next) by.set(next, [...(by.get(next) ?? []), t]);
  }
  return [...by].map(([next, ts]) => ({ next, titles: ts }));
}

/** Every status given its own line, for the test that holds each one to a listed title. */
export const STATUSES_WITH_OWN_LINE: readonly string[] = Object.keys(STATUS_NEXT);
