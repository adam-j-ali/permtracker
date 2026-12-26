import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The lines approved on December 22 2026, word for word, each under the heading it belongs to (three end as the
 * December 26 text has them: privacy-public-figures.test.ts). Their features wait for
 * their switches until this text is live, so a line cut or reworded here has to fail before a switch can go on.
 */
const plain = (s: string) =>
  s
    .replace(/<\/?strong>/g, "")
    .replace(/" \+\s*"/g, "")
    .replace(/\\"/g, '"')
    .replace(/&apos;|&rsquo;|\u2019/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ");
const PAGE = plain(readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8"));

/** The part of the page under one heading, up to the next. */
function under(heading: string): string {
  const at = heading.startsWith("id=") ? PAGE.indexOf(heading) : PAGE.search(new RegExp(`<h3[^>]*> ?${heading} ?</h3>`));
  expect(at, heading).toBeGreaterThan(-1);
  const next = PAGE.slice(at + 4).search(/<h[23] /);
  return PAGE.slice(at, next < 0 ? undefined : at + 4 + next);
}

const APPROVED: readonly (readonly [heading: string, text: string])[] = [
  ["Case Data", "On a STEM OPT case, the days you handed your school your training plan, each report and each self-evaluation, if you enter them, to show which one is due next"],
  ["Case Data", "On your own OPT case, the day your OPT ends, the day you reach the limit on days without a job and the days your STEM reports are due, worked out from the dates you entered, to remind you of them by email and on any calendar you connect"],
  ["Case Data", "For an H-1B or H-2 case, the last day at the job, if you enter it, to count the days that may be left to stay, and the day of the Department of Labor's notice of deficiency and the day it was answered, to remind you of the answer day"],
  ["Case Data", "The receipt number of your own Form I-539, and the days it was filed, its biometrics, any request for evidence and your answer, and its decision, if you enter them, to check its status with USCIS and remind you when an answer is due"],
  ["Case Data", "For an asylum case in immigration court, the adjournment code of each hearing, the day a judge decided the case and the day a higher court sent it back, if you enter them, to count the days toward your work permit. They're never in our public figures, a firm's client page or the assistant"],
  ["When Turnstile Appears", "Review form and consulate report form: the check starts when you begin filling one in, and shows itself only when Cloudflare wants a click. If it can't run, what you send is still kept and marked for us as unchecked"],
  ["id=\"data-storage-security\"", "We keep the newest 4 nightly copies and the first copy of the newest month, so something you delete leaves our backups within about a month"],
  ["Case Data", "We use the receipt dates on your saved cases to email you once, on the first day USCIS takes a question about a step that's still pending, and we keep a note that you were told. You can turn deadline reminders off in Settings"],
  ["id=\"email-alerts\"", "A link in an email we send to your confirmed address can turn on a visa bulletin alert for that address, with the priority date from your case filled in. The link works once, for 30 days"],
  ["Case Data", "For an H-4 work permit case: the I-765 receipt number, the days it was filed, decided and its card came and ends, the day a renewal was filed, and what it rests on (your spouse's approved I-140 or their H-1B past six years), if you enter them. We use them only to show your case's steps, to check its status with USCIS and to remind you of the renewal. They're never in a firm's client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"],
  ["id=\"email-alerts\"", "If you follow the month the National Visa Center is scheduling at a consulate, we keep your email address, the consulate, the kind of case and the month your case was complete, to send you one email when State's table reaches that month. You can stop it from any email or your email settings"],
  ["Case Data", "For an H-2A or H-2B case, the day the Department of Labor denied the application or granted part of it, and the day you appealed, if you enter them, to remind you of the last day to appeal"],
  ["id=\"email-alerts\"", "If you follow a law firm, we keep your email address and the firm, to email you when the Labor Department's quarterly file adds cases that firm filed. You can stop it from any email or your email settings"],
  ["Case Data", "For a CW-1 case, the labor certification's case number and dates, the I-129CW petition's receipt number and dates, and the day the job ended, if you enter them, to show the case's steps and remind you of its dates. They're deleted when you delete the case or your account"],
  ["id=\"cases-shared-with-you\"", "The firm sees only that you accepted, unless you choose to show it what your USCIS account says about that case. You see exactly what it would see first: for each receipt you agree to, the status, the day USCIS received it, and each update and its day, new ones included. It never sees any other receipt, notice or case in your account. We keep only your choice, never a copy for the firm, and the firm stops seeing it as soon as you turn it off or the link ends"],
  ["Case Data", "For a K-1 case: the I-129F receipt number, and the days it was filed, decided and reached the National Visa Center, the visa interview, the visa, the entry to the United States and the wedding, if you enter them. We use them only to show your case's steps, to check its status with USCIS and to tell you the day to marry by. You can add a child who comes on a K-2 visa to the same case. None of it is in a firm's client page or the assistant. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"],
  ["Telegram Messages", "the month DOL's queue reaches, a USCIS form and the month you filed it, or one employer's PERM cases"],
  ["Case Data", "If you manage cases for others, you can also keep a client's asylum, TPS, DACA, naturalization, O-1, OPT, I-751, H-4 work permit or K-1 case: the receipt numbers and dates you enter, to show the case's steps and when each step may be decided, and remind you of its dates. They're never in the assistant, and the case can't be shared through a client link. These facts count in the public figures only as \"Your Cases in the Public Figures\" describes"],
  ["id=\"community-timelines\"", "For a shared timeline, whether your biometrics appointment was attended, waived, or reused from earlier fingerprints and photo, if you say so. We show it only as a count"],
  ["id=\"product-analytics\"", "We also tell Google Analytics when a visit ends in a new account or an alert, never whose or for which case."],
  ["id=\"posts-we-read\"", "We also read people's posts about a visa held under section 221(g) in a Telegram group about them, for work, student and visitor visas as well as immigrant ones. From those we keep only the kind of visa, the consulate, the dates and the reason, chosen from a fixed list, and we publish only counts of five people or more"],
  ["Case Data", "If you haven't saved a case you're entering or changing, the form keeps what you typed in this browser tab for up to a day, so an idle sign-out or a reload doesn't lose it. We never receive it, and it's gone when you save, sign out yourself or close the tab"],
  ["Case Data", "The wage the employer offers, if you enter it, to show it beside the prevailing wage and tell you when it's lower"],
  ["id=\"firm-claims\"", "If you've claimed a law firm's page here, we show that firm's name to the clients you share a case with"],
  ["id=\"cases-shared-with-you\"", "The shared page also says whether a visa number is available for the case this month. We work that out from the country of birth on the case, and the page shows only the answer, never the country"],
  ["id=\"cases-you-share\"", "The shared page also says whether a visa number is available for the case this month. We work that out from the country of birth on the case, and the page shows only the answer, never the country"],
  ["id=\"consulate-reports\"", "and, for a K-1, the days your I-129F petition was filed and approved"],
  ["id=\"consulate-reports\"", "and on the I-129F processing time page"],
  ["Case Data", "On a DACA, TPS or asylum case, the dates you entered, to remind you before your recommended DACA renewal window opens, before your DACA ends, before your country's TPS re-registration closes, and before the day your asylum clock reaches 150 days, before your annual asylum fee falls due, and to put your asylum clock's days in your Monday email. Reminders come by email and in your notifications. We send them only to you, never to someone else you've added to your reminders, and never to a calendar you connect"],
  ["id=\"email-alerts\"", "If you follow one country's TPS, we keep your email address and the country, to email you when a new notice about that country's TPS is recorded, until you stop"],
  ["Case Data", "We also keep the last estimate your Monday email gave for each case, so the next email can tell you when it moved"],
  ["Case Data", "If you gave a case a name, that name is in the emails and notifications we send you about it, including the subject line and a notification's title, which can show on a locked screen"],
  ["id=\"uscis-receipt-alerts\"", "The same is true of receipt numbers you paste into your account's list"],
  ["Case Data", "We use them only to show your case's steps, to show when USCIS recommends filing your renewal, to remind you of them, and to email you when USCIS moves your I-821D"],
  ["Case Data", "We use them only to show your case's steps, to show the re-registration window the Federal Register sets for your country, to remind you of it, and in your Monday email"],
  ["Case Data", "We use them only to show your case's steps, to work out your work permit clock and the day your annual asylum fee is due, to remind you before your interview, and, if you turn it on for that case, to check its status with USCIS every hour and email you when it changes, to show the last day to file a Form I-730 after a grant, and, if you connect a calendar and turn on Interviews in Settings, to put your interview on it"],
];

describe("the privacy lines approved on December 22 2026", () => {
  it.each(APPROVED)("%s: %s", (heading, text) => {
    expect(under(heading)).toContain(text);
  });

  it("leaves none of the sentences they replaced", () => {
    expect(PAGE).not.toContain("never anything else in your account");
    expect(PAGE).not.toMatch(/newest 8 nightly|about two months/);
  });

  it("names the shared case's visa answer where it says what the country of birth is used for", () => {
    expect(under("Case Data")).toContain("on a case you share, to say whether a visa number is available (see below), and nowhere else but the public figures");
  });

  it("is dated for them, or later", () => {
    const m = /Last Updated: ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(PAGE);
    expect(Date.parse(m![1]!)).toBeGreaterThanOrEqual(Date.parse("December 22, 2026"));
  });
});
