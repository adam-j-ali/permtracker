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
}

export const USCIS_STATUS_GROUPS: readonly UscisStatusGroup[] = [
  {
    key: "waiting",
    name: "Still in progress",
    means: "USCIS has the case and hasn't decided it. Fingerprints, a review, an interview and a move to another office are all steps on the way.",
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
      "Expedite Request Approved",
      "Expedite Request Denied",
      "Fees Were Waived",
      "Fingerprint Fee Was Received",
      "Immigration Parole Fee Notice Issued",
      "Interview Cancelled",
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
      "USCIS Is currently Processing the Case",
      "Visa Bulletin Not Current Or Case Held In Abeyance",
      "Withdrawal Request Received",
    ],
  },
  {
    key: "rfe",
    name: "USCIS wants more evidence",
    means: "USCIS asked for evidence before it decides, or sent a notice of intent to deny, which gives a last chance to answer.",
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
    next: "Watch for the card or the document in the mail. A card USCIS mailed should arrive within a few weeks.",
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
    means: "USCIS denied the case, or terminated it.",
    next: "The decision letter says why, and whether you can appeal or file a motion, and by when. The deadline is short, so read it the day it comes.",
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
    means: "The case was withdrawn by whoever filed it, or USCIS treated it as abandoned, for example after missed fingerprint appointments.",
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
    means: "USCIS closed the case without approving it, closed it administratively, or dismissed an appeal or motion.",
    next: "The notice says why. A case closed because the benefit came another way needs nothing more.",
    titles: [
      "Appeal/Motion Was Dismissed",
      "Case Administratively Closed",
      "Case Closed Benefit Received By Other Means",
      "Case Was Administratively Closed",
      "Case Was Closed",
      "I-131 Automatically Terminated",
    ],
  },
  {
    key: "revoked",
    name: "Revoked, or a notice of intent to revoke",
    means: "USCIS approved the case and later revoked the approval, or sent a notice saying it intends to revoke it.",
    next: "A notice of intent to revoke gives a deadline to answer. Answer it in time, and ask a lawyer.",
    titles: [
      "Case Approval Was Revoked",
      "Case Was Automatically Revoked",
      "I-765 Automatically Revoked",
      "Intent to Revoke Notice Was Issued",
      "Intent to Revoke Notice Was Sent",
      "Revocation Notice Was Issued",
      "Revocation Notice Was Sent",
      "TPS Country Designation Terminated by FRN",
      "Withdrawal Notice Was Sent",
    ],
  },
  {
    key: "rejected",
    name: "Rejected, so never filed",
    means: "USCIS sent the filing back without accepting it, most often for a wrong fee, a missing signature or an old version of the form.",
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
    ],
  },
  {
    key: "decided",
    name: "Decided, outcome in the letter",
    means: "USCIS decided the case, but this status doesn't say which way.",
    next: "The decision letter says the outcome. Look in the mail or in your USCIS online account.",
    titles: [
      "Review Was Completed And Decision Issued",
    ],
  },
  {
    key: "no-reading",
    name: "Says nothing about where it stands",
    means: "A notice was resent, returned by the post office, or a detail like a name or date of birth was updated. None of these tells you where the case stands.",
    next: "Nothing to do unless the notice asks for something. A notice the post office returned may mean USCIS has an old address.",
    titles: [
      "Date of Birth Was Updated",
      "Duplicate Notice Was Mailed",
      "Fee Refund Was Mailed",
      "Name Was Updated",
      "Notice Was Returned To USCIS Because The Post Office Could Not Deliver It",
    ],
  },
];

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
