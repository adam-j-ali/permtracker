import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import GithubSlugger from "github-slugger";
import { describe, expect, it } from "vitest";

import { CENTERS, centerHref } from "@/lib/serviceCenters";
import { FORM_PAGES } from "@/lib/uscisForms";
import { MONTH_FORMS } from "@convex/lib/monthAlerts";

import questionMap from "../../../../scripts/data/question_map.json";
import { questionFor, questionsByStep, readsAsQuestion, TYPED_QUESTIONS } from "../questions";
import { CROSSINGS, crossingHref } from "@/lib/borderWaits";
import { FEATURED } from "@/lib/visaWaits";
import { countryWaitHref } from "@/lib/visaWaitCountries";

/**
 * A question typed the way people type it opens the place that answers it. Each question finds itself in its own
 * words, a plain search never does, and every guide section named still exists.
 */
const id = (line: string) => questionFor(line)?.id ?? null;

describe("the top list", () => {
  const base = (page: string) => page.split("#")[0];
  // One asks for the reader's own date and the other for the wait now, so they keep two pages.
  const twoPages = "When will my PERM case be decided?";

  it.each(questionMap.questions.filter((q) => q.question !== twoPages).map((q) => [q.question, q.page]))("%s opens %s", (question, page) => {
    expect(base(questionFor(question)?.page ?? "")).toBe(base(page));
  });

  it("holds each question once, and one question for each page", () => {
    const repeated = (xs: string[]) => xs.filter((x, i) => xs.indexOf(x) !== i);
    expect(questionMap.questions.length).toBeGreaterThan(20);
    expect(repeated(questionMap.questions.map((q) => q.question.toLowerCase()))).toEqual([]);
    expect(repeated(questionMap.questions.map((q) => q.page))).toEqual([]);
  });

  it("sends an NVC interview question to the consulate page", () => {
    expect(id("When will NVC schedule my interview after the DS-260?")).toBe("visa-interview");
  });

  it("sends an I-140 time question to the I-140 page, and a premium or NIW one to its own", () => {
    expect(questionFor("How long does USCIS take with the I-140?")?.page).toBe("/uscis-processing-times/i-140");
    expect(id("How long does premium processing take for an I-140?")).toBe("premium-days");
    expect(id("How long does an NIW take?")).toBe("niw-wait");
  });
});

