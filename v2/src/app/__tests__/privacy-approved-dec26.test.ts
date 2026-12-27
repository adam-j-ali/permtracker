import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { VISA_READING_PRIVACY_LINE } from "../../../extension/src/visa/policy";

/**
 * The lines approved on December 26 2026, word for word, each under the heading it belongs to. Their features wait for
 * their switches until this text is live, so a line cut or reworded here has to fail before a switch can go on.
 */
const plain = (s: string) =>
  s
    // A line break before a full stop isn't a space on the page.
    .replace(/\s*<\/a>\s+\./g, ".")
    .replace(/<a [^>]*>|<\/a>|<\/?strong>/g, "")
    .replace(/<\/?KeepWhole>(\{" "\})?|\{" "\}/g, " ")
    .replace(/" \+\s*"/g, "")
    .replace(/&apos;|&rsquo;|\u2019/g, "'")
    .replace(/&quot;|\\"/g, '"')
    .replace(/\s+/g, " ");
const read = (page: string) => plain(readFileSync(join(process.cwd(), `src/app/(site)/(public)/${page}/page.tsx`), "utf8"));
const PAGE = read("privacy");

/** The part of a page under one heading, up to the next. */
function under(page: string, heading: string): string {
  const at = heading.startsWith("id=") ? page.indexOf(heading) : page.search(new RegExp(`<h3[^>]*> ?${heading} ?</h3>`));
  expect(at, heading).toBeGreaterThan(-1);
  const next = page.slice(at + 4).search(/<h[23] /);
  return page.slice(at, next < 0 ? undefined : at + 4 + next);
}

const APPROVED: readonly (readonly [line: number | string, heading: string, text: string])[] = [
  [64, "Case Data", "On a case of your own about TPS, DACA, citizenship, an O-1, an I-751 or a K-1, or a Form I-730 for your spouse or child, if you enter them: the day USCIS asked for more evidence, the day your answer is due, the day you sent it, and any title or notes kept with the request. We use them only to show them in your account, to keep an estimate of the wait right where we give one, and to remind you when your answer is due, by email and on any channel you turned on. We send those reminders only to you, never to someone else you've added to your reminders, and never to a calendar you connect. They're never in a firm's client page or the assistant. They count in the public figures only as \"Your Cases in the Public Figures\" describes"],
  [65, "Case Data", "If you enter them: a notice that USCIS means to deny a filing or take back an approval, with the day it came, the day your answer is due, the day you sent it, and any title or notes kept with it; and the day USCIS revoked a petition's approval, denied a work permit, a travel document or an H-2 petition, or the day the Department of Labor's appeals board (BALCA) decided. We use them to show them in your account, to work out where the case stands and the last day to appeal or ask USCIS to look again, to keep an estimate of the wait right where we give one, and to remind you when an answer to a notice is due, by email and on any channel you turned on. On an employer's or a family petition, they go where a request for evidence on that case goes: a notice's reminder also to someone you've added to your reminders and to a calendar you connect, the notices and days to the assistant when you ask it about the case, and it can save one for you when you ask, and to a client you share the case with. On a case of your own about asylum, TPS, DACA, citizenship, an O-1, OPT, an I-751, an H-4 or a K-1, they're for you alone: never someone else you've added, a calendar you connect, a firm's client page or the assistant. They're never in our public figures, except that a notice on an employer's or a family petition counts the case apart in the totals that show how accurate our estimates are, as a request for evidence does, and the day the appeals board decided counts as \"Your Cases in the Public Figures\" describes."],
  [66, "Reviews", "The same rating tapped in the app is kept with your address"],
  [66, "id=\"cookies-local-storage\"", "How many days you've used the app, counted up to three, and when we last asked you for a rating. These stay in your browser."],
  [67, "Telegram Messages", "For a certified PERM, /mine also shows the last day to file the I-140, as DOL printed it or counted from the day the PERM was certified, or that the I-140 was filed and on what day."],
  [68, "id=\"case-numbers\"", "When you press the button that checks a case with DOL now, we send DOL the case number only, and we keep only a daily count of these checks."],
  [71, "Timelines You Share", "If you give it, the day USCIS denied your I-140 or I-485. We use it in figures, such as how long a denial takes and how many petitions were denied. If you chose to show your timeline in the public lists, its row shows the denial too, as days from filing, never the date."],
  [72, "Timelines You Share", "If you give it, the day of an interview on your I-130. We use it for a figure of how long that interview takes to come. If you chose to show your timeline in the public lists, its row shows it too, as days from filing, never the date."],
  [73, "id=\"email-alerts\"", "If you follow an H-2B or CW-1 wage request or an H-2A job order, we also look in DOL's published records for the application that may follow it, and tell you once for each one we find, by the way you chose to follow it. We keep the case numbers we've told you about, so you aren't told twice"],
  [73, "Without an Account", "An H-2B or CW-1 wage request's keeps looking for the application that may follow it for up to a year, and a job order's for 90 days"],
  [73, "Telegram Messages", "An H-2B or CW-1 wage request's keeps looking for the application that may follow it for up to a year, and a job order's for 90 days"],
  [74, "Case Data", "If you add it, a case's visa status from the State Department's status page: the status, whether it's an immigrant or a K visa or another kind, the days that page says the case was created and last updated, the day you looked, whether you picked it or our Chrome extension read it, and each change. We use it to show it on your case, to tell you when what you save has changed, and to remind you once a week to look again while it can still change, for up to six months after your last look, which you can turn off in Settings. It stays out of the assistant, a case you share and our public figures. We delete it when you remove it, or delete the case or your account"],
  [75, "Timelines You Share", "For a case finishing abroad, if you add them: the day a consulate put your visa on hold under 221(g) and why, picked from a short list, the day you sent the documents it asked for, the day your passport came back with the visa and the day you entered the US. If you share from a saved case, we fill in the days it already holds for you to check first. We use them for the consular figures on the site, each over at least five cases, and to tell when two reports are the same case. If you chose to show your timeline in the public lists, its row shows these days too, as days from filing, never the dates, and never with the reason, your name or a case number"],
  [76, "id=\"how-we-use-your-information\"", "If your case is waiting on the National Visa Center, we compare the day it received your case, or the day you submitted your DS-260, with the dates the State Department posts each week, and tell you once, in the app and by email, when it reaches that day. You can turn the email off in Settings. It goes to you alone, never to anyone else your case's reminders are copied to"],
  [76, "id=\"how-we-use-your-information\"", "If you manage cases, your weekly summary also says how many of them are waiting on the National Visa Center"],
  [77, "What Data Is Shared", "System-generated context (the date and time, whether you're waiting on a case or managing cases, and the page you're on)."],
  [78, "Receipt alerts", "You can ask us to email you when USCIS changes the status of a receipt, or puts a newer date on the same status."],
  [78, "Receipt alerts", "We also keep the newest date USCIS prints under that status, and the last one we emailed you about."],
  [78, "Receipt alerts", "Why: only to email you when a status or its date changes"],
  ["clause", "Case Data", "nowhere else but the public figures, apart from the email described next."],
  ["clause", "Case Data", "The country of citizenship or birth on your own case. We use it to email you when a presidential proclamation that restricts visas adds or removes that country. You can turn this off in Settings."],
  ["clause", "Case Data", "Apart from that email, we use it only to show a caution"],
  ["clause", "Case Data", "people there reported each step took, apart from the email described next."],
  ["clause", "Case Data", "The consulate on your case. We use it to email you when people report immigrant visa interviews there again. You can turn this off in Settings."],
  ["signed in", "id=\"data-storage-security\"", "Signing out: when you're signed in, the app signs you out after 30 minutes without activity, and warns you two minutes before. If you tick \"Keep me signed in on this device\" when you sign in, it doesn't: you stay signed in on that device until you sign out, for up to 30 days. Leave it unticked on a computer other people use"],
  ["signed in", "id=\"cookies-local-storage\"", "Session Cookies: Essential for authentication and maintaining your login session. They end when you close your browser, or last up to 30 days if you ticked \"Keep me signed in on this device\". That choice is kept in your browser, in a cookie and in local storage, and signing out removes it"],
  ["open jobs", "id=\"email-alerts\"", "If you follow an employer's open jobs, we keep your email address, the employer, how often you want to hear, and the job title and state if you pick them, to email you when it posts new ones. You can stop it from any email or your email settings."],
  ["shared dates", "A Case a Law Firm Shares With You", "Once you accept, that case's dates also show in your own calendar, your Monday email and your account's search. Only you see them there, and you can turn the Monday email off in Settings"],
  ["email change", "Account Information", "One-time codes: to confirm your address, when you reset your password and when you change your email, we email you a one-time code. It works once and expires after 10 minutes"],
  ["email change", "id=\"data-retention-deletion\"", "Changing your email: when you change your account's email in Settings, we keep the old address for 7 days so the change can be undone from a link we send there. Then we delete it from our record of the change, and keep only the day you changed it while a Google sign-in from before the change still opens your account."],
];

describe("the privacy lines approved on December 26 2026", () => {
  it.each(APPROVED)("line %s, %s: %s", (_line, heading, text) => {
    expect(under(PAGE, heading)).toContain(text);
  });

  it("prints the visa status reading's line in the extension's part of the policy and on its own page", () => {
    expect(under(PAGE, 'id="chrome-extension"')).toContain("{VISA_READING_PRIVACY_LINE}");
    expect(read("extension")).toContain('["Your visa status", VISA_READING_PRIVACY_LINE]');
    expect(VISA_READING_PRIVACY_LINE).toContain("it never checks the page for you");
  });

  it("leaves no older sentence saying less than the new ones", () => {
    // An answer's reminder on an O-1 (line 64), a receipt's newer date (line 78) and the side the assistant is told (line 77).
    expect(PAGE).not.toContain("to remind you when an extension is due, and");
    expect(PAGE).not.toContain("only to email you when a status changes and");
    expect(PAGE).not.toContain("(the date and time, and the page you're on)");
  });

  it("never says the assistant is sent the Cases page's search words, which it isn't", () => {
    expect(PAGE).not.toContain("the words in the search box, the filters you picked");
  });
});
