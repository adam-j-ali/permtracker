import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

import { closesWithShellBox } from "@/lib/stageLinks";

/**
 * A page ends on one box that asks for the reader's case. The data pages' frame (DataShell) draws it, so a page of theirs
 * that draws a closing box too shows the same box twice in a row, as the PERM backlog and every city, country, industry
 * and job title page did until Dec 25 2026.
 */
const ROOT = join(process.cwd(), "src/app/(site)/(public)");
const files = readdirSync(ROOT, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith("page.tsx"));

/** A page file's address, with a value of each kind where the address holds a name. */
const SAMPLE: Record<string, string> = { "[slug]": "microsoft-corporation", "[month]": "2026-08", "[title]": "software-engineer", "[status]": "case-was-approved" };
const addressOf = (file: string) =>
  `/${relative(".", file).split("/").slice(0, -1).filter((s) => !/^\(.*\)$/.test(s)).map((s) => SAMPLE[s] ?? s.replace(/[[\]]/g, "")).join("/")}`;

describe("one closing box a page", () => {
  it("finds the pages that draw their own", () => {
    expect(files.filter((f) => /<StageClosingBox|<CaseNextStep/.test(readFileSync(join(ROOT, f), "utf8"))).length).toBeGreaterThan(5);
  });

  it.each(files.filter((f) => /<StageClosingBox|<CaseNextStep[^>]*?-end"/s.test(readFileSync(join(ROOT, f), "utf8"))))("%s isn't closed by the frame as well", (file) => {
    expect(closesWithShellBox(addressOf(file)), addressOf(file)).toBe(false);
  });

  /** The pages that draw their box beside the answer: what comes before it, and the long part that comes after. */
  it.each([
    ["perm-queue/[month]/page.tsx", "<CaseNextStep", "<MonthHeadline", "<MonthDays"],
    ["uscis-decisions/page.tsx", "<StageClosingBox", 'id="day-totals"', 'id="filters-title"'],
    ["i485-by-field-office/page.tsx", "<StageClosingBox", "<OfficeTable", 'id="busiest"'],
    ["perm-rfi-audit/page.tsx", "<StageClosingBox", "<ReviewAtAGlance", 'id="census"'],
    ["perm-rfi-audit/[stage]/page.tsx", "<StageClosingBox", "<IndexHeader", "<StageCaseBrowser"],
    ["uscis-rfe-rates/page.tsx", "<StageClosingBox", "<AnswerShare", 'id="h1b-now"'],
    ["visa-issuances/page.tsx", "<StageClosingBox", "</header>", "<FigurePlate"],
    ["i140-awaiting-visa/page.tsx", "<StageClosingBox", 'data-answer=""', 'id="by-country"'],
    ["daca/page.tsx", "<StageClosingBox", "<DacaRenewalCalculator", 'id="approvals"'],
    ["perm-denial-risk/page.tsx", "<StageClosingBox", "</header>", "<BarRows"],
    ["perm-by-state/page.tsx", "<StageClosingBox", "</header>", "<StatePeriodExplorer"],
    ["self-petition/page.tsx", "<StageClosingBox", 'id="approved"', 'id="paths"'],
    ["nvc-processing-times/page.tsx", "{closing}", 'id="yours"', "id={NVC_WEEKS_ID}"],
    ["nvc-waiting-list/page.tsx", 'source="nvc-waiting-list" className="mt-8', 'aria-labelledby="totals"', 'aria-labelledby="employment"'],
    ["visa-refusals/page.tsx", "<StageClosingBox", 'aria-labelledby="cleared"', "<ConsularPauseNote"],
    ["uscis-first-in-first-out/page.tsx", 'source="uscis-first-in-first-out" className="mt-8', 'aria-label="Your form and month"', 'id="by-form"'],
    ["immigration-judges/page.tsx", "<CourtNextStep", "</header>", 'aria-labelledby="judges-title"'],
    ["immigration-courts/page.tsx", "<CourtNextStep", "</header>", "<FigureRow"],
    ["perm-decision-activity/page.tsx", "<StageClosingBox", "<DecisionsSection", "<StepBothSources"],
    ["perm-layoff-disclosures/page.tsx", 'source="perm-layoff-disclosures" className="mt-8', 'aria-label="The year in figures"', "<FinePrint"],
    ["perm-by-the-numbers/page.tsx", "<CaseNextStep", 'id="line-h"', 'id="decided"'],
    ["consular-posts/page.tsx", "<StageClosingBox", "<InterviewPostPicker", "<NewestMonthByPost"],
    ["visa-bulletin/[month]/page.tsx", "<BulletinAlertForm", 'title="Final action dates"', "{noFilingChart ? ("],
    ["visa-bulletin/categories/[line]/page.tsx", "<BulletinAlertForm", 'aria-labelledby="now"', 'aria-labelledby="once-current"'],
  ])("%s keeps its box between its answer and the rest", (file, box, answer, rest) => {
    const src = readFileSync(join(ROOT, file), "utf8");
    const at = [answer, box, rest].map((m) => src.lastIndexOf(m));
    expect(Math.min(...at)).toBeGreaterThan(-1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("leaves a group's page to the frame's box", () => {
    expect(readFileSync(join(process.cwd(), "src/components/groups/GroupPages.tsx"), "utf8").match(/<CaseNextStep/g)).toHaveLength(1);
    for (const path of ["/perm-cities/new-york-ny", "/perm-countries/india", "/perm-industries/541511", "/soc-codes/software-engineer", "/perm-queue"]) {
      expect(closesWithShellBox(path), path).toBe(true);
    }
  });
});
