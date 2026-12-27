/**
 * A saved case's own day at the National Visa Center: which step it waits on, when it stops waiting, what the answer
 * says before and after NVC gets there, and when having got there is still news.
 */
import { describe, expect, it } from "vitest";

import { NO_GREEN_CARD_BASES } from "@convex/lib/perm/greenCard";
import { addDaysToISO } from "@convex/lib/dateValidation";
import { NVC_NEWS_DAYS, nvcNewlyReached, nvcOwnDay, nvcReachedOn, nvcWaitOf, nvcWindow } from "../nvcOwnDay";
import { NVC_STEPS, nvcReaches } from "../nvcTimes";

const TODAY = "2026-12-24";
const READINGS = [
  { asOf: "2026-12-21", createdThrough: "2026-12-14", reviewedThrough: "2026-10-08", creationLagDays: 7, reviewLagDays: 74 },
  { asOf: "2026-12-14", createdThrough: "2026-12-07", reviewedThrough: "2026-10-01", creationLagDays: 7, reviewLagDays: 74 },
  { asOf: "2026-11-23", createdThrough: "2026-11-01", reviewedThrough: "2026-09-14", creationLagDays: 22, reviewLagDays: 70 },
];
const [cases, documents] = NVC_STEPS as [(typeof NVC_STEPS)[number], (typeof NVC_STEPS)[number]];
const received = { greenCardPath: "consular", nvcSentDate: "2026-12-18" };
const sent = { greenCardPath: "consular", nvcReceivedDate: "2026-06-01", ds260SubmittedDate: "2026-11-01" };

describe("what a case waits on NVC for", () => {
  it("is the case's creation until its day, a letter, a number or a fee says it's made", () => {
    expect(nvcWaitOf(received, TODAY)).toMatchObject({ key: "cases", sent: "2026-12-18" });
    for (const made of [{ nvcReceivedDate: "2026-12-20" }, { nvcCaseNumber: "ABC2026000001" }, { nvcWelcomeLetterDate: "2026-12-20" }, { nvcFeesPaidDate: "2026-12-21" }]) {
      expect(nvcWaitOf({ ...received, ...made }, TODAY)).toBeNull();
    }
  });

  it("is the documents' review once the DS-260 is in, case number or not", () => {
    expect(nvcWaitOf({ ...sent, nvcCaseNumber: "ABC2026000001" }, TODAY)).toMatchObject({ key: "documents", sent: "2026-11-01" });
  });

  it("is over once any later step has a day, and on a closed case", () => {
    for (const f of ["nvcDocumentarilyCompleteDate", "consularInterviewLetterDate", "consularInterviewDate", "consularAdminProcessingDate", "visaRefusalDate", "visaIssuedDate", "usEntryDate", "cardProducedDate", "cardReceivedDate"]) {
      expect(nvcWaitOf({ ...sent, [f]: "2026-12-01" }, TODAY), f).toBeNull();
    }
    expect(nvcWaitOf({ ...sent, caseStatus: "closed" }, TODAY)).toBeNull();
  });

  it("is nothing on an I-485 road, a road with no green card or an asylum case, nor for a day still ahead", () => {
    expect(nvcWaitOf({ ...sent, greenCardPath: "adjustment" }, TODAY)).toBeNull();
    for (const caseBasis of [...NO_GREEN_CARD_BASES, "asylum"]) expect(nvcWaitOf({ ...sent, caseBasis }, TODAY), caseBasis).toBeNull();
    expect(nvcWaitOf({ ...sent, ds260SubmittedDate: "2026-12-25" }, TODAY)).toBeNull();
    expect(nvcWaitOf({ ...sent, ds260SubmittedDate: TODAY }, TODAY)).not.toBeNull();
  });
});

describe("what the case is told", () => {
  it("is a window of those same days, until NVC is there or its last day has passed", () => {
    const own = nvcOwnDay(sent, READINGS, TODAY)!;
    const reach = own.reach as Extract<typeof own.reach, { reached: false }>;
    expect(nvcWindow(own, TODAY)).toMatchObject({ step: "consular", basis: "nvc", from: reach.from, likely: reach.on, to: reach.to, started: "2026-11-01", startedAs: "Sent" });
    expect(nvcWindow(own, reach.to)).not.toBeNull();
    expect(nvcWindow(own, addDaysToISO(reach.to, 1))).toBeNull();
    expect(nvcWindow(nvcOwnDay({ ...sent, ds260SubmittedDate: "2026-10-01" }, READINGS, TODAY), TODAY)).toBeNull();
  });

  it("gives the day nvcReaches gives, before NVC gets there", () => {
    const own = nvcOwnDay(sent, READINGS, TODAY)!;
    expect(own.reach).toEqual(nvcReaches(documents, "2026-11-01", READINGS));
    expect(own.line).toBe("NVC should reach documents sent November 1, 2026 about January 14, 2027.");
    expect(own.more).toContain("give January 10, 2027 to January 14, 2027.");
    expect(own.trend?.text).toBe("4 days slower than a month ago");
    expect(nvcOwnDay(received, READINGS, TODAY)!.line).toBe("NVC should reach cases it received December 18, 2026 about December 25, 2026.");
  });

  it("says NVC has reached it from the day State's page gives, that day included", () => {
    expect(nvcOwnDay({ ...sent, ds260SubmittedDate: "2026-10-08" }, READINGS, TODAY)!.line).toBe("NVC has reached documents sent October 8, 2026.");
    expect(nvcOwnDay({ ...sent, ds260SubmittedDate: "2026-10-09" }, READINGS, TODAY)!.reach.reached).toBe(false);
  });

  it("says nothing with no readings", () => {
    expect(nvcOwnDay(sent, [], TODAY)).toBeNull();
  });
});

describe("when having reached it is news", () => {
  it("dates it from the first week that showed it", () => {
    expect(nvcReachedOn(documents, "2026-10-05", READINGS)).toBe("2026-12-21");
    expect(nvcReachedOn(documents, "2026-10-01", READINGS)).toBe("2026-12-14");
    expect(nvcReachedOn(cases, "2026-12-15", READINGS)).toBeNull();
  });

  it("doesn't date what every reading kept had already reached", () => {
    expect(nvcReachedOn(documents, "2026-09-14", READINGS)).toBeNull();
  });

  it("counts from the last time it got there, when State's date had gone back", () => {
    const back = [READINGS[0]!, { ...READINGS[1]!, reviewedThrough: "2026-09-10" }, { ...READINGS[2]!, reviewedThrough: "2026-10-02" }];
    expect(nvcReachedOn(documents, "2026-10-01", back)).toBe("2026-12-21");
  });

  it("is news for two weeks, then not", () => {
    const c = { ...sent, ds260SubmittedDate: "2026-10-05" };
    expect(nvcNewlyReached(c, READINGS, "2026-12-21")).toMatchObject({ key: "documents", sent: "2026-10-05" });
    expect(nvcNewlyReached(c, READINGS, addDaysToISO("2026-12-21", NVC_NEWS_DAYS))).not.toBeNull();
    expect(nvcNewlyReached(c, READINGS, addDaysToISO("2026-12-21", NVC_NEWS_DAYS + 1))).toBeNull();
    expect(nvcNewlyReached(sent, READINGS, TODAY)).toBeNull();
    expect(nvcNewlyReached({ ...c, nvcDocumentarilyCompleteDate: "2026-12-22" }, READINGS, TODAY)).toBeNull();
  });
});
