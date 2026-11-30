import { describe, expect, it } from "vitest";

import { fitTitle, renderedTitle } from "../pageTitle";
import { socTitleFrame, titleCodes } from "../socTitleDescription";

/**
 * A job title's SOC page names its code in the `<title>` (Nov 30 2026, Search Console: 358 "soc code" searches, 5,557
 * impressions at position 17, "software engineer soc code" and "15-1252 soc code" first, and the title never said the
 * code). One code when it's at least half the filings, two when employers split, the code kept when space runs short.
 */
const code = (soc: string, filings: number) => ({ soc, codeTitle: "x", filings });

describe("the code in a SOC page's title", () => {
  it("names the code filed most when it's at least half the filings", () => {
    expect(titleCodes([code("15-1252", 900), code("15-1253", 100)], 1000)).toBe("15-1252");
    expect(titleCodes([code("15-1252", 500), code("15-1253", 500)], 1000)).toBe("15-1252");
    expect(titleCodes([code("15-1252", 40)], 40)).toBe("15-1252");
  });

  it("names the two filed most when no code has half, never one it can't stand behind", () => {
    expect(titleCodes([code("15-1252", 450), code("15-1253", 400), code("15-1299", 150)], 1000)).toBe("15-1252 or 15-1253");
  });

  it("names none when nothing was filed", () => {
    expect(titleCodes([], 0)).toBeNull();
  });

  it("puts the searched phrase first and the code after, with the brand while it fits", () => {
    const t = fitTitle("Software Developers", [socTitleFrame("15-1252")]);
    expect(renderedTitle(t)).toBe("SOC Code for Software Developers: 15-1252 | PERM Tracker");
  });

  it("keeps the code when the name is long: the brand goes first, then the name is cut", () => {
    const long = fitTitle("Senior Quantitative Research Analyst", [socTitleFrame("15-2051")]);
    expect(renderedTitle(long)).toBe("SOC Code for Senior Quantitative Research Analyst: 15-2051");
    const cut = renderedTitle(fitTitle("Vice President, Quantitative Engineering", [socTitleFrame("15-2051")]));
    expect(cut).toBe("SOC Code for Vice President, Quantitative…: 15-2051");
    const longer = fitTitle("Landscaping and Groundskeeping Workers and Their Supervisors Overall", [socTitleFrame("37-3011")]);
    expect(renderedTitle(longer).endsWith(": 37-3011")).toBe(true);
    expect(renderedTitle(longer).length).toBeLessThanOrEqual(60);
  });

  it("is the plain title when there's no code", () => {
    expect(renderedTitle(fitTitle("Data Scientist", [socTitleFrame(null)]))).toBe("SOC Code for Data Scientist | PERM Tracker");
  });
});

describe("plural job titles in the SOC page's questions", () => {
  it("reads a plural title as plural ('What do Software Developers do?'), a singular one as singular", async () => {
    const { titleQuestions } = await import("../socTitleDescription");
    expect(titleQuestions("Software Developers")).toEqual({
      does: "What do Software Developers do?",
      code: "Which code should a job titled Software Developers use?",
      tasks: "Can I use O*NET's tasks for a job titled Software Developers to describe my past experience?",
    });
    expect(titleQuestions("Software Engineer").does).toBe("What does a Software Engineer do?");
    expect(titleQuestions("Accountant").does).toBe("What does an Accountant do?");
    expect(titleQuestions("Business Analyst").code).toBe("Which code should a Business Analyst job use?");
  });

  it("keeps a singular title that merely ends in s", async () => {
    const { titleQuestions } = await import("../socTitleDescription");
    for (const t of ["Systems Analyst", "Logistics", "Physics Teacher", "Business Process Analyst", "Bus Driver", "Actress"]) {
      expect(titleQuestions(t).does).toMatch(/^What does (a|an) /);
    }
  });
});
