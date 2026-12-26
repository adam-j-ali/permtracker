import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { EXTENSION_PRIORITY_PRIVACY_LINE, USCIS_READING_PRIVACY_LINE } from "../../../extension/src/uscis/policy";

/**
 * The lines approved on December 23 and 24 2026, word for word, each under the heading it belongs to. Their features wait for
 * their switches until this text is live, so a line cut or reworded here has to fail before a switch can go on.
 */
const plain = (s: string) =>
  s
    // A line break before a full stop isn't a space on the page.
    .replace(/\s*<\/a>\s+\./g, ".")
    .replace(/<a [^>]*>|<\/a>|<\/?strong>/g, "")
    .replace(/\{" "\}/g, " ")
    .replace(/" \+\s*"/g, "")
    .replace(/&apos;|&rsquo;|\u2019/g, "'")
    .replace(/&quot;|\\"/g, '"')
    .replace(/\s+/g, " ");
const read = (page: string) => plain(readFileSync(join(process.cwd(), `src/app/(site)/(public)/${page}/page.tsx`), "utf8"));
const PAGE = read("privacy");
const TERMS = read("terms");

/** The part of a page under one heading, up to the next. */
function under(page: string, heading: string): string {
  const at = heading.startsWith("id=") ? page.indexOf(heading) : page.search(new RegExp(`<h3[^>]*> ?${heading} ?</h3>`));
  expect(at, heading).toBeGreaterThan(-1);
  const next = page.slice(at + 4).search(/<h[23] /);
  return page.slice(at, next < 0 ? undefined : at + 4 + next);
}

const APPROVED: readonly (readonly [line: number, heading: string, text: string])[] = [
  [36, "Case Data", "We use the consulate only to estimate when your interview should be scheduled, from the State Department's public scheduling figures for that consulate, and to show you how long people there reported each step took"],
  [37, "id=\"community-timelines\"", "a request for evidence on the I-130 (the day it was dated and the day you answered), an I-129F for a fiancé(e), an O-1 petition and an I-751 (each filed and approved, and whether premium processing was used for the O-1), and an N-400 (filed, and the day of the oath)"],
  [38, "Case Data", ", before your annual asylum fee falls due"],
  [39, "Reviews", "This browser keeps a key for the last review you sent from it, so you can change its words later. New words wait until we've read them, and the words we approved before stay on the site until then. If we don't show the new words, we delete them."],
  [39, "id=\"cookies-local-storage\"", "the keys that let you change a timeline, a consulate report or a review you saved (see Section 2)"],
  [40, "Case Data", "What we don't collect: your exact location, payment or bank details, and medical records. Our analytics estimate a country or a city from your IP address (Section 7). A wage or a medical exam date is kept only if you add it to your case."],
  [40, "id=\"cases-you-share\"", "A case can hold details about other people, like a spouse, a child or a client. Sharing it shares their details too, so share it only with someone they'd be comfortable with."],
  [40, "id=\"thirdparty-services\"", "Two follow their own terms with what they receive: the AI providers that may use chat text to improve their services (Section 6), and Senja, which keeps its own copy of the reviews sent through its form before October 23, 2026."],
  [40, "id=\"thirdparty-services\"", "No data is sold, for money or anything else."],
  [41, "Case Data", ", and, if you turn it on for that case, to check its status with USCIS every hour and email you when it changes"],
  [42, "Case Data", "to show how many visas the State Department issued for that country in its newest month,"],
  [43, "id=\"community-timelines\"", "If our Chrome extension saved updates from your USCIS account, you can add them to the timeline you share. We copy only each update's day, form and code, never the receipt number, and only when you tick the box for it and press Save."],
  [44, "id=\"case-numbers\"", "Which USCIS updates you've seen. On a case with updates from your USCIS account, your browser keeps the days and codes it showed you last time, so the next visit can mark the new ones. It never keeps a receipt number there, we never receive the list, and signing out clears it."],
  [45, "id=\"searches-that-find-nothing\"", "When a search finds something, we never record its words"],
  [45, "id=\"searches-that-find-nothing\"", "The site keeps a list of questions it answers, such as \"How much is premium processing, and which forms have it?\" When you search and open one of those answers, we count which question on our list it was. We never record your words, or a date, form or place you typed with them."],
  [46, "id=\"email-alerts\"", "If you follow an employer's H-1B filings, we keep your email address and the employer, to email you after a week in which it filed new H-1B applications with the Labor Department. You can stop it from any email or your email settings."],
  [47, "Case Data", "For your spouse's or child's H-4 status, if you add it beside your H-1B: the receipt number of their Form I-539, and the days it was filed, its biometrics, any request for evidence and the answer, and its decision, if you enter them. We use them only to show the case's steps, to estimate its wait from the day it was filed and the times USCIS posts, to check its status with USCIS and to remind you when an answer is due. They're never in a firm's client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"],
  [48, "Case Data", "How a case was decided, if you enter it: for an asylum case, whether the asylum office granted it, denied it or referred it to an immigration judge; and for any case in immigration court, the date on the Notice to Appear, the day the judge decided it and what the judge decided. We use them only to show the case's steps, to count how long it has been open and the days toward your work permit, and to show the last day to ask the judge to reopen a case decided at a missed hearing. They're never in a firm's client page or the assistant. The asylum office's decision counts in the public figures only as \"Your Cases in the Public Figures\" describes, and the Notice to Appear and what a judge decided are never in them"],
  [49, "id=\"email-alerts\"", "If you follow an immigration court, we keep your email address, the court and the figures we last sent you for it, to email you when the immigration courts' monthly file shows its cases waiting or its median wait has moved. You can stop it from any email or your email settings"],
  [50, "Case Data", "For an immigrant visa refused at a consulate, if you enter them: the day it was refused and the ground of the law, such as public charge, unlawful presence or a crime. We use them only to show them on your case, the last day to send the consulate new evidence without a new fee, and whether the law allows a waiver of that ground. They're never in our public figures, a firm's client page or the assistant"],
  [52, "Case Data", "For a PERM case, if you enter them: the days a redetermination, a Center Director review or a BALCA review of the wage was asked for and answered, and what the answer was; and for supervised recruitment, the days DOL asked for the draft ad and the recruitment report, the days they're due and the days they were sent. We use them to show them on your case, and to put the last day for each next step in your deadlines, your calendars if you connect them, and the reminder emails you and anyone you chose for that case already get. They're never in a firm's client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"],
  [51, "Case Data", "On your own asylum case, if you enter them for a spouse or child you ask to join you: the receipt number of your Form I-730 and the days it was filed, approved or denied. We use them to show them on your case and to check the receipt with USCIS the way we check your other receipts, and we use the day asylum was granted to show the last day to file one. They're never in a firm's client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"],
  [53, "Case Data", "If you enter them: the day of your fingerprint appointment on an asylum case, the day of an I-130 interview on a family case, and the receipt number of a Form I-907 (premium processing). We use them only to show them on your case. If you connect a calendar and turn on Biometrics appointments or Interviews in Settings, the fingerprint appointment, your asylum interview and your I-130 interview go on that calendar too, until the case is decided. They're never in a firm's client page or the assistant, and we don't check the I-907's number with USCIS. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"],
  [53, "id=\"google-calendar-integration\"", ", an asylum case's fingerprint appointment and interview, and an I-130 interview"],
  [53, "id=\"google-calendar-integration\"", ", except on an asylum, TPS or DACA case, or when the name itself mentions one of those or a removal case"],
  [54, "Telegram Messages", ", with the priority date you're waiting on"],
  [55, "Timelines You Share", "a work permit that rests on a pending asylum case, on TPS or on parole (the days it was filed and approved and the card arrived, and whether it was a first card or a renewal), which we count only in a median over at least five people and never list or show by office, each with its dates"],
  [56, "Case Data", "We use them only to show your case's steps, to work out your work permit clock and the day your annual asylum fee is due, to remind you before your interview, and, if you turn it on for that case, to check its status with USCIS every hour and email you when it changes, to show the last day to file a Form I-730 after a grant, and, if you connect a calendar and turn on Interviews in Settings, to put your interview on it."],
  [57, "Case Data", "to show the case's steps and when each step may be decided, and remind you of its dates"],
  [58, "Case Data", "Your Monday email can also say what DOL did that week with the cases of the employers you follow by email and, if you manage cases for others, of the employers on your cases, which we find from their DOL case numbers. You can turn the Monday email off in Settings"],
  [59, "Case Data", "We use a receipt number only to show it on your case, to link it to the public status page you ask for, and to check its status with USCIS if you turn on its alerts (Section 18)"],
  [60, "Case Data", "For a PERM case: the job's code and the state where the job is, if you enter them, and the wage level and prevailing wage on DOL's wage determination, which you can enter or we can fill in from DOL's public file. We use them to show them on your case, with DOL's wage levels for that job in that state and the level it's likely to get. They're never on a firm's client page"],
  [61, "What Data Is Shared", "If you ask the assistant to invite someone to a case or to its deadline reminders, the email address you type, which goes to the AI providers below like the rest of your message"],
  [61, "id=\"reminder-recipients\"", "If the account holder asks for the invitation in the chat, we email that person only after the account holder presses Confirm on a card that shows the address, and the invitation then follows the same rules as one sent from the case's page."],
  [62, "id=\"cookies-local-storage\"", "the case number, receipt number or calculator dates you chose to save to an account, for up to 14 days, until you add them, discard them or sign out,"],
  [63, "id=\"cookies-local-storage\"", "so the case, receipt and visa bulletin boxes on our public pages can offer your own numbers, and a lookup's result can say the number is already on your case; the numbers come from your account each time a box or a result opens and are never kept in your browser"],
];

describe("the privacy lines approved on December 23 and 24 2026", () => {
  it.each(APPROVED)("line %i, %s: %s", (_line, heading, text) => {
    expect(under(PAGE, heading)).toContain(text);
  });

  it("names the shared timeline in the extension's reading line", () => {
    expect(USCIS_READING_PRIVACY_LINE).toContain("use them to show your cases, alert you to changes and, only if you tick the box for it, add their days, forms and codes to a timeline you share");
  });

  it("prints the extension's line in its part of the policy and on its own page", () => {
    expect(EXTENSION_PRIORITY_PRIVACY_LINE).toBe("When you sign in to the extension, a saved case also shows the priority date its visa bulletin line is counted from.");
    expect(under(PAGE, 'id="chrome-extension"')).toContain("{EXTENSION_PRIORITY_PRIVACY_LINE}");
    expect(read("extension")).toContain("${EXTENSION_PRIORITY_PRIVACY_LINE}");
  });

  it("replaced the two sentences the rest of the policy contradicted (line 59), leaving neither beside the new one", () => {
    expect(PAGE).toContain("Enabling Global Privacy Control in your browser opts you out of PostHog analytics (and replay, whenever it is on) and of Google Analytics. The only analytics left is Ahrefs Web Analytics (Section 13),");
    expect(PAGE).not.toContain("only to show it on your case and to link it");
    expect(PAGE).not.toContain("The only other analytics on the site");
  });

  it("names the visa count among the country of birth's uses, before the last one", () => {
    expect(under(PAGE, "Case Data")).toContain("restricts visas for people from that country, to show how many visas the State Department issued for that country in its newest month, and, on a case you share");
  });

  it("says in the Terms that the chat asks first, and where each tool is turned off", () => {
    expect(under(TERMS, "Consent to AI Data Processing")).toContain("The chat asks for your agreement before your first message. Until you choose \"I agree\", nothing you type there goes to an AI provider. What each provider does with it is in our Privacy Policy.");
    expect(under(TERMS, "Analytics & Session Recording")).toContain("Our Privacy Policy lists what each of these collects and how to turn off the ones you can.");
    expect(TERMS).not.toMatch(/By using (?:PERM Tracker|the Service), you consent to/);
  });

  it("is dated for them, or later, on both pages", () => {
    for (const page of [PAGE, TERMS]) {
      const m = /Last Updated: ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(page);
      expect(Date.parse(m![1]!)).toBeGreaterThanOrEqual(Date.parse("December 23, 2026"));
    }
  });
});