describe("questionFor", () => {
  it("holds each question once", () => {
    const ids = TYPED_QUESTIONS.map((q) => q.id);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it.each(TYPED_QUESTIONS.map((q) => [q.id, q.question]))("%s finds itself: %s", (want, question) => {
    expect(id(question)).toBe(want);
    expect(readsAsQuestion(question)).toBe(true);
  });

  it.each([
    ["if the decision comes after 15 business days do we get a refund for the premium fee", "premium-refund"],
    ["premium i-140 eb3 how many days until a decision", "premium-days"],
    ["my wife got her EAD but mine is still pending, anyone else?", "spouse-ead-first"],
    ["husband's i765 approved before mine", "spouse-ead-first"],
    ["Has anyone experienced the dependent's EAD approved before the principal applicant's?", "spouse-ead-first"],
    ["How many people here have been waiting for their case for over a year?", "case-over-a-year"],
    ["my I-140 has been pending for more than 14 months", "i140-over-a-year"],
    ["how long after the interview did you get your green card", "interview-to-card"],
    ["my case was transferred to the local field office, what now", "transferred"],
    ["how do I find out which service center has my I-485", "which-office"],
    ["is it a good sign, a silent update with no status change?", "silent-update"],
    ["what does fta0 mean", "account-codes"],
    ["how long does a certificate of citizenship take", "n600-wait"],
    ["can i change employer after 180 days of i-485", "change-jobs"],
    ["when is the january visa bulletin coming out", "bulletin-out"],
    ["when will EB2 india dates move", "bulletin-current"],
    ["when will EB-2 India become current?", "bulletin-current"],
    ["how long until my priority date is current", "bulletin-current"],
    ["got laid off, what about my green card", "laid-off"],
    ["how long for perm now", "perm-wait"],
    ["can i travel with pending i-485 on advance parole", "travel-pending"],
    ["NVC documentarily qualified how long for the interview", "visa-interview"],
    ["is Nigeria on the travel ban", "travel-ban"],
    ["travel ban countries list", "travel-ban"],
    ["is my country in the visa pause", "visa-pause"],
    ["has the consulate resumed interviews", "interviews-restarted"],
    ["when do i pay the uscis immigrant fee", "immigrant-fee"],
    ["which month is uscis working on for i-90", "month-reached"],
    ["what receipt month has uscis reached", "month-reached"],
    ["is my employer debarred", "suspended-check"],
    ["my employer was suspended from perm what happens", "suspended-what"],
    ["can I start with the new company while my h1b transfer is pending", "h1b-transfer"],
    ["documents needed for h-1b transfer", "h1b-transfer"],
    ["lost my h1b job, how long do I have to find a new job", "h1b-grace"],
    ["h1b maxed out, can I extend past 6 years with a new employer", "h1b-sixth-year"],
    ["how much are the h1b filing fees", "h1b-fees"],
    ["can a singaporean get an h-1b1 without the lottery", "h1b1"],
    ["work visa for chile nationals", "h1b1"],
    ["o-1b visa requirements for a musician", "o1b"],
    ["who has to sign the i-130a", "i130a"],
    ["can I file the i-751 after a divorce", "i751-on-your-own"],
    ["are you a naturalized or derived citizen", "derived-citizen"],
    ["did my son become a citizen through his father", "derived-citizen"],
    ["when can I apply for citizenship", "n400-early"],
    ["how do I check if I have a deportation order", "removal-order-check"],
    ["how long does it take to appeal a removal order", "bia-appeal"],
    ["does the $100,000 h1b fee still apply", "h1b-fees"],
    ["how long does H-4 extension take", "h4-wait"],
    ["mailed to the lockbox on dec 4, still no receipt", "receipt-notice"],
  ])("%s", (line, want) => {
    expect(id(line)).toBe(want);
  });

  it.each([
    ["My i485J & 485 eb-2 e21 ROW has been moved from NBC to san bernardino FO. What is the processing time usually this FO takes to approve?", "/i485-by-field-office/san-bernardino-california"],
    ["san bernardino field office processing time", "/i485-by-field-office/san-bernardino-california"],
    ["compare two field offices for the I-485", "/i485-by-field-office#two-offices"],
    ["how long does the i-485 take in Los Angeles County", "/i485-by-field-office/los-angeles-county-california"],
    ["i485 wait at portland field office", "/uscis-processing-times/i-485"],
    ["i485 wait at portland maine field office", "/i485-by-field-office/portland-maine"],
    ["my i-485 was transferred to Houston, what does that mean", "/guides/i485-transferred-to-field-office#what-happens-next-and-how-long"],
    ["I-130 transferred to field office (NYC-Queens) - how long for next step? April 2025 PD", "/i485-by-field-office/queens-new-york#i130"],
    ["my I-130 was transferred to a field office", "/uscis-processing-times/i-130#moved-to-field-office"],
    ["USCIS agent told me two different offices for my case", "/guides/which-uscis-office-has-your-case#when-uscis-gives-you-two-different-answers"],
    ["did uscis lower the i-130 processing time", "/uscis-processing-times/i-130#went-up-or-down"],
    ["Did the N-400 processing time change this month?", "/uscis-processing-times/n-400#went-up-or-down"],
    ["why did my I-765 processing time go up", "/uscis-processing-times/i-765#went-up-or-down"],
    ["how long does the Dallas field office take for I-130", "/i485-by-field-office/dallas-texas#i130"],
    ["how long does an I-130 take", "/uscis-processing-times/i-130"],
    ["my i-751 has been pending over a year", "/uscis-processing-times/i-751#over-a-year"],
    ["will food stamps affect my citizenship application", "/guides/n-400-good-moral-character#can-i-become-a-citizen-if-ive-used-food-stamps-medicaid-or-ssi"],
    ["n-400 speeding ticket", "/guides/n-400-good-moral-character#do-traffic-tickets-or-an-old-arrest-matter"],
    ["what is good moral character", "/guides/n-400-good-moral-character"],
    ["when can I apply for citizenship", "/tools/n400-early-filing"],
    ["when can I renew my green card", "/tools/green-card-renewal"],
    ["my green card expires in 8 months can I file the I-90", "/tools/green-card-renewal"],
    ["when do I file the I-751", "/tools/i751-filing-window"],
    ["h1b max out but i140 still pending can I work", "/guides/h1b-six-year-limit-with-perm-pending#if-your-h-1b-ends-while-the-i-140-is-pending"],
    ["is uscis approving more i-485s this week", "/uscis-decisions/i-485#this-week"],
    ["is uscis approving more cases this week", "/uscis-decisions#this-week"],
    ["which service center has my case", "/uscis-service-centers"],
    ["nebraska service center processing time", "/uscis-service-centers/nebraska-service-center"],
    ["how long does the N-400 take at the Hartford field office", "/n400-by-field-office/hartford-connecticut"],
    ["n-600 processing time Chicago field office", "/i485-by-field-office/chicago-illinois#every-form"],
    ["how long after filing i-485 is the interview at the Houston field office", "/i485-by-field-office/houston-texas#reported-figures"],
    ["average time from filing i-485 to interview", "/guides/i485-timeline-each-step#each-step-in-order"],
    ["how long after the i-485 interview did your green card come", "/guides/i485-interview-to-green-card"],
    ["why is my I-130 at a field office", "/uscis-processing-times/i-130#moved-to-field-office"],
    ["where do I send a demand letter for my I-130", "/guides/uscis-congressional-inquiry#after-congress-the-ombudsman-then-a-lawyer"],
    ["Where did you check your i140 process increased 4 months?", "/uscis-processing-times/i-140#went-up-or-down"],
    ["was the family reunification parole program cancelled", "/uscis-processing-times/i-130#family-reunification-parole"],
    ["can I travel on advance parole if I overstayed", "/uscis-processing-times/i-131#waits"],
    ["is F2A slower than IR for the I-130", "/uscis-processing-times/i-130#ir-or-f2a"],
    ["is there anyway we can track my case through this FO?", "/uscis-case-status"],
    ["does standalone h4 ead really takes 18.5 month ?", "/h-4-visa"],
    ["does my h4 ead get decided before the h1b extension", "/uscis-processing-times/i-765#waits"],
    ["What is the current time line of I-140 filed under premium processing. My H1B expires on 1/1/2027 and the premium was filed on Dec 16 th", "/guides/h1b-six-year-limit-with-perm-pending#if-your-h-1b-ends-while-the-i-140-is-pending"],
    ["Has anyone experienced administrative processing because of social media check? How long did it take for your visa to be issued and to receive your passport?", "/221g-administrative-processing#what-to-do"],
    ["H4 interview at Hyderabad on Dec 9, got 221g for social media screening, how long does it take", "/consular-posts/hyderabad#221g"],
    ["221(g) at chennai how long", "/consular-posts/chennai#221g"],
    ["administrative processing new delhi", "/consular-posts/new-delhi#221g"],
    ["administrative processing timeline", "/221g-administrative-processing"],
    ["how many days to get passport back after visa interview", "/221g-administrative-processing#questions"],
  ])("%s opens %s", (line, page) => {
    expect(questionFor(line)?.page).toBe(page);
  });

  const today = new Date("2026-12-22T17:00:00Z");

  it.each([
    ["Anyone got AP approved within 2 months of received day?", "/uscis-processing-times/i-131#how-soon"],
    ["did anybody get their ead within 3 months", "/uscis-processing-times/i-765#how-soon"],
    ["fastest i485 approval", "/uscis-processing-times/i-485#how-soon"],
    ["i-140 approved within 6 months regular", "/uscis-processing-times/i-140#how-soon"],
    ["how long does ap take", "/uscis-processing-times/i-131"],
  ])("%s opens %s", (line, page) => {
    expect(questionFor(line, today)?.page).toBe(page);
  });

  it.each([
    ["i140 filed in july still waiting", "/uscis-processing-times/i-140/2026-07"],
    ["I-140 regular, filed July 2026, anyone else still pending?", "/uscis-processing-times/i-140/2026-07"],
    ["any july i485 filers still waiting", "/uscis-processing-times/i-485/2026-07"],
    ["my I-765 was filed in Sept and is still pending", "/uscis-processing-times/i-765/2026-09"],
    ["i130 filed december 2025 still waiting", "/uscis-processing-times/i-130/2025-12"],
    ["filed i-140 in december, still pending", "/uscis-processing-times/i-140/2025-12"],
  ])("%s opens %s", (line, page) => {
    expect(questionFor(line, today)?.page).toBe(page);
  });

  it.each([
    "can i file i485 in january",
    "may i file the i-140 while waiting",
    "i485 filing dates for march bulletin",
    "i140 premium filed in july still pending",
    "i539 filed in july still waiting",
    "i140 filed in july 2019 still waiting",
  ])("opens no month page for: %s", (line) => {
    expect(questionFor(line, today)?.page ?? "").not.toMatch(/\/\d{4}-\d{2}$/);
  });

  it.each(["software engineer texas 2025", "Texas Instruments", "Fragomen", "Card Factory LLC", "h1b california", "green card", "Premium Water Co"])(
    "leaves a plain search alone: %s",
    (line) => {
      expect(id(line)).toBeNull();
    },
  );

  it("lists every question under one step", () => {
    const listed = questionsByStep().flatMap((s) => s.questions.map((q) => q.id));
    expect(listed.toSorted()).toEqual(TYPED_QUESTIONS.map((q) => q.id).toSorted());
  });

  it("points only at guide sections that exist", () => {
    const missing: string[] = [];
    for (const { page } of TYPED_QUESTIONS) {
      const [path, hash] = page.split("#");
      if (!path!.startsWith("/guides/")) continue;
      const file = join(process.cwd(), "content", `${path}.mdx`);
      if (!existsSync(file)) { missing.push(page); continue; }
      const slugs = new GithubSlugger();
      const ids = [...readFileSync(file, "utf8").matchAll(/^#{2,3} (.+)$/gm)].map((m) => slugs.slug(m[1]!));
      if (hash && !ids.includes(hash)) missing.push(page);
    }
    expect(missing).toEqual([]);
  });
});

describe("a PERM filing month", () => {
  const now = new Date("2026-12-23T19:00:00Z");
  const page = (line: string) => questionFor(line, now)?.page ?? null;

  it.each([
    ["Anyone had approval for August,2026 perm filed ?", "/perm-queue/2026-08"],
    ["august 2026 perm approved", "/perm-queue/2026-08"],
    ["has anyone's perm filed in august been approved", "/perm-queue/2026-08"],
    ["any perm approvals for june filers", "/perm-queue/2026-06"],
    ["perm filed in july 2026 when will it be decided", "/perm-queue/2026-07"],
    ["my perm was filed november 2 2026, when can i expect approval", "/perm-queue/2026-11"],
    ["december perm filers", "/perm-queue/2026-12"],
  ])("%s opens the month's own page", (line, to) => {
    expect(page(line)).toBe(to);
  });

  it("says the month in the question", () => {
    expect(questionFor("anyone approved perm filed aug 2026", now)?.question).toBe("Have PERMs filed in August 2026 been approved yet?");
  });

  it.each([
    ["the month it was decided in", "perm approved in march 2026"],
    ["a month still ahead", "perm filed in march 2027"],
    ["a month before the pages begin", "perm filed in march 2021"],
    ["the verb may", "may i file perm"],
    ["another form", "i140 filed in july after perm still waiting"],
    ["a denial", "october perm denied"],
  ])("leaves %s to its own answer", (_, line) => {
    expect(questionFor(line, now)?.id).not.toBe("perm-filing-month");
  });
});

describe("the pages the questions name", () => {
  const map = JSON.parse(readFileSync(join(process.cwd(), "scripts/data/question_map.json"), "utf8")) as Record<"questions" | "typed", { id: string; page: string }[]>;
  const known = new Set(JSON.parse(readFileSync(join(process.cwd(), "scripts/known-routes.json"), "utf8")) as string[]);
  for (const form of FORM_PAGES) known.add(`/uscis-processing-times/${form.slug}`);
  for (const form of MONTH_FORMS) known.add(`/uscis-decisions/${form.toLowerCase()}`);

  for (const g of FEATURED) known.add(countryWaitHref(g.country));
  for (const c of CENTERS) known.add(centerHref(c.code)!);
  for (const c of CROSSINGS) known.add(crossingHref(c.slug));

  // The FAQ, llms.txt and the search box all link these addresses.
  it("all exist, as a page or an article", () => {
    const asked = [...map.questions, ...map.typed];
    expect(asked.length).toBeGreaterThan(90);
    const missing = asked.filter(({ page }) => {
      const path = page.split(/[?#]/)[0]!;
      return !known.has(path) && !existsSync(join(process.cwd(), `content${path}.mdx`));
    });
    expect(missing.map((q) => `${q.id}: ${q.page}`)).toEqual([]);
  });
});
