/**
 * The shapes of the figure answers (API 1.2): USCIS's I-140 and I-485 figures, the receipt-number sample, the
 * consulates, the timelines people reported and the estimates' own record. Same rules as ./schemas.ts: open objects,
 * every named field promised and described, read by the OpenAPI document, the MCP server and the tests.
 *
 * Aggregates only. No schema here has a field for a receipt number or a person: the sample's answers carry counts and
 * shares by block, month and form, and the timelines' answers carry counts and medians with small groups withheld.
 *
 * Pure: it reads nothing and imports nothing server-only.
 */
import { z } from "zod";

import { COUNTED_CASES } from "@/lib/uscisMonthPace";
import { FLOORS } from "@/lib/floors";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;

const day = (what: string) => z.string().regex(DAY_RE).describe(`${what}, as YYYY-MM-DD.`);
const month = (what: string) => z.string().regex(MONTH_RE).describe(`${what}, as YYYY-MM.`);
const count = (what: string) => z.number().int().describe(what);
const maybeCount = (what: string) => z.number().int().nullable().describe(`${what} Null where the publisher printed none.`);
const share = (what: string) => z.number().min(0).max(1).describe(`${what}, from 0 to 1.`);

const unreadable = z
  .array(z.string())
  .describe("The parts of this answer that couldn't be read just now, by field name. Each is null in this answer. An empty list means every part was read.");

/* ------------------------------------------------------------------ */
/* The receipt-number sample                                           */
/* ------------------------------------------------------------------ */

const groupFigure = z
  .looseObject({
    count: count("Sampled cases in this status group."),
    estimated: z.number().describe("The sample's estimate of how many of the form's cases here are in this group."),
    share: share("The estimated share of the form's cases here in this group"),
    low: share("The low end of the 95% margin on that share"),
    high: share("The high end of the 95% margin on that share"),
  })
  .describe("One status group's figure: the sampled count, the estimated share and its 95% margin.");

const groups = z
  .record(z.string(), groupFigure)
  .describe("By status group: approved, denied, withdrawn, closed, revoked, rfe (USCIS asked for more evidence) and waiting (still pending).");

const formFigure = z
  .looseObject({
    form: z.string().describe("The USCIS form, e.g. I-485."),
    counted: count("Cases of this form the sample counted here."),
    groups,
  })
  .describe("One form's figures: how many cases the sample counted and the share in each status group.");

export const ReceiptBlocksSchema = z
  .looseObject({
    form: z.string().describe("The form these figures are for, e.g. I-485."),
    forms: z.array(z.string()).describe("The forms with the most sampled cases, most first. Any of them can be asked for with form."),
    approvalsSeenUpTo: z
      .string()
      .nullable()
      .describe("The newest block where the sample saw an approved case of this form, e.g. IOE09365. Null when it has seen none."),
    blocks: z
      .array(
        z
          .looseObject({
            block: z.string().describe("The block: IOE and five digits, the first eight characters of an IOE receipt number. Each block is 100,000 numbers."),
            counted: count("Cases of this form the sample counted in the block."),
            approved: groupFigure,
          })
          .describe("One receipt block's approved share for the form. The one-block answer has every group."),
      )
      .describe("Every block where the sample counted the form, in block order, or the blocks near the one asked for."),
    near: z.string().nullable().describe("The block the list was asked to centre on, or null for every block."),
    casesInSample: z.number().int().nullable().describe("Every case in the sample, all forms, IOE and service center numbers. Null when it couldn't be read."),
  })
  .describe("The share of one form's sampled cases approved, block by block, from PERM Tracker's sample of USCIS receipts. Estimates with a 95% margin.");

const mixGroup = z
  .looseObject({
    group: z.string().describe("approved, denied, rfe (an evidence request), withdrawn, other (the rarer outcomes) or waiting."),
    label: z.string().describe("The group in words, as the page shows it. Waiting reads Not updated by USCIS for a form decided on another form's receipt."),
    cases: count("Cases checked in this group."),
    share: share("Their share of the choice's cases"),
    parts: z
      .array(z.looseObject({ label: z.string().describe("A status group the sample keeps, in words."), cases: count("Its cases.") }).describe("One part."))
      .describe("What the group holds, each with its count."),
  })
  .describe("One outcome group of a block's checked cases.");

const blockChoice = z
  .looseObject({
    form: z.string().nullable().describe("The form, e.g. I-765, or null for every form together."),
    label: z.string().describe("The choice in words, e.g. I-765, work permit."),
    cases: count("Cases checked for this choice."),
    groups: z.array(mixGroup).describe("Each outcome group with cases, in the site's order."),
    waiting: z
      .array(
        z
          .looseObject({ step: z.string().describe("The waiting step USCIS's page names."), cases: count("Its cases."), share: share("Their share of the choice's cases") })
          .describe("One waiting step."),
      )
      .describe("The waiting cases by step, largest first, the rarer steps together last."),
  })
  .describe("Every form together, or one form with at least 30 cases checked. Forms are never summed into one another.");

const ebShare = z
  .looseObject({
    count: z.number().describe("The I-485s this share counts, corrected for chance pairs."),
    share: share("The share"),
    low: share("The low end of its 95% range"),
    high: share("The high end of its 95% range"),
  })
  .nullable()
  .describe("One status's share of the block's employment-based I-485s, or null where the numbers don't settle it.");

export const ReceiptBlockSchema = z
  .looseObject({
    block: z.string().describe("The block: IOE and five digits, a center's letters and six digits for its lockbox numbers, or a center's letters, the year and a day for its day numbers."),
    series: z.enum(["online", "lockbox", "day"]).describe("Which run of numbers the block is in: online (IOE numbers), lockbox (a service center's numbers with a 9 after the year) or day (a service center's numbers by day of the year). It names the numbers, and an IOE number doesn't show how a case was filed."),
    numbers: count("How many receipt numbers the block spans: 100,000 for online and day, 10,000 for lockbox."),
    estimated: z.boolean().describe("True when the sample's estimate covers the block, so forms has shares with margins. A day block isn't estimated yet."),
    forms: z.array(formFigure).nullable().describe("The estimate: each form counted in the block, most counted first, with margins. Empty when the estimate doesn't cover the block. Null when it couldn't be read."),
    countsNote: z
      .string()
      .nullable()
      .describe("Plain words for a block with counts and no estimate (a service center block the sample's draw hasn't reached): what the counts in checked are, and what they aren't. Null when the estimate covers the block."),
    checked: z
      .looseObject({
        asOf: day("The day the counts were made"),
        every: z.boolean().describe("True when every number in the block was checked, so these are counts of all its cases."),
        numbersChecked: z.number().int().nullable().describe("Numbers in the block with an answer, when counted."),
        received: z
          .looseObject({ from: day("The first day"), to: day("The last day") })
          .nullable()
          .describe("When USCIS received the block's cases, from USCIS's own words: the middle 90% of the dated ones."),
        cases: count("Every case checked in the block, each at its newest status."),
        choices: z.array(blockChoice).describe("Every form together first, then each form with at least 30 cases, most first."),
      })
      .nullable()
      .describe("Every case the sample checked in the block, by status: the block page's card. Null when none was checked."),
    employmentBasedI485: z
      .looseObject({
        asOf: day("The day it was worked out"),
        settled: z.boolean().describe("True when the receipt numbers settle which I-485s are employment-based in this block."),
        i485: z.number().int().nullable().describe("Every I-485 the sample holds in the block."),
        filedWithJ: z.number().int().nullable().describe("The block's I-485J filings (the job offer supplement): each an employment-based applicant."),
        paired: z.number().int().nullable().describe("Those sitting right after their own I-485."),
        chance: z.number().nullable().describe("The share that would look paired by chance."),
        approved: ebShare,
        waiting: ebShare,
        deniedOrClosed: ebShare,
        note: z.string().describe("A plain note on what the figures show and don't."),
      })
      .nullable()
      .describe("IOE blocks the estimate holds I-485s in: the employment-based I-485s apart from the rest, inferred from the receipt numbers. Null otherwise."),
    before: z.string().nullable().describe("The nearest earlier block where the sample holds cases, or null."),
    after: z.string().nullable().describe("The nearest later block where the sample holds cases, or null."),
    approvalsByDay: z
      .array(z.looseObject({ day: day("The day USCIS approved them"), cases: count("Cases that moved into approved that day, each case once.") }).describe("One day's approvals."))
      .nullable()
      .describe("Approvals on each of the last 28 days, newest first, zeros included, for the form asked or every form; the newest day is still filling. Fewer days where our checks reached the block recently. Null when not every number in the block has been checked, or they couldn't be read."),
    recentMoves: z
      .array(
        z
          .looseObject({
            day: day("The day the sample saw the change"),
            form: z.string().nullable().describe("The form of the cases that changed."),
            movedTo: z.string().describe("The status group the cases moved to: one of the seven groups, or rejected, decided or other."),
            cases: count("Sampled cases that made this move on this day."),
          })
          .describe("Sampled cases in the block that changed status on one day, counted by form and new group."),
      )
      .nullable()
      .describe("The newest status changes the sample saw in the block, as counts. No receipt number is ever listed. Null when they couldn't be read."),
    unreadable,
  })
  .describe(
    "One receipt block, of IOE or service center numbers: the estimate's share for each form with its margin where the estimate covers it, every case checked there by status, the employment-based I-485s, the blocks either side, and the newest moves the sample saw.",
  );

export const StepTimesSchema = z
  .looseObject({
    form: z.string().nullable().describe("The form asked for, or null for every form."),
    office: z.string().nullable().describe("The office asked for, or null for every office together."),
    forms: z.array(z.string()).describe("Every form with step times, in the order a green card case files them."),
    watchingSince: day("The day the sample began looking at its pending cases again each week"),
    watchingDays: count("How many days that is. No step can show longer than this."),
    note: z.string().nullable().describe("While the watching is under a year: why a long step reads short for now. Null after."),
    steps: z
      .array(
        z
          .looseObject({
            form: z.string().describe("The form, e.g. I-485."),
            office: z.string().nullable().describe("USCIS's office code, or null for every office together."),
            id: z.string().describe("The measure, from step to step, e.g. received-biometrics."),
            from: z.string().describe("The step the clock starts at, e.g. received."),
            fromLabel: z.string().describe("That step in words."),
            to: z.string().describe("The step the clock stops at, or decided for any decision."),
            toLabel: z.string().describe("That step in words."),
            reported: z.string().nullable().describe("The reported timeline step this sits beside (the timelines endpoint's step id), or null."),
            entered: count("Cases the sample watched begin the step."),
            reached: count("Of those, cases that reached the end step."),
            skipped: count("Cases decided without the step (an I-140 has no biometrics), counted apart, never as a wait."),
            observedDays: count("The longest any of them has been watched."),
            p25Days: z.number().nullable().describe("A quarter of cases took this many days or fewer. Null until enough cases."),
            medianDays: z.number().nullable().describe("The median days. Null until enough cases."),
            medianLowDays: z.number().nullable().describe("The low end of the median's 95% range."),
            medianHighDays: z.number().nullable().describe("The high end of the median's 95% range."),
            p75Days: z.number().nullable().describe("Three quarters took this many days or fewer."),
          })
          .describe("How long one step took."),
      )
      .describe("Each measure for the form and office asked for."),
  })
  .describe("How long each USCIS step takes, from the receipts PERM Tracker's sample watched move each week: counts and days, never a receipt number.");

/** One set of months-ahead answers. */
const monthsAheadOut = z
  .looseObject({
    paceDays: count("The days USCIS's pace was counted over."),
    checked: z
      .array(z.looseObject({ monthsAhead: count("How far ahead."), averageMiss: count("How many of every 100 the same sum is off by there, on average, against where older filing months stand today.") }))
      .describe("How well the sum holds, for each time ahead."),
    months: z
      .array(
        z.looseObject({
          month: z.string().describe("The month filed, as YYYY-MM."),
          decidedNow: count("Decided so far, of every 100."),
          ahead: z.array(z.looseObject({ by: z.string().describe("The month, as YYYY-MM."), decided: z.number().nullable().describe("Decided by then, of every 100. Null when the pace isn't known that far.") })).describe("Three, six and twelve months from now, each where the sum holds."),
          halfDecidedBy: z.string().nullable().describe("The month half are likely decided, as YYYY-MM. Null when half already are, or when it can't be said."),
          halfPastTwoYears: z.boolean().describe("True when half still aren't decided two years from now at this pace."),
        }),
      )
      .describe("Newest filing month first."),
  });

export const ReceiptMonthsSchema = z
  .looseObject({
    form: z.string().describe("The form these figures are for, e.g. I-485."),
    forms: z.array(z.string()).describe("The forms with the most sampled cases, most first."),
    months: z
      .array(
        z
          .looseObject({
            month: z.string().describe("The month USCIS received the cases, as YYYY-MM."),
            counted: count("Cases of this form the sample counted from that month."),
            walked: z.boolean().describe("True when part of the month was checked number by number and counted whole, the rest estimated from the draw."),
            approved: groupFigure,
            rfe: groupFigure,
            waiting: groupFigure,
          })
          .describe("One receipt month's figures for the form."),
      )
      .describe("Every receipt month the sample counted the form, newest first."),
    note: z.string().optional().describe("Sent for the I-485: what to read into months from March 2025 on, which hold many more refugee, asylum and Cuban cases."),
    waitingOverAYear: z
      .looseObject({
        cases: count("Cases with IOE numbers filed over a year ago and still open, an estimate."),
        open: count("Every case of the form with an IOE number still open, an estimate."),
        share: z.number().describe("cases over open, 0 to 1."),
        filedThrough: z.string().describe("The newest filing month counted as over a year ago, as YYYY-MM."),
      })
      .nullable()
      .describe("How many of the form's open cases with IOE numbers have waited over a year. Null for a form whose old open cases aren't all still waiting, such as the I-765."),
    monthsAhead: monthsAheadOut
      .nullable()
      .describe("An estimate for everyone who filed in one month, at USCIS's newest pace. Never one case's date. Null for a form the sum doesn't hold for."),
    monthsAheadByFiledWith: z
      .looseObject({
        i130: monthsAheadOut.nullable().describe("The I-485s filed with an I-130."),
        i140: monthsAheadOut.nullable().describe("The I-485s filed with an I-140."),
        alone: monthsAheadOut.nullable().describe("The I-485s with no petition beside them."),
      })
      .optional()
      .describe("The I-485 only: monthsAhead again for the cases filed with an I-130, with an I-140, and on their own (told apart by the receipt numbers beside each), each worked out from that group alone. monthsAhead is every I-485's. A group is null when the sum doesn't hold for it."),
  })
  .describe("The share of one form's cases with IOE numbers approved, sent an evidence request and still waiting, by the month USCIS received them. Estimates with a 95% margin.");

/* ------------------------------------------------------------------ */
/* USCIS's own figures                                                 */
/* ------------------------------------------------------------------ */

const median = z
  .looseObject({
    months: z.number().describe("USCIS's median processing time, in months."),
    title: z.string().describe("The row of USCIS's table the median is from."),
    fiscalYear: count("The federal fiscal year of the quarter."),
    quarter: count("The fiscal quarter, 1 to 4."),
    quarterEnd: day("The last day of that quarter"),
  })
  .describe("USCIS's newest quarterly median processing time for the form.");

const postedTimes = z
  .looseObject({
    postedOn: day("The day USCIS posted these times"),
    rows: z
      .array(
        z
          .looseObject({
            subtype: z.string().describe("The kind of filing, as USCIS's page names it."),
            office: z.string().describe("The office code USCIS posts the time under."),
            months: z.number().nullable().describe("USCIS's posted time in months. Null where USCIS prints a note instead."),
            asPrinted: z.string().nullable().describe("The time as USCIS printed it."),
            label: z.string().nullable().describe("The subtype in words."),
            officeLabel: z.string().nullable().describe("The office in words."),
            inquiryFrom: z.string().nullable().describe("The receipt date before which USCIS lets a case ask about itself, as posted."),
          })
          .describe("One time USCIS posts for the form."),
      )
      .describe("Each time USCIS posts for the form."),
  })
  .describe("The form's times as posted on USCIS's processing times page.");

export const UscisProcessingTimesSchema = z
  .looseObject({
    form: z.string().nullable().describe("The form asked for, or null for every form."),
    office: z.string().nullable().describe("The office asked for, or null for every office."),
    visa: z.string().nullable().describe("The visa class asked for, or null."),
    filing: z
      .looseObject({
        edition: z
          .looseObject({
            printed: z.string().nullable().describe("The newest edition date as USCIS prints it, mm/dd/yy. Null when USCIS posted a newer one whose date couldn't be read."),
            read: day("The day USCIS's words on it were last read"),
            changed: z.string().regex(DAY_RE).nullable().describe("The day USCIS posted the form's newest change on its updates list, as YYYY-MM-DD."),
            note: z.string().nullable().describe("Which editions USCIS takes today, where its words say."),
          })
          .nullable()
          .describe("The form's edition."),
        fees: z
          .array(z.looseObject({ what: z.string().nullable().describe("Which filing the figure is for, or null for the form's own fee."), paper: z.number().describe("Dollars to file on paper."), online: z.number().nullable().describe("Dollars to file online, or null where USCIS prints none.") }).describe("One fee."))
          .nullable()
          .describe("The filing fees. Null where none is on record."),
        alsoCharged: z.string().nullable().describe("Other fees that go with it, in a few words."),
        feesReadOn: z.string().nullable().describe("The day the fee schedule was read."),
        feesSource: z.string().nullable().describe("The form's entry in USCIS's fee schedule."),
        uscisPage: z.string().nullable().describe("USCIS's page for the form."),
      })
      .nullable()
      .describe("The form's edition and fees, when a form is asked for without an office or visa class. Null otherwise, or when they can't be read."),
    localOffices: z
      .looseObject({
        zip: z.string().nullable().describe("The ZIP code asked about, or null."),
        state: z.string().nullable().describe("The state asked about, or null."),
        listAsOf: day("The day of USCIS's list of ZIP codes"),
        offices: z
          .array(
            z
              .looseObject({
                code: z.string().describe("The office's code, as USCIS posts times under it."),
                name: z.string().describe("The field office."),
                n400Time: z.string().nullable().describe("The time USCIS posts there for an N-400, as its words."),
                familyI485Time: z.string().nullable().describe("The time it posts for a family-based I-485, as its words."),
                url: z.string().nullable().describe("The office's page."),
                counties: z.array(z.string()).nullable().describe("The counties it serves, whole or in part. Null for a ZIP code."),
              })
              .describe("One field office."),
          )
          .describe("The field offices that serve it."),
        asylumOffices: z.array(z.string()).describe("The asylum offices whose ZIP codes it has. Houston's names San Antonio too, its added interview location."),
      })
      .nullable()
      .describe("Which USCIS offices serve the ZIP code or state asked about, from USCIS's own list. Null without zip or state."),
    decisions: z
      .looseObject({
        quarter: z
          .looseObject({
            fiscalYear: count("USCIS's fiscal year."),
            quarter: count("The quarter, 1 to 4."),
            approved: count("Approved in that quarter."),
            denied: count("Denied in that quarter."),
            approvedShare: z.number().nullable().describe("Approved, of those approved or denied, from 0 to 1."),
          })
          .nullable()
          .describe("USCIS's newest quarter for the form. Null where USCIS splits the form over several lines."),
        askedForEvidence: z
          .looseObject({ percent: z.number().describe("The share asked for evidence, in percent."), cases: count("The cases we checked behind it.") })
          .nullable()
          .describe("Of the cases of this form we checked while open, how many were asked for evidence."),
      })
      .nullable()
      .describe("How USCIS has been deciding the form asked for. Null without a form, or when it can't be read."),
    postedOn: day("The day USCIS posted its newest times"),
    previousPostedOn: z.string().regex(DAY_RE).nullable().describe("The day of USCIS's posting before the newest, as YYYY-MM-DD, that previousMonths is from."),
    unreadable: z.array(z.string()).describe("Parts that couldn't be read just now, sent as null."),
    howLong: z
      .array(z.string())
      .nullable()
      .describe("USCIS's newest quarterly median for each kind of the form asked for, in words: half were decided within that long. A posted time in times is where 8 in 10 were. Empty where USCIS prints no median, null when it can't be read."),
    firstPosting: z.string().regex(DAY_RE).nullable().describe("The earliest posting held (March 2022), as YYYY-MM-DD."),
    postings: count("How many postings are held since then."),
    forms: z.array(z.string()).describe("Every form USCIS's newest posting has a time for."),
    times: z
      .array(
        z
          .looseObject({
            form: z.string().describe("The form, e.g. I-485."),
            subtype: z.string().describe("The kind of filing, as USCIS's page names it."),
            label: z.string().nullable().describe("The subtype in words."),
            office: z.string().describe("The office code USCIS posts the time under."),
            officeLabel: z.string().nullable().describe("The office in words."),
            months: z.number().nullable().describe("USCIS's posted time in months. Null where USCIS prints a note instead."),
            previousMonths: z.number().nullable().describe("The same time in USCIS's posting before, on previousPostedOn: against months, it says whether the time went up or down. Null when that posting had none."),
            asPrinted: z.string().nullable().describe("The time as USCIS printed it."),
            inquiryFrom: z.string().nullable().describe("The receipt date before which USCIS lets a case ask about itself, as posted."),
            history: z
              .array(
                z
                  .looseObject({
                    postedOn: day("The day USCIS posted it"),
                    months: z.number().describe("The time USCIS posted that day, in months."),
                  })
                  .describe("One posting of this time."),
              )
              .nullable()
              .describe("Every posting of this time since March 2022, oldest first, when the call names an office. Null without one."),
          })
          .describe("One time USCIS posts: a form's kind of filing at one office."),
      )
      .describe("Each time USCIS's newest posting has for the form and office asked for."),
  })
  .describe("USCIS's processing times as its page posts them, by form, kind of filing and office: USCIS's figures, never an estimate of ours.");

const rfeCounts = {
  received: count("Petitions received."),
  completions: count("Petitions decided."),
  approved: count("Petitions approved."),
  denied: count("Petitions denied."),
  decidedAfterRfe: count("Petitions decided after a request for evidence."),
  approvedAfterRfe: count("Of those, the petitions approved."),
  rfeShare: share("The share of decided petitions that had a request for evidence").nullable(),
  approvedShareAfterRfe: share("The share approved, of the petitions decided after a request for evidence").nullable(),
};

const dollars = (what: string) => z.number().int().nullable().describe(`${what}, in dollars a year. Null when too few filings match to say.`);
export const LcaWagesSchema = z
  .looseObject({
    soc: z.string().describe("The occupation's SOC code."),
    employer: z.string().nullable().describe("The employer asked for, as the slug in its page address, or null for all employers."),
    employerName: z.string().nullable().describe("That employer's name, or null for all employers."),
    state: z.string().nullable().describe("The worksite's state asked for, or null for the whole country."),
    fiscalYear: z.number().int().nullable().describe("The fiscal year asked for, or null when none was."),
    fromFiscalYear: z.number().int().nullable().describe("With an employer, the first fiscal year counted: the newest three, or the one asked for. Null without one, where every year held counts."),
    toFiscalYear: z.number().int().nullable().describe("With an employer, the last fiscal year counted. Null without one."),
    filings: count("How many certified LCAs with a usable wage match."),
    average: dollars("The average wage offered"),
    p5: dollars("The 5th percentile"),
    p25: dollars("The 25th percentile"),
    median: dollars("The median wage offered"),
    p75: dollars("The 75th percentile"),
    p95: dollars("The 95th percentile"),
    note: z.string().nullable().describe("Why a figure is withheld, or null when every one is given."),
  })
  .describe("What employers offered in certified H-1B LCAs for one occupation, or what one employer offered for it.");

const wageLevel = (n: string) => z.number().int().nullable().describe(`Level ${n}, in dollars a year. Null where DOL publishes none.`);

export const WageLevelsSchema = z
  .looseObject({
    soc: z.string().describe("The occupation's SOC code."),
    state: z.string().describe("The state asked for, as two letters."),
    wageYear: z.number().int().describe("The July that opens the wage year: 2026 is July 2026 to June 2027."),
    areas: z
      .array(
        z
          .looseObject({
            area: z.string().describe("DOL's code for the wage area."),
            name: z.string().describe("DOL's name for it. An area spanning states is listed in each."),
            level1: wageLevel("I"),
            level2: wageLevel("II"),
            level3: wageLevel("III"),
            level4: wageLevel("IV"),
            note: z.string().nullable().describe("DOL's own label on the row, such as High Wage or Annual Wage."),
          })
          .describe("One wage area's four levels."),
      )
      .describe("Every wage area in the state, or the one asked for."),
    h1bLottery: z
      .looseObject({
        estimateBy: z.string().describe("Whose estimate it is, with its Federal Register page."),
        firstFiscalYear: z.number().int().describe("The first cap year weighted by wage level."),
        everyonePercent: z.number().describe("The chance for everyone when the lottery was random, on the same estimate."),
        levels: z
          .array(
            z.looseObject({
              level: z.string().describe("I to IV."),
              entries: z.number().int().describe("How many times a person at this level is entered."),
              chancePercent: z.number().describe("DHS's estimated chance of selection, in percent."),
            }),
          )
          .describe("Each wage level's entries and estimated chance."),
      })
      .optional()
      .describe("What each level means in the H-1B cap lottery. An estimate made before the first weighted lottery, never its result."),
  })
  .describe("DOL's four prevailing wage levels for one occupation.");

export const UscisRfeRatesSchema = z
  .looseObject({
    visa: z.string().nullable().describe("The visa asked for, by its key, or null for every visa."),
    visas: z
      .array(z.looseObject({ key: z.string().describe("The key to ask by, e.g. h1b."), label: z.string().describe("The visa in words.") }).describe("One visa USCIS counts apart."))
      .describe("Every visa the files count apart. L-1A and L-1B together (l1) covers only the years USCIS printed them as one table."),
    quarter: z.string().nullable().describe("The newest quarter held, as USCIS counts fiscal years, e.g. FY2026 Q3."),
    years: z
      .array(
        z
          .looseObject({
            visa: z.string().describe("The visa's key."),
            label: z.string().describe("The visa in words."),
            fiscalYear: count("USCIS's fiscal year, which opens in October of the year before."),
            monthsHeld: count("How many of the year's months are held: 12 for a whole year."),
            ...rfeCounts,
          })
          .describe("One visa's fiscal year. A share is null when nothing was decided."),
      )
      .describe("Each visa's fiscal years since FY2015, oldest first."),
    months: z
      .array(z.looseObject({ month: month("The month"), ...rfeCounts }).describe("One month. A share is null when nothing was decided."))
      .nullable()
      .describe("The visa's months, oldest first, when the call names a visa. Null without one. With time, only the months counted."),
    period: z
      .looseObject({
        time: z.string().describe("The time asked for."),
        months: z.object({ from: z.string().describe("The first month, YYYY-MM."), to: z.string().describe("The last month, YYYY-MM.") }).describe("The first and last month counted, YYYY-MM."),
        wholeMonths: z.boolean().describe("Always true: USCIS prints these counts by the month."),
        visas: z
          .array(z.looseObject({ visa: z.string().describe("The visa's key."), label: z.string().describe("The visa in words."), monthsHeld: count("Months held in the span."), ...rfeCounts }).describe("One visa's sums over those months."))
          .describe("Each visa's sums over those months. A visa with no month held in them is left out."),
      })
      .optional()
      .describe("Only when time is sent."),
  })
  .describe("How often USCIS sent a request for evidence before deciding an I-129, by visa: USCIS's counts, with the shares worked out from them.");

export const UscisQuarterlyFiguresSchema = z
  .looseObject({
    family: z.string().describe("The family asked for."),
    quarter: z.string().describe("The newest report's quarter, as USCIS counts fiscal years, e.g. FY2026 Q4."),
    through: z.string().optional().describe("For daca_active, the day the newest counts are for."),
    marks: z
      .looseObject({ D: z.string().describe("Too small to publish."), H: z.string().describe("Held back to protect a smaller count."), NA: z.string().describe("No figure for the period.") })
     .describe("What each mark on a withheld figure means."),
    figures: z
      .array(
        z
          .looseObject({
            table: z.string().describe("Which part of the answer the row is in, such as history, countries or petitions."),
            breakdown: z.string().describe("Which of the report's tables it's from."),
            item: z.string().describe("Who or what is counted: a country, a form, a category; all or Total for everyone."),
            item2: z.string().describe("The table's second side, such as initial or renewal, or an EB-5 country. Empty where there's none."),
            period: z.string().describe("A month (2026-09), a fiscal quarter (2026Q3), a fiscal year (2025) or a day."),
            span: z.string().describe("month, quarter, fiscal_year, year_to_date, cumulative or snapshot. Never add across spans."),
            measure: z.string().describe("What's counted, such as received, approved, denied, pending or active."),
            value: z.number().nullable().describe("The figure. Null when USCIS withheld it, never read that as zero."),
            mark: z.string().nullable().describe("D, H or NA when the figure is withheld, otherwise null."),
            early: z.boolean().describe("A count of petitions received that USCIS has printed only once, which can be far too low. Leave it out of a trend."),
          })
          .describe("One figure."),
      )
      .describe("Every figure the family's page part reads."),
  })
  .describe("USCIS's quarterly DACA, TPS, U, T, VAWA, juvenile (SIJ), waiver and EB-5 figures.");

const uscisChart = z
  .enum(["Final Action Dates", "Dates for Filing"])
  .nullable()
  .describe("The chart USCIS says to use. Null when its notice for that month couldn't be read.");

export const UscisMonthSoFarSchema = z
  .looseObject({
    form: z.string().describe("The form counted, e.g. I-485."),
    month: z.string().describe("The month counted, as YYYY-MM."),
    countedTo: z.string().describe("The newest day counted, as YYYY-MM-DD. The newest days are still filling: see stillBeingCounted."),
    approved: count(`Approvals in the month so far among ${COUNTED_CASES}, by the date on USCIS's notice. USCIS's own total is higher: we don't check every case.`),
    denied: count("Denials in the month so far, among the same cases."),
    workingDaysInMonth: count("Weekdays in the month that aren't federal holidays."),
    approvedPerWorkingDay: z.number().int().nullable().describe("Approvals per working day over the finished days. Null early in a month."),
    estimatedApprovedInMonth: z.number().int().nullable().describe("Where our own count ends the month if that pace holds, to the nearest hundred. It counts the cases in our sample, so USCIS's own total is higher. Null early in a month."),
    uscisOwnCount: z
      .looseObject({ month: z.string().describe("The newest month USCIS has reported, as YYYY-MM."), approved: count("Approvals USCIS reported for it, paper cases included."), workingDays: count("Working days in that month.") })
      .nullable()
      .describe("USCIS's own count for its newest reported month. Null where it reports none for the form."),
    days: z
      .array(z.looseObject({ day: z.string().describe("The date on USCIS's notice, as YYYY-MM-DD."), approved: count("Approved that day."), denied: count("Denied that day."), stillBeingCounted: z.boolean().describe("True while the day's decisions are still turning up.") }).describe("One day."))
      .describe("Every day of the month so far, oldest first."),
    weekAgainstLast: z
      .looseObject({
        from: z.string().describe("The first of the newest seven days we have finished counting, as YYYY-MM-DD."),
        to: z.string().describe("The last of them, as YYYY-MM-DD."),
        approved: count("Cases our sample saw approved in those seven days."),
        approvedWeekBefore: count("Approved in the seven days before, also finished, so the two compare."),
        denied: count("Denied in the seven days."),
        deniedWeekBefore: count("Denied in the seven days before, counted the same way."),
        federalHolidays: z.array(z.string()).describe("Federal holidays inside either week, as YYYY-MM-DD."),
      })
      .nullable()
      .describe("This week's approvals against last week's. Our own checking varies by about 10% from week to week, so a smaller change isn't one. Null when too few cases were approved to compare."),
    filedIn: z
      .looseObject({
        halfFiledSince: z.string().describe("Half the approved cases were filed in this month or later, as YYYY-MM."),
        waitedOverAYear: count("Approved more than a year after the month they were filed."),
        filingMonthKnown: count("Approved cases whose filing month is known: what the filing months add up to."),
        months: z.array(z.looseObject({ month: z.string().describe("The month filed, as YYYY-MM."), approved: count("Of this month's approvals, how many were filed then.") }).describe("One filing month.")).describe("The newest 18 filing months, newest first."),
        before: z.looseObject({ month: z.string().describe("The oldest month listed, as YYYY-MM."), approved: count("Approved cases filed before it.") }).nullable().describe("Everything filed before the months listed."),
      })
      .nullable()
      .describe("When this month's approved cases were filed. Null when too few are dated."),
    unreadable: z.array(z.string()).describe("Parts that couldn't be read just now, sent as null."),
  })
  .describe("One form's approvals and denials this month by day, its pace, and the filing months being approved.");

export const UscisDecisionsSchema = z
  .looseObject({
    form: z.string().describe("The form counted, e.g. I-485, or all for every form together."),
    time: z.string().describe("The time frame answered, as it was asked for: 3, 2026-11, 2026-12-01..2026-12-15 or all."),
    dailyCount: z
      .looseObject({
        from: day("The first day counted"),
        to: day("The last day counted"),
        approved: count(`Approvals among ${COUNTED_CASES}, by the date on USCIS's notice. We don't check every case.`),
        denied: count("Denials among the same cases."),
        stillBeingCounted: z.boolean().describe("True when days still being counted are in it: their decisions are still turning up."),
      })
      .nullable()
      .describe("Our own daily count, over the days of the time frame it covers. Null when it covers none. Never add it to uscisReport: the two count different cases."),
    uscisReport: z
      .looseObject({
        from: month("The first month counted"),
        to: month("The last month counted"),
        approved: count("Every case USCIS says it approved, paper included."),
        denied: count("Every case USCIS says it denied."),
        monthsMissing: z.array(z.string()).describe("Months of the time frame that USCIS's report leaves out, as YYYY-MM. They aren't counted."),
      })
      .nullable()
      .describe("USCIS's own monthly report, whole months only, for the months before our count starts or for the one month asked for. Null where it covers none of the time or not the form."),
    dailyCountStarts: day("The first day our count holds").nullable(),
    paceNote: z
      .looseObject({
        says: z.string().describe("The note as the form's page prints it: what, since when, for how many working days and against what's usual. It gives no cause."),
        kind: z.enum(["stopped", "slowed", "started_again"]).describe("stopped: three or more working days in a row under 15% of their usual. slowed: eight or more that together brought half their usual or less. started_again: approvals are back over half."),
        since: day("The day it stopped, slowed or started again"),
        slowFrom: day("The first working day of the stop or slowdown"),
        slowTo: day("The last working day counted in it"),
        workingDays: count("The working days in it: federal holidays and days every form was near nothing are left out."),
        approved: count("Cases our sample saw approved on those days."),
        usual: count("What those days usually bring: the median of the same weekday over the 20 working days before."),
      })
      .nullable()
      .describe("Set while USCIS has stopped or slowed approving this form, and for ten working days after it starts again. Null the rest of the time, for forms with fewer than 40 approvals on a usual day, and until our counts cover 20 working days. Null isn't a statement that nothing changed. It's about now, whatever the time frame."),
    approvalWaits: z
      .looseObject({
        weeks: z
          .array(
            z
              .looseObject({
                weekOf: day("The week's Monday"),
                approved: count("Approvals our sample saw that week, by the date on USCIS's notice. Weeks under 100 are left out."),
                medianDays: count("The median days those cases had waited since USCIS received them."),
                lowDays: count("The low end of the median's 95% range."),
                highDays: count("The high end of the median's 95% range."),
                shareWithin21Days: z.number().describe("The share approved within 21 days of being received, 0 to 1."),
              })
              .describe("One week's approvals."),
          )
          .describe("Whole weeks that start inside the time frame, newest first."),
        receivedDayWithinDays: count("How far a case's received day can be off, since most take it from the receipt numbers around them."),
        newestWholeWeek: day("The Monday of the newest whole week we've counted, listed or not"),
      })
      .nullable()
      .describe("How long each week's approvals had waited. Null for most forms: it's given only where our sample matches USCIS's own quarterly counts."),
    byReceiptLetters: z
      .looseObject({
        from: day("The first day counted"),
        to: day("The last one, the newest day our checks have finished with"),
        caution: z.string().describe("What the counts can't say. Give it with them."),
        letters: z
          .array(
            z
              .looseObject({
                letters: z.string().describe("The receipt's first three letters, like IOE or SRC."),
                names: z.string().describe("What the letters name. IOE is USCIS's electronic system, which is no office."),
                approved: count("Decisions that were approvals."),
                denied: count("Decisions that were denials."),
                approvedPercent: z.number().nullable().describe(`The approved share of the two, in percent. Null under ${FLOORS.share.min} decisions, and for every form together.`),
                marginPoints: z.number().nullable().describe("Its 95% margin, in percentage points; null as above."),
                evidence: z
                  .looseObject({
                    cases: count("Cases first read while still open."),
                    asked: count("How many of them have shown a request for evidence."),
                    percent: z.number().describe("Their share, in percent."),
                    marginPoints: z.number().describe("Its 95% margin, in percentage points."),
                  })
                  .nullable()
                  .describe("How often these cases were asked for evidence since we began checking, whatever the days above. The I-140, I-485, I-765 and I-130 only, and null where too few were read."),
              })
              .describe("One set of letters."),
          )
          .describe("The most decided first. It isn't a ranking of offices."),
      })
      .nullable()
      .describe(`The form's decisions in the last 28 finished days by the letters on the receipt, whatever the time frame. The letters show where the receipt number came from, never which office has it. Null when the form has under ${FLOORS.share.min} decisions or only one set of letters.`),
    dailyMoves: z
      .looseObject({
        from: day("The first finished day counted"),
        to: day("The last one, the newest day our checks have finished with"),
        says: z.string().describe("The days together in words, the paperwork apart."),
        days: z
          .array(
            z
              .looseObject({
                day: day("USCIS's own day for the change"),
                steps: count("Changes that were a step in a case: the six kinds below together."),
                approved: count("Approved."),
                ended: count("Denied, closed or ended."),
                evidence: count("Evidence asked for or answered."),
                appointment: count("An interview or fingerprints."),
                card: count("A card or papers on the way."),
                moved: count("Moved on, still open."),
                paperworkOnly: count("Not steps, so not in `steps`: USCIS moved a file or reworded a status, and nothing happened in the case."),
              })
              .describe("One day."),
          )
          .describe("Each finished day in the time asked for, oldest first. We keep the last 62 days."),
      })
      .nullable()
      .describe("Every status change our sample saw USCIS make on each finished day, by kind. Changes, not cases: one case can change twice. A day still filling is left out. Null when the days hold under 200 changes."),
    filedMonths: z
      .looseObject({
        standingAsOf: day("The day each month's cases were counted at their newest status"),
        lately: z
          .looseObject({
            from: day("The first of the 28 days counted"),
            to: day("The last of them, the newest day our checks have finished with"),
            approved: count("Approvals seen in those days whose filing month we know."),
            byFilingMonth: z
              .array(
                z.looseObject({
                  month: z.string().describe("The month the cases were filed, YYYY-MM."),
                  approved: count("Approvals in those days filed that month."),
                  share: z.number().describe("Their share of the approvals counted, 0 to 1."),
                }),
              )
              .describe("The 12 filing months with the most approvals, the most first."),
            filingMonths: count("How many filing months had an approval at all."),
          })
          .describe("Which filing months the last 28 finished days' approvals came from."),
        months: z
          .array(
            z
              .looseObject({
                month: z.string().describe("The month the cases were filed, YYYY-MM."),
                checked: count(`The cases we checked. Months under ${FLOORS.share.min} are left out.`),
                approvedShare: z.number().describe("The share approved, 0 to 1."),
                endedAnotherWayShare: z.number().describe("The share denied, withdrawn or closed, 0 to 1."),
                openShare: z.number().describe("The share still open, 0 to 1."),
                approved: count("How many are approved. Null for a month only a draw of was checked: use the share.").nullable(),
                endedAnotherWay: count("How many were denied, withdrawn or closed; null as above.").nullable(),
                open: count("How many are still open; null as above.").nullable(),
                approvedLately: count("How many of them were approved in the 28 days in `lately`."),
                endedAnotherWayLately: count("How many ended another way in those days."),
              })
              .describe("One filing month."),
          )
          .describe("The newest 36 filing months that have ended, newest first."),
        waitsByApprovalMonth: z
          .array(
            z.looseObject({
              month: z.string().describe("The month they were approved, YYYY-MM; the newest runs to `lately.to`."),
              approved: count("Approvals counted. Months under 30 are left out."),
              medianDays: count("The median days they had waited since USCIS received them."),
            }),
          )
          .describe("The I-129F only, from July 2026: before it most notices carry the day the case went to the State Department, not the approval's. Empty for the I-130."),
      })
      .nullable()
      .describe("The I-130 and the I-129F only: what became of each month's filings, whatever the time frame. A record, never a forecast. Null for every other form."),
    filingWeeks: z
      .looseObject({
        countedTo: day("The last day an approval is counted to"),
        weeks: z
          .array(
            z
              .looseObject({
                weekOf: day("The Monday of the week USCIS received them"),
                filed: count("Requests our sample checked that USCIS received that week."),
                approved: count("How many of them are approved."),
                endedAnotherWay: count("How many were denied, withdrawn or closed."),
                stillWaiting: count("How many are undecided. A first request counts here: the status page doesn't tell it from a renewal, and USCIS isn't processing them."),
                medianDaysOfApproved: count("The median days the approved ones took. The ones still waiting aren't in it.").nullable(),
                approvedWithin: z
                  .array(z.looseObject({ days: count("Days since USCIS received them."), approved: count("Approved within that many days.") }))
                  .describe("How many were approved within 30, 60, 90 days, as far as the week has had."),
              })
              .describe("One week's filings."),
          )
          .describe("Whole filing weeks that start inside the time frame, newest first."),
        approvedByFilingMonth: z
          .array(
            z
              .looseObject({
                weekOf: day("The Monday of the week they were approved"),
                approved: count("Approvals that week with a filing month."),
                months: z.array(z.looseObject({ month: month("The month they were filed"), approved: count("Approvals filed that month."), medianDays: count("The median days they had waited.") })).describe("The filing months with 10 or more of that week's approvals, oldest first."),
              })
              .describe("One approval week."),
          )
          .describe("Which filing months each week's approvals came from. USCIS works recent and old filings in the same week."),
      })
      .nullable()
      .describe("For the I-821D (DACA) only: what became of each week's filings. A record of what happened, never a forecast. Null for every other form."),
    unreadable: z.array(z.string()).describe("Parts that couldn't be read just now, so a null there doesn't mean none."),
  })
  .describe("One form's approvals and denials over a time frame, from two counts kept apart.");

export const UscisI130Schema = z
  .looseObject({
    whereTheyWait: z
      .array(
        z
          .looseObject({
            quarterEnd: day("The quarter's last day"),
            serviceCenters: count("Waiting I-130s held by USCIS's service centers."),
            fieldOffices: count("Waiting I-130s held by its field offices."),
            all: count("Every waiting I-130, the National Benefits Center's and withheld small counts included."),
          })
          .describe("One quarter's end."),
      )
      .describe("Where the waiting I-130s were at the last four quarter ends, oldest first. A petition moved to a field office shows here as a drop at the service centers."),
    byOffice: z
      .looseObject({
        quarterEnd: day("The newest quarter's last day"),
        sourceFile: z.string().describe("USCIS's file the counts are from."),
        totalPending: count("Every I-130 waiting at the quarter's end."),
        offices: z
          .array(
            z
              .looseObject({
                code: z.string().describe("USCIS's office code."),
                office: z.string().describe("The office as USCIS names it."),
                received: count("Received in the quarter.").nullable(),
                approved: count("Approved in the quarter.").nullable(),
                denied: count("Denied in the quarter.").nullable(),
                pending: count("Waiting at the quarter's end.").nullable(),
                decidedPer100Pending: z.number().nullable().describe("Approved and denied in the quarter for every 100 waiting at its end: the office's own pace. Field offices only; null when a count is withheld."),
                url: z.string().nullable().describe("The office's page."),
              })
              .describe("One office. A count USCIS withholds (one to nine cases) is null."),
          )
          .describe("Every office in the file, most waiting first."),
      })
      .nullable()
      .describe("Each office's newest quarter. Null when it couldn't be read."),
    unreadable: z.array(z.string()).describe("Parts that couldn't be read just now, sent as null."),
  })
  .describe("USCIS's I-130 counts: where the waiting petitions are held, and each office's quarter.");

const asylumOfficeCounts = {
  waiting: z
    .array(z.looseObject({ asOf: day("The day counted"), cases: count("I-589s waiting at the asylum offices that day.") }).describe("One day."))
    .describe("I-589s waiting on each day USCIS published, oldest first. Since January 1, 2024 a case counts as waiting until its decision is served, so part of the rise can come from that."),
  quarter: z
    .looseObject({
      filed: count("Filed in the three months."),
      finished: count("Finished: granted, denied or referred, and closed."),
      granted: count("Granted."),
      deniedOrReferred: count("Denied, or sent to an immigration judge."),
      closed: count("Closed without a decision on asylum."),
    })
    .describe("The three months from `from` to `to`."),
};
const asylumStepId = z.enum(["filedToFingerprints", "filedToInterview", "interviewToDecision", "filedToDecision"]).describe("The step.");

export const UscisAsylumSchema = z
  .looseObject({
    byOffice: z
      .looseObject({
        from: day("The first day of the three months counted"),
        to: day("The last day USCIS has published by asylum office"),
        readOn: day("The day we last looked for a newer file"),
        sourceFile: z.string().describe("USCIS's workbook."),
        all: z.looseObject(asylumOfficeCounts).describe("Every asylum office together."),
        offices: z
          .array(z.looseObject({ id: z.string().describe("The office's id here, e.g. los-angeles."), name: z.string().describe("The office."), ...asylumOfficeCounts }).describe("One asylum office."))
          .describe("Each asylum office. The workbook has no separate count for Atlanta or for Newark's Manhattan Branch."),
      })
      .describe("USCIS's own counts by asylum office. History: give its day when you quote it."),
    reportedWaits: z
      .looseObject({
        builtOn: day("The day the figures were last worked out"),
        steps: z
          .array(
            z
              .looseObject({
                id: asylumStepId,
                label: z.string().describe("The step in words."),
                medianWeeks: count("The middle wait in whole weeks, over everyone reported with both days."),
                people: count("How many people or more it's over, rounded down to fives."),
              })
              .describe("One step."),
          )
          .describe("Every office together. Only finished steps count, so someone still waiting may wait longer."),
        offices: z
          .array(
            z
              .looseObject({
                id: z.string().describe("The office's id here."),
                name: z.string().describe("The office."),
                steps: z.array(z.looseObject({ id: asylumStepId, medianWeeks: count("The middle wait in whole weeks, from five or more people.") }).describe("One step.")).describe("The steps with enough people there."),
              })
              .describe("One asylum office."),
          )
          .describe("Each office with enough people."),
        outcomes: z
          .looseObject({
            asOf: day("The day these were counted"),
            decisions: count("Decisions reported, rounded down to fives: that many or more, 20 at least."),
            granted: count("Granted: that many or more, rounded down to fives, so 0 is fewer than five."),
            referredToJudge: count("Sent to an immigration judge, rounded the same way."),
            denied: count("Denied, rounded the same way."),
          })
          .nullable()
          .describe("How the reported cases ended, at every office together. Only the cases people reported, so never a grant rate. Null under 20 decisions."),
      })
      .nullable()
      .describe("How long each step took in the cases people report. Totals only, self-reported. Null while there are too few, or when unreadable names it."),
    unreadable: z.array(z.string()).describe("Parts that couldn't be read just now, sent as null."),
  })
  .describe("Asylum at USCIS (Form I-589): each asylum office's counts, and the waits people reported.");

export const H1bLimitSchema = z
  .looseObject({
    start: day("The first day in H-1B status, as sent"),
    daysOutside: count("The days outside the United States added back."),
    limitDate: day("The last day of six years in H-1B status"),
    filePermBy: day("The last day a PERM filing is still 365 days before the limit"),
    today: day("The Eastern day the answer was worked out for"),
    daysLeftToFile: count("Days from today to filePermBy. Negative once it has passed."),
    perm: z
      .looseObject({
        filed: day("The PERM's filing day, as sent"),
        daysBeforeLimit: count("Days from that filing to the limit."),
        meets365Days: z.boolean().describe("Whether it was filed 365 days or more before the limit, the rule for one-year extensions."),
        verdict: z.string().describe("The same in words, with how many days short it is."),
      })
      .nullable()
      .describe("Null when no permFiled was sent."),
    warnings: z.array(z.string()).describe("Doubts about the dates sent, or a filing day already past. Show them with the dates."),
    rules: z.array(z.string()).describe("The rules the dates rest on."),
  })
  .describe("The H-1B six-year limit, from the dates sent.");

export const UscisPremiumSchema = z
  .looseObject({
    form: z.string().nullable().describe("The form asked for, or null for every one."),
    filings: z
      .array(
        z
          .looseObject({
            form: z.string().describe("The USCIS form premium is asked for on, e.g. I-129."),
            name: z.string().describe("The filing in words."),
            who: z.string().describe("Which visas or categories the row covers."),
            businessDays: count("The business days USCIS has to approve, deny, or ask for evidence (8 CFR 106.4(e))."),
            period: z.string().describe('The same in words, such as "45 business days".'),
            fee: count("The Form I-907 fee, in dollars, on top of the form's own."),
            startsWhen: z
              .enum(["i907_received", "everything_received"])
              .describe("What starts the clock: USCIS receiving the I-907, or USCIS having everything it needs to decide."),
            sample: z
              .looseObject({
                watched: count("Premium clocks the sample watched to their last day.").nullable(),
                actedInTime: count("Those USCIS acted on by then: an approval, a denial or a request for evidence.").nullable(),
                actedInTimeShare: share("Their share").nullable(),
                decidedInBusinessDays: count("The business days by which half were approved or denied.").nullable(),
                decidedInCases: count("How many cases that rests on.").nullable(),
              })
              .nullable()
              .describe("From PERM Tracker's large sample of USCIS receipts. Null where it's too small, or can't tell the filing apart. Both I-129 filings carry every premium I-129 together."),
            url: z.string().describe("The page with more on it."),
          })
          .describe("One kind of filing that can have premium processing."),
      )
      .describe("Every filing that can have premium processing, or the asked form's."),
    feeSchedule: z.string().describe("The USCIS fee schedule the fees come from."),
    refundsForMissedClock: z
      .looseObject({
        years: z.string().describe("The fiscal years averaged."),
        forms: z
          .array(
            z
              .looseObject({
                form: z.string().describe("The form."),
                refundsAYear: count("Premium fees refunded a year because USCIS missed the period."),
                requestsAYear: count("Premium requests a year."),
                refundedShare: share("Refunds over requests"),
              })
              .describe("One form."),
          )
          .describe("Each form, or the asked one."),
        source: z.string().describe("The proposed rule that prints them."),
      })
      .describe("DHS's own count of fees refunded for a missed clock, from its December 2026 proposed rule."),
    sampleFrom: z.string().nullable().describe("The first day a premium clock in the sample began, as YYYY-MM-DD."),
    sampleTo: z.string().nullable().describe("The day the sample was last worked out, as YYYY-MM-DD."),
    unreadable,
  })
  .describe("Premium processing: the period, the fee and how often USCIS meets the clock.");

export const UscisFilingChartsSchema = z
  .looseObject({
    newest: month("The newest month USCIS has given charts for"),
    months: z
      .array(
        z
          .looseObject({
            month: month("The visa bulletin's month"),
            employment: uscisChart,
            family: uscisChart,
            bulletin: z.string().describe("That month's bulletin on PERM Tracker."),
          })
          .describe("The charts USCIS accepts an adjustment of status filing by, for one bulletin month."),
      )
      .describe("Every month held, newest first, from October 2026."),
    notice: z.string().describe("USCIS's own page."),
  })
  .describe("Which visa bulletin chart USCIS accepts for an adjustment of status (I-485) filing, employment-based and family-sponsored, as its own notice states.");

const borderLane = z.looseObject({
  lane: z.string().describe("car, car_ready, car_trusted (SENTRI or NEXUS), walk, walk_ready, truck or truck_fast."),
  status: z.enum(["open", "closed", "pending"]).describe("open: a wait is posted. pending: CBP has posted none."),
  minutes: z.number().nullable().describe("The wait in minutes, as CBP posted it. Null when none is posted, never zero."),
  lanesOpen: z.number().nullable().describe("How many lanes of this kind are open, where CBP says."),
  readAt: z.string().nullable().describe("CBP's day and hour on the crossing's own clock, as YYYY-MM-DDTHH."),
  current: z.boolean().describe("Whether the wait is recent enough to be the wait now."),
});

export const BorderWaitsSchema = z
  .looseObject({
    crossings: z
      .array(
      z.looseObject({
        slug: z.string().describe("The crossing's name in addresses."),
        name: z.string().describe("The crossing's name."),
        border: z.enum(["canada", "mexico"]).describe("Which border it's on."),
        city: z.string().describe("The US town."),
        state: z.string().describe("The state, as two letters."),
        across: z.string().describe("The town on the other side."),
        timeZone: z.string().describe("The crossing's time zone."),
        url: z.string().describe("The crossing's page on PERM Tracker."),
        lanes: z.array(borderLane).describe("The car lane alone in the list of every crossing; every lane for one crossing."),
      }),
    )
      .describe("One crossing, or every one."),
    answer: z.string().optional().describe("The wait in one sentence, for one crossing."),
    usualToday: z
      .looseObject({
        weekday: z.number().describe("Today at the crossing, Sunday 0."),
        lane: z.string().describe("The lane the average is for."),
        since: z.string().nullable().describe("The first day of readings held, as YYYY-MM-DD."),
        hours: z
          .array(
            z.looseObject({
              hour: z.number().describe("The hour on the crossing's clock."),
              minutes: z.number().describe("The average wait in minutes."),
              readings: z.number().describe("How many readings the average holds."),
            }),
          )
          .describe("The hours with a reading."),
      })
      .optional()
      .describe("The average wait at each hour of today's weekday, with how many readings."),
    nearby: z.array(z.string()).optional().describe("Slugs of the crossings on the same stretch of border."),
  })
  .describe("CBP's waits at the US land crossings with Canada and Mexico. CBP's figures; nothing is forecast.");

const ym = (what: string) => z.string().nullable().describe(`${what}, as YYYY-MM.`);

export const N400OfficesSchema = z
  .looseObject({
    countedTo: z.string().describe("The last month counted, from USCIS's newest monthly report, as YYYY-MM."),
    offices: z
      .array(
        z.looseObject({
          code: z.string().describe("USCIS's three-letter code."),
          name: z.string().describe("The office's city."),
          state: z.string().describe("Its state or territory."),
          postedMonths: z.number().nullable().describe("USCIS's posted time in months: 8 in 10 of the cases it decided lately took this long or less."),
          halfwayThrough: ym("The filing month this office has half finished"),
          waiting: z.number().nullable().describe("Civilian N-400s waiting at the end of countedTo."),
          receivedAMonth: z.number().nullable().describe("Received a month, over the last 12 counted."),
          decidedAMonth: z.number().nullable().describe("Decided a month, over the last 12 counted."),
          filingNowHalfDecidedBy: ym("When half of the people who filed in countedTo are likely decided, at the last 12 months' speed. Null when that's past ten years"),
          url: z.string().describe("The office's page on PERM Tracker."),
        }),
      )
      .describe("One office, or every one. Counts are null where USCIS withholds some of them."),
    estimate: z
      .looseObject({
        place: z.string().describe("The office, or the whole country."),
        filed: z.string().describe("The filing month, as YYYY-MM."),
        answer: z.string().describe("The estimate in words."),
        nearlyAllDecided: z.boolean().describe("True when nearly everyone who filed then has a decision."),
        decidedNow: z.number().nullable().describe("Of every 100 who filed then, how many are decided."),
        ahead: z.number().nullable().describe("Cases waiting that were filed before the middle of that month."),
        speeds: z
          .array(
            z.looseObject({
              from: z.string().describe("The first month the speed was counted over, as YYYY-MM."),
              to: z.string().describe("The last."),
              decidedAMonth: z.number().describe("Cases decided a month then."),
              quarterBy: ym("When a quarter of those still waiting are decided"),
              halfBy: ym("When half are"),
              fourInFiveBy: ym("When four in five are"),
            }),
          )
          .describe("The same line at speeds the office has really worked at, fastest first. A month is null past ten years."),
      })
      .nullable()
      .describe("For everyone who filed in one month there. Never one case's date. Null for the list of every office with no month asked."),
    unreadable: z.array(z.string()).describe("Parts that couldn't be read just now, sent as null."),
  })
  .describe("Civilian N-400s at each USCIS field office: the posted time, who's waiting, and when a filing month is likely decided.");

const i140Counts = {
  received: count("Petitions USCIS received in the quarter."),
  approved: count("Petitions USCIS approved in the quarter."),
  denied: count("Petitions USCIS denied in the quarter."),
  pending: count("Petitions pending at the quarter's end."),
};

export const UscisI140Schema = z
  .looseObject({
    quarter: z
      .looseObject({
        fiscalQuarter: z.string().describe("USCIS's quarter, e.g. FY2026 Q3."),
        sourceFile: z.string().describe("The USCIS file the figures are from."),
        subtypes: z
          .array(
            z
              .looseObject({
                code: z.string().describe("USCIS's code for the subtype, e.g. E21."),
                label: z.string().describe("The subtype in USCIS's words."),
                ...i140Counts,
              })
              .describe("One I-140 subtype's counts."),
          )
          .describe("Every subtype USCIS reported."),
      })
      .nullable()
      .describe("USCIS's newest quarter of I-140 counts, by subtype. Null when it couldn't be read."),
    byQuarter: z
      .array(
        z
          .looseObject({
            fiscalYear: count("The federal fiscal year."),
            quarter: count("The fiscal quarter, 1 to 4."),
            category: z.string().describe("USCIS's category code."),
            categoryLabel: z.string().describe("The category in USCIS's own words."),
            ...i140Counts,
          })
          .describe("One category's counts in one quarter."),
      )
      .nullable()
      .describe("The newest eight quarters USCIS reported, oldest first, by category."),
    medianMonths: median.nullable(),
    processingTimes: postedTimes.nullable(),
    awaitingVisa: z
      .looseObject({
        month: month("The month USCIS's count is for"),
        sourceFile: z.string().describe("The USCIS file the counts are from."),
        cells: z
          .array(
            z
              .looseObject({
                country: z.string().describe("The country of chargeability, or TOTAL."),
                category: z.string().describe("The preference category, e.g. EB2, or TOTAL."),
                count: count("Approved employment-based petitions waiting for a visa number."),
              })
              .describe("One country and category."),
          )
          .describe("Every cell USCIS printed, totals included."),
      })
      .nullable()
      .describe("Approved employment-based petitions waiting for a visa number, by country and category, as USCIS counts them."),
    unreadable,
  })
  .describe("USCIS's own I-140 figures: the newest quarter by subtype and the last eight by category. Also the median and posted processing times, and approved petitions waiting for a visa number.");

const officeCounts = (who: string) =>
  z
    .looseObject({
      received: maybeCount(`${who} I-485s received in the quarter.`),
      approved: maybeCount(`${who} I-485s approved in the quarter.`),
      denied: maybeCount(`${who} I-485s denied in the quarter.`),
      pending: maybeCount(`${who} I-485s pending at the quarter's end.`),
    })
    .describe(`${who} I-485s.`);

const officeRow = z
  .looseObject({
    code: z.string().describe("USCIS's code for the office, or ALL for the total."),
    office: z.string().describe("The office's name as USCIS prints it."),
    state: z.string().describe("The office's state, or Service Center."),
    withheld: count("How many of the row's figures USCIS withheld to protect privacy. Each is null."),
    employment: officeCounts("Employment-based")
      .extend({
        pendingLastQuarter: z.number().int().nullable().describe("Employment-based I-485s pending at the end of the quarter before, when it's held."),
      })
      .describe("Employment-based I-485s, with the pending count a quarter earlier."),
    family: officeCounts("Family-based"),
    all: officeCounts("All"),
  })
  .describe("One USCIS office's I-485 counts for the quarter: employment-based, family-based, and every category together.");

const inventoryPoint = z
  .looseObject({
    asOf: day("The day USCIS's inventory is as of"),
    pending: count("Employment-based I-485s pending in USCIS's inventory."),
    visaAvailable: count("Of those, cases whose visa number is available."),
    awaitingVisa: count("Of those, cases waiting for a visa number."),
  })
  .describe("USCIS's pending employment-based I-485 inventory on one day.");

export const UscisI485Schema = z
  .looseObject({
    byOffice: z
      .looseObject({
        fiscalYear: count("The federal fiscal year."),
        quarter: count("The fiscal quarter, 1 to 4."),
        quarterEnd: day("The last day of the quarter"),
        sourceFile: z.string().describe("The USCIS file the figures are from."),
        previousQuarter: z
          .looseObject({ fiscalYear: count("The federal fiscal year."), quarter: count("The fiscal quarter, 1 to 4.") })
          .nullable()
          .describe("The quarter the pendingLastQuarter figures are from, when it's held."),
        total: officeRow.nullable(),
        offices: z.array(officeRow).describe("Every field office and service center USCIS listed."),
      })
      .nullable()
      .describe("USCIS's newest quarter of I-485 counts by office. Null when it couldn't be read."),
    inventory: z
      .looseObject({
        newest: inventoryPoint,
        history: z.array(inventoryPoint).describe("The newest 24 inventories USCIS published, oldest first."),
      })
      .nullable()
      .describe("USCIS's pending employment-based I-485 inventory. Null when it couldn't be read."),
    medianMonths: median.nullable(),
    processingTimes: postedTimes.nullable(),
    unreadable,
  })
  .describe("USCIS's own I-485 figures: the newest quarter by office, the pending employment-based inventory, and the median and posted processing times.");

/* ------------------------------------------------------------------ */
/* Consulates                                                          */
/* ------------------------------------------------------------------ */

const ivCell = z
  .looseObject({
    asPrinted: z.string().describe("The month as State printed it, e.g. Mar-2023, or N/A."),
    month: month("The month of documentarily complete cases the post is scheduling").nullable(),
    monthsBehind: z.number().int().nullable().describe("Whole months between that month and State's update. 0 means caught up. Null where State shows no month."),
  })
  .describe("One category's place in the post's interview line.");

const scheduling = z
  .looseObject({ employment: ivCell, family: ivCell, immediate: ivCell })
  .describe("Where the post's immigrant visa interview line is, by category: employment, family preference and immediate relative.");

const postFields = {
  slug: z.string().describe("The post's name in its page's address."),
  name: z.string().describe("The consulate or embassy."),
  status: z
    .looseObject({
      interviews: z.enum(["closed", "limited"]).describe("closed: no immigrant visa interviews are held. limited: only limited visa processing."),
      what: z.string().describe("State's position and where it sends these cases, in sentences."),
      source: z.string().describe("The State Department page."),
      readOn: day("The day that page was read"),
    })
    .nullable()
    .describe("Null for a post holding immigrant visa interviews. A closed post has no wait to give, whatever scheduling says."),
  scheduling: scheduling.nullable().describe("The post's line in State's newest update. Null for a post State's tool doesn't list."),
  issuedLast12Months: z.number().int().nullable().describe("Immigrant visas the post issued in the newest 12 published months. Null when State's tables couldn't be read."),
  employmentLast12Months: z.number().int().nullable().describe("Of those, employment-based visas."),
  url: z.string().describe("The post's page on permtracker.app."),
};

const refusals = z
  .looseObject({
    fiscalYear: z.number().int().describe("The federal fiscal year (October to September) the counts are for."),
    scope: z.literal("worldwide").describe("Every consulate and embassy together, never one post."),
    immigrantVisaFindings: maybeCount("Ineligibility findings on immigrant visa applications, State's own total."),
    nonimmigrantVisaFindings: maybeCount("Ineligibility findings on nonimmigrant visa applications, State's own total."),
    grounds: z
      .array(
        z
          .looseObject({
            code: z.string().describe("The section of law, as State printed it."),
            ground: z.string().describe("The ground, as State printed it."),
            immigrantFound: maybeCount("Immigrant visa applications found ineligible on this ground."),
            immigrantOvercome: maybeCount("Of the immigrant visa findings, how many were overcome."),
            nonimmigrantFound: maybeCount("Nonimmigrant visa applications found ineligible on this ground."),
            nonimmigrantOvercome: maybeCount("Of the nonimmigrant visa findings, how many were overcome."),
          })
          .describe("One ground."),
      )
      .describe("Every ground in State's table for the year, in State's order."),
    url: z.string().describe("The page on permtracker.app with every year."),
  })
  .describe("State's yearly count of visa refusals by ground, worldwide, for the newest fiscal year held.");

const interviewPause = z
  .looseObject({
    status: z.literal("paused").describe("Interviews are paused."),
    scope: z.literal("worldwide").describe("State postponed immigrant visa interviews worldwide, not for particular nationalities. An I-485 filed inside the US isn't part of it."),
    since: day("When State's pause began, about"),
    sinceAsSaid: z.string().describe("The same, in words: State gave no exact day."),
    summary: z.string().describe("What State did, in plain words."),
    checkedOn: day("The day the sources were last read"),
    secondInterviews: z.string().describe("The cases refused under the 75-country pause that were sent back for review, what State told the court about them, and which posts hold their second interviews."),
    sources: z
      .array(
        z
          .looseObject({ label: z.string().describe("What the source is."), url: z.string().describe("Where it is."), date: day("The date of the source"), quote: z.string().describe("The source's own words.") })
          .describe("One source."),
      )
      .describe("State's own words to the court."),
  })
  .describe("The worldwide pause on immigrant visa interviews, from the record the site's consulate pages show.");

const entryProclamation = z
  .looseObject({
    name: z.string().describe("The proclamation."),
    citation: z.string().describe("Its Federal Register citation."),
    effective: day("The day it took effect"),
    checkedOn: day("The day the list was last checked against the Federal Register"),
    source: z.string().describe("Its text."),
    countries: z
      .array(
        z
          .looseObject({
            code: z.string().describe("The country's two-letter code."),
            name: z.string().describe("The country, as the proclamation names it."),
            listed: z.enum(["full", "partial"]).describe("full: immigrant and nonimmigrant visas. partial: immigrant visas and B, F, M and J visas (Turkmenistan: immigrant visas alone)."),
            section: z.string().describe("The section that lists it."),
          })
          .describe("One country."),
      )
      .describe("Every country it lists. By nationality, not by where the consulate is, and with exceptions the text names."),
  })
  .describe("The proclamation that restricts visas and entry by nationality.");

const seventyFiveCountries = z
  .looseObject({
    refusedFrom: day("The day consular officers began refusing immigrant visas to nationals of the 75 countries"),
    courtEndedOn: day("The day a federal court struck the policy down"),
    months: z
      .array(
        z
          .looseObject({
            month: month("The month"),
            issued: z.number().describe("Immigrant visas issued to nationals of the 75 countries."),
            employment: z.number().describe("Of those, the employment-based ones."),
            everyoneElseIssued: z.number().describe("Immigrant visas issued to everyone else."),
            everyoneElseEmployment: z.number().describe("Of those, the employment-based ones."),
          })
          .describe("One month, oldest first."),
      )
      .describe("Every month State has published since the comparison starts."),
    url: z.string().describe("The page on permtracker.app."),
  })
  .describe("Immigrant visas issued to nationals of the 75 countries State refused from January 2026, beside everyone else.");

const holdTimes = z
  .looseObject({
    basis: z.literal("self-reported").describe("What people reported about their own visas, never State's figure."),
    asOf: day("The day the reports were read"),
    since: day("The first interview day counted"),
    people: count("People who reported a 221(g)."),
    approved: maybeCount("Of them, how many were approved. Null under 5."),
    medianDaysOfApproved: z.number().nullable().describe("The middle wait from the interview to the approval, of the people approved. It leaves out everyone still waiting, so it reads short."),
    medianDaysWaitingCounted: z.number().nullable().describe("The day half of everyone had been approved by, the people still waiting counted. Null when half haven't been."),
    approvedByDay: z.array(z.looseObject({ day: z.number().describe("Days after the interview."), share: share("Share approved by then, the waiting counted") }).describe("One day.")).describe("The share approved by each day."),
    url: z.string().describe("The page on permtracker.app."),
  })
  .describe("How long a 221(g) (administrative processing) lasted, as people reported it.");

const visaStatusWords = z.looseObject({ means: z.string().describe("What it means."), next: z.string().describe("What to do next.") });

export const ConsulatesSchema = z
  .looseObject({
    interviewPause: interviewPause.nullable().describe("Null once interviews have resumed."),
    entryProclamation,
    seventyFiveCountries: seventyFiveCountries.nullable().describe("Null when State's issuance tables couldn't be read or aren't loaded."),
    refusalsWorldwide: refusals.nullable().describe("Refusals by ground worldwide, not by consulate. Null when State's table couldn't be read or isn't loaded."),
    unreadable,
    asOf: day("State's newest update to its scheduling tool").nullable(),
    issuedFrom: month("The first of the 12 issuance months counted").nullable(),
    issuedTo: month("The last of them").nullable(),
    posts: z.array(z.looseObject(postFields).describe("One consulate.")).describe("Every post that schedules or issues immigrant visas, by name."),
    workVisaPosts: z
      .array(z.looseObject({ slug: z.string().describe("The slug the consulate endpoint takes."), name: z.string().describe("The consulate's city."), url: z.string().describe("Its page.") }).describe("One consulate."))
      .nullable()
      .describe("The posts that issue work, student and visitor visas and no immigrant ones, such as Hyderabad. Null when the list couldn't be read."),
    administrativeProcessing: holdTimes.nullable().describe("Every consulate together. Null when not enough people have reported one."),
    nationalVisaCenter: z
      .looseObject({
        asOf: day("The day State's NVC Timeframes page gives"),
        creatingCasesSentOn: day("NVC is creating the cases USCIS sent it on this day"),
        creatingDaysBehind: z.number().nullable().describe("Days from then to asOf: about how long a new case waits to be created."),
        reviewingDocumentsSentOn: day("NVC is reviewing the documents sent to it on this day"),
        reviewingDaysBehind: z.number().nullable().describe("Days from then to asOf: about how long documents wait for review."),
        answeringInquiriesSentOn: day("NVC is answering the questions sent to it on this day").optional().describe("Left out when State's page doesn't give it."),
        answeringDaysBehind: z.number().nullable().optional().describe("Days from then to asOf: about how long a question waits for an answer."),
        url: z.string().describe("The page that shows it."),
      })
      .nullable()
      .describe("The step before the consulate: how far behind the National Visa Center is, from State's weekly page. Null when no reading could be read."),
    waitingList: z
      .looseObject({
        asOf: day("The November 1 State counted the newest year to"),
        years: z
          .array(z.looseObject({ asOf: day("That year's November 1") }).describe("One year: applicants by category (F1 to F4, E1 to E5, EW, E3S), the family total F, the employment total E and everyone, ALL."))
          .describe("Every year State has published, newest first."),
        employmentByCountry: z.array(z.looseObject({ country: z.string().describe("The country."), applicants: count("Employment-based applicants waiting.") }).describe("One country.")).describe("The newest year's employment-based applicants by country, as State lists them."),
        url: z.string().describe("The page that shows it."),
      })
      .nullable()
      .describe("Immigrant visa applicants waiting at the National Visa Center, families included: consular cases only, so anyone adjusting status at USCIS isn't in it. Null when State's list couldn't be read."),
    visaStatuses: z
      .looseObject({
        url: z.string().describe("The page that explains each one."),
        statuses: z
          .array(
            z
              .looseObject({
                status: z.string().describe("The status in State's own words, such as Refused."),
                final: z.boolean().describe("Whether it's the last one a case shows."),
                immigrantOrK: visaStatusWords.nullable().describe("For an immigrant or K visa. Null when State doesn't show it for one."),
                otherVisas: visaStatusWords.nullable().describe("For a work, student, visitor or other temporary visa. Null when State doesn't show it for one."),
                url: z.string().describe("The page, open on this status."),
              })
              .describe("One status."),
          )
          .describe("Every status, in the usual order."),
      })
      .describe("What each status on State's visa status page (CEAC) means and what to do next. PERM Tracker never looks up a person's own status there."),
  })
  .describe("Every consulate's immigrant visa interview line, from State's IV Scheduling Status Tool, and the visas each issued in the newest 12 months.");

export const ConsulateSchema = z
  .looseObject({
    ...postFields,
    issuesImmigrantVisas: z.boolean().describe("False at a post with work, student and visitor visas alone: its immigrant visa parts are null or empty."),
    nextInterviews: z
      .looseObject({
        asOf: day("The day of State's wait table").nullable(),
        classes: z
          .array(
            z
              .looseObject({
                kind: z.enum(["work", "student", "visitor"]).describe("The kind of visa."),
                visaClasses: z.string().describe("The visa classes, as State groups them."),
                printed: z.string().describe("The wait as State printed it."),
                days: z.number().nullable().describe("The same in days, a month being 30 as State counts it. Null for no figure."),
              })
              .describe("One kind of visa."),
          )
          .describe("Empty when State's table doesn't list the post."),
      })
      .describe("The wait for the next work, student and visitor visa interview, from State's Global Visa Wait Times."),
    administrativeProcessing: holdTimes.nullable().describe("At this consulate. Null when not enough people have reported one."),
    interviewPause: interviewPause.nullable().describe("The worldwide pause, not this consulate's alone. Null once interviews have resumed."),
    history: z
      .array(
        z
          .looseObject({ asOf: day("The day of State's update"), employment: ivCell, family: ivCell, immediate: ivCell })
          .describe("The post's line in one of State's updates."),
      )
      .describe("Every update State made to the post's line that PERM Tracker holds, oldest first."),
    monthlyIssuances: z
      .array(
        z
          .looseObject({
            month: month("The month"),
            total: z.number().int().describe("Every immigrant visa issued that month."),
            byCategory: z.record(z.string(), z.number()).describe("Visas issued that month, by State's category."),
          })
          .describe("One month of the post's issuances."),
      )
      .describe("Immigrant visas the post issued each month, by category, the newest 36 months, oldest first."),
    k1Visas: z
      .array(z.looseObject({ month: month("The month"), issued: count("K-1 fiancé(e) visas issued that month.") }).describe("One month."))
      .nullable()
      .describe(
        "K-1 fiancé(e) visas the post issued, from State's monthly nonimmigrant tables, the newest 12 months held, oldest first. It's a count of visas issued, never a wait. Null when the tables don't list the post or couldn't be read.",
      ),
    unreadable,
  })
  .describe("One consulate: its interview line now and over time, and the immigrant visas it issued each month.");

/* ------------------------------------------------------------------ */
/* Immigration courts and judges                                       */
/* ------------------------------------------------------------------ */

const courtShare = (what: string) => share(what).nullable();

const courtOutcomes = z
  .looseObject({
    removal: count("Ordered removed."),
    protection: count("Protection granted: a removal order with withholding or torture convention protection."),
    relief: count("Relief granted."),
    voluntaryDeparture: count("Voluntary departure."),
    terminated: count("Terminated or dismissed."),
    other: count("Any other ending."),
  })
  .describe("How the decisions ended, as counts.");

const courtFigureFields = {
  pending: count("Cases waiting on the day of EOIR's file."),
  receivedByFiscalYear: z.record(z.string(), z.number()).describe("Cases received each fiscal year, each counted once."),
  decidedByFiscalYear: z.record(z.string(), z.number()).describe("Decisions each fiscal year, a reopened case counted again."),
  medianDays: z.number().nullable().describe("Median days to a decision. Null where too few cases were decided."),
  outcomes: courtOutcomes.nullable().describe("Null where nothing was decided."),
  inAbsentiaShare: courtShare("Share of decisions that were removal orders in absentia"),
  representedShare: courtShare("Share with a representative"),
  asylum: z.looseObject({ decided: count("Asylum applications decided."), granted: count("Of those, granted.") }).describe("Asylum applications.").nullable(),
};

const courtRowFields = {
  slug: z.string().describe("The court's name in its page's address."),
  name: z.string().describe("The court's place, with its code when another court shares the name."),
  state: z.string().describe("The state's two letters, or empty."),
  city: z.string().describe("The city."),
  pending: count("Cases waiting on the day of EOIR's file."),
  decided: count("Decisions in the newest full fiscal year."),
  medianDays: z.number().nullable().describe("Median days to a decision. Null where too few cases were decided."),
  closed: z
    .looseObject({
      on: day("The court's last day"),
      what: z.string().describe("When it closed and where its cases went, in sentences."),
      movedTo: z.string().nullable().describe("The slug of the court its cases went to."),
      notice: z.string().describe("EOIR's notice."),
    })
    .nullable()
    .describe("Null for an open court. EOIR's file keeps a closed court's old address and its last cases."),
  url: z.string().describe("The court's page on permtracker.app."),
};

const eoirDates = { asOf: day("The date of EOIR's file"), fiscalYear: count("The newest full fiscal year the figures cover.") };

export const CourtsSchema = z
  .looseObject({ ...eoirDates, courts: z.array(z.looseObject(courtRowFields).describe("One court.")).describe("Every court with cases, most waiting first.") })
  .describe("Every immigration court's backlog, newest year's decisions and median wait, from EOIR's case file. Counts only, never a case.");

export const CourtSchema = z
  .looseObject({
    ...eoirDates,
    ...courtRowFields,
    rank: count("1 for the court with the most cases waiting."),
    courtsListed: count("How many courts that rank is out of."),
    ...courtFigureFields,
    everyCourt: z.looseObject(courtFigureFields).describe("The same figures for every court together."),
  })
  .describe("One immigration court's figures, beside every court's.");

const judgeRowFields = {
  slug: z.string().describe("The judge's name in their page's address."),
  name: z.string().describe("The judge, as EOIR's judge list names them."),
  court: z.string().nullable().describe("The court the judge decided most cases in, over the newest full fiscal year."),
  courtSlug: z.string().nullable().describe("That court's slug."),
  decisions: count("Removal decisions in the newest full fiscal year."),
  removedShare: courtShare("Share ending in a removal order, only from 10 decisions"),
  reliefOrProtectionShare: courtShare("Share ending in relief or protection, only from 10 decisions"),
  url: z.string().describe("The judge's page on permtracker.app."),
};

export const JudgesSchema = z
  .looseObject({
    ...eoirDates,
    court: z.string().nullable().describe("The court the list was narrowed to, or null for every judge."),
    judges: z.array(z.looseObject(judgeRowFields).describe("One judge.")).describe("Judges with a decision in the newest full fiscal year, most decisions first."),
  })
  .describe("Immigration judges and how their removal decisions ended, from EOIR's case file. Counts and shares only, never a case.");

export const JudgeSchema = z
  .looseObject({
    ...eoirDates,
    ...judgeRowFields,
    rank: count("1 for the judge with the most decisions."),
    judgesListed: count("How many judges that rank is out of."),
    active: z.boolean().describe("Whether EOIR's list says the judge is active."),
    outcomes: courtOutcomes.nullable().describe("Null under 10 decisions."),
    inAbsentiaShare: courtShare("Share of decisions that were removal orders in absentia"),
    decisionsByFiscalYear: z.record(z.string(), z.number()).describe("Decisions each fiscal year."),
    years: z
      .array(
        z
          .looseObject({
            fiscalYear: count("The fiscal year."),
            decisions: count("Decisions that year."),
            removedShare: courtShare("Share ordered removed"),
            reliefOrProtectionShare: courtShare("Share ending in relief or protection"),
            voluntaryDepartureShare: courtShare("Share of voluntary departure"),
            inAbsentiaShare: courtShare("Share ordered removed in absentia"),
          })
          .describe("One year. Shares are null under 10 decisions."),
      )
      .describe("Each fiscal year's outcomes, newest first. Empty where the record holds no years."),
    everyCourt: z
      .looseObject({ removedShare: courtShare("Share ordered removed, every court"), reliefOrProtectionShare: courtShare("Share ending in relief or protection, every court") })
      .describe("The same shares for every court together."),
  })
  .describe("One immigration judge's figures, beside every court's. They follow the cases the court assigns, so they aren't a prediction.");

/* ------------------------------------------------------------------ */
/* Timelines people reported                                           */
/* ------------------------------------------------------------------ */

const step = z
  .looseObject({
    id: z.string().describe("The step's id, e.g. perm-decision."),
    label: z.string().describe("The step in words."),
    stage: z.string().describe("Its stage: h1b, pwd, perm, i140, i485 or consular; side for a filing beside the case."),
    verified: z.boolean().describe("True when the figure counts only timelines PERM Tracker checked."),
    cases: count("Cases behind the figure, in its window."),
    windowDays: z.number().int().nullable().describe("The days this figure covers: 183 or 365, or the time frame asked for. Null when even a year holds too few cases."),
    medianDays: z.number().nullable().describe("The median days the step took."),
    p25Days: z.number().nullable().describe("A quarter of cases took this many days or fewer."),
    p75Days: z.number().nullable().describe("Three quarters took this many days or fewer."),
    stillWaiting: z.number().int().nullable().describe("People who began the step and report no end, so the days leave them out. Null under 5."),
    stillWaitingLonger: z.number().int().nullable().describe("Of those, the ones already waiting longer than p75Days. Null under 5."),
    finishedShare: z
      .looseObject({ of: count("People who began the step 6 to 18 months ago."), done: count("How many of them report its end.") })
      .nullable()
      .describe("How many who began a while ago report finishing. Null under 10, or for a picked time frame."),
    averageDays: z.number().nullable().describe("The same cases' average days. A few very long waits pull it above the median."),
    nineInTenDays: z.number().nullable().describe("Nine in ten of the cases took this many days or fewer."),
    withinMonths: z
      .array(
        z
          .looseObject({
            months: z.number().int().describe("The number of months: 1, 2, 3, 6 or 12."),
            cases: count("How many of the figure's cases took that long or less."),
          })
          .describe("One mark."),
      )
      .nullable()
      .describe("How soon the step finished, over the same cases: people still waiting aren't in it. Null when even a year holds too few cases."),
    before: z
      .looseObject({ medianDays: z.number().describe("The median days."), cases: count("The cases behind it.") })
      .nullable()
      .describe("The six months before the window, when both hold enough cases: which way the step is moving."),
    allTime: count("Every case ever reported for the step."),
    months: z
      .array(
        z
          .looseObject({
            month: month("The month the step finished"),
            cases: count("Cases that finished the step that month."),
            medianDays: z.number().nullable().describe("Their median days. Null when the month holds too few cases."),
          })
          .describe("One month."),
      )
      .describe("Month by month."),
  })
  .describe("How long one step took for the people who reported it.");

const recordValue = z.union([z.string(), z.number(), z.null()]);

export const RecordListsSchema = z
  .looseObject({
    lists: z
      .array(
        z.looseObject({
          list: z.string().describe("The list's key, for /records/{list}."),
          name: z.string().describe("Its name."),
          one: z.string().describe("What one row is."),
          many: z.string().describe("The word for more than one row."),
          shelf: z.string().describe("The heading it sits under."),
          source: z.string().describe("Where its rows come from and what they count."),
          groupsAtMost: z.number().int().describe("The most fields one count groups by."),
          fields: z
            .array(
              z.looseObject({
                key: z.string().describe("The argument's name."),
                label: z.string().describe("What the field is."),
                kind: z.enum(["text", "number", "date", "choice", "page"]).describe("text: any part of a word. number: a number or a range like 10..500. date: a day, month, year or range. choice: one value or several, comma-joined. page: a page's slug."),
                unit: z.string().optional().describe("How a number reads."),
                choices: z.array(z.looseObject({ value: z.string().describe("What to send."), label: z.string().describe("Its words.") }).describe("One choice.")).optional().describe("A choice's values."),
                choiceCount: z.number().int().optional().describe("How many values, when too many to list."),
                note: z.string().optional().describe("What else to send."),
                groups: z.boolean().describe("Whether `by` takes it."),
                column: z.boolean().describe("Whether rows carry it."),
              }).describe("One field."),
            )
            .describe("Its fields."),
        }).describe("One list."),
      )
      .describe("Every list of records."),
  })
  .describe("Every list of records the search holds.");

export const RecordSearchSchema = z
  .looseObject({
    list: z.string().describe("The list read."),
    name: z.string().describe("Its name."),
    by: z.array(z.string()).describe("The fields counted by; empty for rows."),
    sort: z.string().describe("The order, as field-asc or field-desc; n is the count in a grouped view."),
    page: z.number().int().describe("This page."),
    perPage: z.number().int().describe("The most rows a page holds here."),
    pages: z.number().int().describe("Pages that can be read."),
    matches: z.number().int().describe("Rows, or groups, that match."),
    total: z
      .looseObject({
        records: z.number().int().describe("Records behind every match."),
        sums: z.record(z.string(), z.number()).describe("Each summed field's total over every match."),
        wait: z
          .looseObject({ middle: z.number().describe("The middle wait in days."), p90: z.number().nullable().describe("Nine in ten waited this many days or less; null under ten records.") })
          .nullable()
          .optional()
          .describe("On a list of waits: over every match, null with too few to read."),
      })
      .describe("Over every match, not the page."),
    rows: z
      .array(z.record(z.string(), recordValue).describe("A row's field values, or a group's values, count (n) and figures; url is its page, sourceUrl the official document's own address where the list holds one."))
      .describe("One page."),
    refused: z.array(z.string()).describe("What was left out or narrowed, in words."),
  })
  .describe("One page of a list's rows, or its counts.");

export const TimelinesSchema = z
  .looseObject({
    scope: z.enum(["all", "office", "consulate", "places"]).describe("all: every reported case. office: one USCIS office. consulate: one consulate. places: the figures by place (view=places)."),
    place: z.string().nullable().describe("The office code, center code or consulate slug asked for, or null for all."),
    basis: z
      .enum(["employment", "family"])
      .nullable()
      .describe("An office's figures only: employment-based cases, or family-based cases (basis=family), never mixed. Null for all and for a consulate."),
    asOf: day("The day the figures were worked out"),
    cases: count("Reported cases behind the figures, each person once. Null with view=places, where each row has its own.").nullable(),
    steps: z.array(step).describe("Each step with enough cases for a figure."),
    beside: z
      .array(step)
      .optional()
      .describe("All only: filings outside the employer's road, worked out the same way: OPT and STEM OPT work permits, H-4 papers, I-539s and evidence requests among them."),
    places: z
      .array(
        z
          .looseObject({
            step: z.string().describe("The step's id."),
            label: z.string().describe("The step in words."),
            kind: z.enum(["office", "center", "consulate"]).describe("A USCIS office, a service center or a consulate."),
            code: z.string().describe("The office's or center's code, or the consulate's slug."),
            name: z.string().describe("The place's name."),
            url: z.string().nullable().describe("Its page on PERM Tracker."),
            cases: count("Cases behind the figure; under five, the cases reported there in the last 12 months."),
            windowDays: z.number().int().nullable().describe("The days the figure covers, 183 or 365. Null under five cases."),
            medianDays: z.number().nullable().describe("The middle wait in days. Null under five cases."),
            nineInTenDays: z.number().nullable().describe("Nine in ten took this many days or fewer. Null under five cases."),
            stillWaiting: z.number().int().nullable().describe("People who began the step here and report no end. Null under five."),
          })
          .describe("One step at one place."),
      )
      .optional()
      .describe("With view=places only: one row for each step at each place."),
    timeFrame: z
      .looseObject({
        from: day("The first day counted"),
        to: day("The last day counted"),
        countedBy: z.enum(["finished", "started"]).describe("Which day puts a case in the time frame."),
      })
      .optional()
      .describe("With step only: the time frame its one figure covers."),
    lastWeek: z
      .looseObject({
        from: day("The first day of the week"),
        through: day("The last day of the week"),
        steps: z
          .array(
            z
              .looseObject({
                id: z.string().describe("The step's id."),
                label: z.string().describe("The step in words."),
                count: z.number().int().nullable().describe("People who reported finishing it that week. Null when under 5."),
              })
              .describe("One step."),
          )
          .describe("Approvals reported in the week, by step."),
      })
      .nullable()
      .describe("All only: the approvals people reported in the newest week."),
    waiting: z
      .looseObject({
        heardFromDays: count("How far back someone's newest report may be and still count as waiting, in days."),
        heard: count("People heard from in that time."),
        byStage: z
          .array(z.looseObject({ id: z.string().describe("The stage's id."), label: z.string().describe("The stage in words."), count: count("People at it.") }).describe("One stage."))
          .describe("Where the people heard from are waiting, at the furthest step each reported."),
        lines: z
          .array(
            z
              .looseObject({
                category: z.string().describe("The preference category."),
                country: z.string().describe("The country of chargeability."),
                counts: z.array(z.number().int().nullable()).describe("One count per stage, in byStage's order. Null where it's under 5."),
                total: count("Everyone waiting in this line."),
              })
              .describe("One category and country."),
          )
          .describe("The same people by category and country. A line of fewer than 5 isn't listed."),
        unlisted: count("People no line shows."),
      })
      .nullable()
      .describe("Who's still waiting, as counts. Null for a place without enough cases."),
    i140: z
      .array(
        z
          .looseObject({
            category: z.string().describe("The I-140 category."),
            premium: z.string().describe("Premium processing: with filing, after filing, yes, none or not given."),
            reported: count("I-140s reported in this group."),
            decidedAllTime: count("Of those, decided, any year."),
            windowDays: count("The window the figures cover, in days."),
            decided: count("Decided in the window."),
            approvedShare: z.number().nullable().describe("The share of those approved, 0 to 1."),
            medianDays: z.number().nullable().describe("The median days to a decision."),
            rfeShare: z.number().nullable().describe("The share that got a request for evidence or a notice of intent to deny, 0 to 1, of the rfeOf decided petitions whose source asks everyone."),
            rfeOf: z.number().int().optional().describe("How many decided petitions the RFE share is of."),
          })
          .describe("One category and premium choice."),
      )
      .nullable()
      .describe("All only: reported I-140s by category and premium processing."),
    overview: z
      .looseObject({
        people: count("Listed cases from every source, each person once."),
        inSeveral: count("Of those, reported in more than one place."),
        i140s: count("Of those, with an I-140 date or decision."),
        sources: z
          .array(z.looseObject({ name: z.string().describe("The kind of place: group chats, online forums, shared spreadsheets and trackers, or PERM Tracker."), cases: count("Cases reported there.") }).describe("One kind of place."))
          .describe("Where the cases were reported, by kind of place. A case in two kinds counts in each."),
        offices: z
          .array(z.looseObject({ office: z.string().describe("USCIS's office code."), cases: count("Employment-based I-485s reported there.") }).describe("One office."))
          .describe("Employment-based I-485s by USCIS office, the most reported first."),
      })
      .nullable()
      .describe("All only: the merged list at a glance."),
    unreadable,
  })
  .describe("What people reported about their own cases, merged across sources and counted once each: how long each step took, and who's still waiting. Self-reported.");

/* ------------------------------------------------------------------ */
/* The estimates' own record                                           */
/* ------------------------------------------------------------------ */

const graded = z
  .looseObject({
    since: day("The first day a prediction was recorded").nullable(),
    recorded: count("Predictions recorded."),
    graded: count("Of those, graded against a decision."),
    typicalMissDays: z.number().nullable().describe("The median days between the predicted day and the decision."),
    biasDays: z.number().nullable().describe("The median of decision minus prediction: above 0 means decisions came later than predicted."),
    inRangeShare: z.number().nullable().describe("The share of graded predictions decided inside the range given, 0 to 1."),
    within14Share: z.number().nullable().describe("The share decided within 14 days of the predicted day, 0 to 1."),
    overdue: count("Predictions past their day and still waiting."),
    missAtLeastDays: z.number().nullable().describe("The typical miss counting each overdue case at the days it's already late: a floor."),
  })
  .describe("One program's daily sample of predictions, graded as DOL decides.");

export const AccuracySchema = z
  .looseObject({
    checks: z
      .array(
        z
          .looseObject({
            key: z.string().describe("The check's id, e.g. perm-line."),
            estimate: z.string().describe("What's estimated, as a reader would ask it."),
            result: z.string().describe("How the check came out, in short."),
            basis: z.string().describe("The cases it was checked on, with their days."),
          })
          .describe("One estimate and its check."),
      )
      .nullable()
      .describe("Every estimate the site gives, with how its own check came out, as the scorecard prints it. Null when the checks couldn't be read."),
    permBacktest: z
      .looseObject({
        from: day("The first day of the backtest"),
        to: day("Its last day"),
        decided: count("PERM cases DOL decided in it."),
        typicalMissDays: z.number().nullable().describe("The median days between each case's date and its decision."),
        within7Share: z.number().nullable().describe("The share decided within a week of their date, 0 to 1."),
        decidedByEndRight: z.number().nullable().describe("The share of calls about the window (decided by the end, or not yet) that were right, 0 to 1."),
      })
      .nullable()
      .describe("The PERM backtest: real decisions, each dated as the line stood on the first day."),
    dailySample: z
      .looseObject({
        perm: graded.nullable(),
        pwd: graded.nullable(),
      })
      .nullable()
      .describe("The dates recorded for a random sample of pending cases, graded as DOL decides them."),
    unreadable,
  })
  .describe("How close PERM Tracker's estimates land, graded against what DOL and the State Department did.");

export const ReceiptStatusSchema = z
  .looseObject({
    checked: z.boolean().describe("False when we haven't checked this number, which says nothing about whether the case exists."),
    form: z.string().nullable().describe("The form USCIS names for it, like I-485, when we have it."),
    status: z.string().nullable().describe("The last status we saw, in USCIS's own words."),
    group: z.string().nullable().describe("What the status amounts to: waiting, rfe, approved, denied, revoked, rejected, withdrawn, closed, decided or other."),
    checkedOn: z.string().nullable().describe("The day we last checked it, YYYY-MM-DD."),
    statusSince: z.string().nullable().describe("The day USCIS gives for that status, YYYY-MM-DD, when we have it."),
    firstSeenOn: z.string().nullable().describe("The day we first saw that status, YYYY-MM-DD. It can be later than USCIS's own day."),
    receivedMonth: z.string().nullable().describe("The month USCIS received the case, YYYY-MM, when known."),
    note: z.string().describe("What the answer is, in a sentence. Show it with the status."),
    uscisUrl: z.string().describe("USCIS's own case status page, the authority. The number is typed there."),
    unreadable: z.array(z.string()).describe("The fields that couldn't be read this time. A null not named here means we don't have it."),
  })
  .describe("The last status we saw for one USCIS receipt number.");

const counted = z.looseObject({ name: z.string().describe("The name DOL holds."), count: count("How many PERM filings.") });
const groupRow = {
  name: z.string().describe("The city, industry, country or state."),
  slug: z.string().describe("The name in its page's address."),
  url: z.string().describe("The page that shows it."),
  total: count("PERM decisions counted."),
  certified: count("Certified."),
  denied: count("Denied."),
  withdrawn: count("Withdrawn."),
  medianAnnualWage: maybeCount("Median offered yearly wage, dollars."),
  fromFiscalYear: maybeCount("First fiscal year counted."),
  toFiscalYear: maybeCount("Last fiscal year counted."),
  code: z.string().optional().describe("States only: the two-letter code."),
  medianDays: maybeCount("States only: middle days from filing to decision.").optional(),
  decisionsFrom: z.string().nullable().optional().describe("States only: the first decision month counted, YYYY-MM."),
  decisionsTo: z.string().nullable().optional().describe("States only: the last decision month counted, YYYY-MM."),
};

export const GroupSearchSchema = z
  .looseObject({
    results: z.array(z.looseObject(groupRow)).describe("Busiest first."),
    more: z.boolean().describe("Whether more names fit than were returned."),
  })
  .describe("PERM decisions by worksite city, industry, country of citizenship or worksite state.");

export const GroupSchema = z
  .looseObject({
    ...groupRow,
    denialRate: maybeCount("States only: percent of decisions denied, when there are enough to say.").optional(),
    topOccupationShare: maybeCount("States only: percent of filings in its biggest occupation.").optional(),
    topEmployerShare: maybeCount("States only: percent of filings at its biggest employer.").optional(),
    years: z.array(z.looseObject({ fy: count("Fiscal year."), certified: count("Certified."), denied: count("Denied."), withdrawn: count("Withdrawn.") })).optional().describe("Decisions by fiscal year."),
    employers: z.array(counted).optional().describe("The employers who filed most."),
    occupations: z.array(z.looseObject({ socCode: z.string().describe("The SOC code."), title: z.string().describe("Its title."), count: count("How many PERM filings.") })).optional().describe("The occupations filed most."),
    states: z.array(counted).optional().describe("Worksite states."),
    cities: z.array(counted).optional().describe("Worksite cities."),
    countries: z.array(counted).optional().describe("Countries of citizenship."),
    industries: z.array(counted).optional().describe("Industries."),
  })
  .describe("One city's, industry's, country's or state's PERM record. A state has occupations and employers, and no years or places.");

export const DateAnswerSchema = z
  .looseObject({
    calculation: z.string().describe("Which calculation was run."),
    today: day("The Eastern day the answer was worked out for"),
    dates: z.array(z.looseObject({ label: z.string().describe("What the day is."), date: day("The day"), detail: z.string().nullable().describe("Why it is that day, when there is something to say.") })).describe("The days worked out, each named."),
    summary: z.string().nullable().describe("A verdict in words, when there is one."),
    warnings: z.array(z.string()).describe("Doubts about the dates sent, or something to know. Show them with the dates."),
    rules: z.array(z.string()).describe("The rules the dates rest on."),
    notice: z.string().describe("Show it with the dates: a calculated estimate, not legal advice."),
    bulletin: z
      .looseObject({ usedMonth: z.string().nullable().describe("The visa bulletin month, YYYY-MM, that made the visa available. Null when none has."), readThrough: z.string().nullable().describe("The newest bulletin month read.") })
      .optional()
      .describe("For cspa_age: the visa bulletins the answer read."),
    findings: z
      .array(z.looseObject({ part: z.string().describe("The part of the case."), tone: z.string().describe("good, warn, bad or info."), headline: z.string().describe("What happens to it."), detail: z.array(z.string()).describe("Why."), rules: z.array(z.string()).describe("The rules' addresses.") }))
      .optional()
      .describe("For job_change: each part of the case."),
    steps: z.array(z.looseObject({ text: z.string().describe("What to do."), url: z.string().nullable().describe("Where.") })).optional().describe("For job_change: what to do next."),
  })
  .describe("Dates worked out from the dates a person sent.");

const airportMinutes = {
  nonUsMinutes: z.number().nullable().describe("Non-US passengers' average wait in minutes. Null when too few passengers, never zero."),
  usMinutes: z.number().nullable().describe("US citizens' average wait in minutes."),
  nonUsPassengers: count("Non-US passengers behind the average.").nullable(),
};

export const AirportWaitsSchema = z
  .looseObject({
    from: day("The first day of the newest weeks"),
    to: day("The last day CBP's file holds"),
    airports: z
      .array(z.looseObject({ code: z.string().describe("The airport's code."), name: z.string().describe("Its name."), city: z.string().describe("City."), state: z.string().describe("State."), url: z.string().describe("The airport's page on PERM Tracker."), ...airportMinutes }))
      .optional()
      .describe("Every airport, when none is asked."),
    airport: z.looseObject({ code: z.string().describe("Code."), name: z.string().describe("Name."), city: z.string().describe("City."), state: z.string().describe("State.") }).optional().describe("The airport asked for."),
    answer: z.string().optional().describe("The wait in one sentence."),
    ...Object.fromEntries(Object.entries(airportMinutes).map(([k, v]) => [k, v.optional()])),
    halfWaited: z.string().nullable().optional().describe("What half the passengers waited, in words."),
    weekday: z.number().nullable().optional().describe("The day of the week asked, Sunday 0, or null for every day."),
    hoursSince: day("The first day of the months behind the hours").optional(),
    byHour: z
      .array(z.looseObject({ hour: z.number().describe("Arrival hour on the airport's clock, 0 to 23."), nonUsMinutes: z.number().nullable().describe("Non-US passengers' usual wait."), usMinutes: z.number().nullable().describe("US citizens' usual wait.") }))
      .optional()
      .describe("The usual wait by arrival hour, only the hours with enough passengers."),
    bestHour: z.number().nullable().optional().describe("The arrival hour with the shortest usual non-US wait."),
    worstHour: z.number().nullable().optional().describe("The hour with the longest."),
    terminals: z.array(z.looseObject({ terminal: z.string().describe("Terminal."), ...airportMinutes })).optional().describe("Each terminal over the newest weeks."),
    nearby: z.array(z.string()).optional().describe("Codes of airports nearby."),
  })
  .describe("CBP's passport control waits at US airports over the newest weeks. CBP's figures; nothing is forecast.");

const followingCode = z.looseObject({
  code: z.string().describe("The code that came next."),
  meaning: z.string().nullable().describe("What it usually means."),
  people: count("People it followed for."),
  typicalDays: z.number().describe("Typical days between the two."),
});

export const NextCodesSchema = z
  .looseObject({
    form: z.string().nullable().describe("The form asked for, or null."),
    code: z.string().nullable().describe("The code asked for, or null."),
    codes: z
      .array(
        z.looseObject({
          form: z.string().describe("The form."),
          code: z.string().describe("The code in the account."),
          meaning: z.string().nullable().describe("What the code usually means."),
          people: count("People who shared this code on this form."),
          stillNewest: count("Of them, those with nothing newer yet."),
          answer: z.string().describe("What usually comes next, in a few words."),
          after: z.array(followingCode).describe("The codes that followed, most common first."),
          approvalOvercounted: z.boolean().describe("True when an approval code is among them: people post most when it lands, so its count holds too many."),
        }),
      )
      .describe("One row for each form and code with enough people."),
  })
  .describe("What came after a USCIS account code, counted from updates people shared.");

const middle = (what: string) =>
  z
    .looseObject({ n: count("How many it's over."), p25: z.number().describe("A quarter were at or under this."), median: z.number().describe("The middle one."), p75: z.number().describe("Three quarters were at or under this.") })
    .nullable()
    .describe(`${what} Null under the floor.`);

export const AccountUpdatesSchema = z
  .looseObject({
    group: z.unknown().describe('The group counted: "all", or the form, office, center, category, country or code asked for (an office may carry a category).'),
    words: z.string().describe("The group in words."),
    people: z.number().int().nullable().describe("People who shared an update in it. Null under the floor."),
    updates: z.number().int().nullable().describe("Updates they noted. A day with a code, and a silent update, each count once."),
    silent: z.number().int().nullable().describe("Of those, silent updates: the account's date moved with no code."),
    figures: z
      .looseObject({
        floor: count("The fewest people a figure is shown for."),
        perPerson: middle("Updates each person noted."),
        untilApproval: middle("Updates each approved person noted from filing to the day before the approval."),
        first: middle("Days from filing to a person's first update."),
        gap: middle("Days between one update and the next."),
        days: z.array(z.looseObject({ day: z.string().describe("YYYY-MM-DD."), people: count("People with an update that day.") })).describe("The last 60 days, oldest first."),
        byMonth: z.array(z.looseObject({ month: count("Month since filing."), of: count("People whose record reaches it."), had: count("Of them, those who had noted an update by then.") })).describe("By month since filing."),
        next: z
          .array(
            z.looseObject({
              step: z.string().describe("The next dated step after the update."),
              n: count("Updates it came after."),
              median: z.number().nullable().describe("Middle days from the update to it."),
              in14: share("Share of updates it came within 14 days of").nullable(),
              in30: share("Share of updates it came within 30 days of").nullable(),
            }),
          )
          .describe("What came next, most common first."),
        stages: z.array(z.looseObject({ stage: z.string().describe("The newest step dated on or before the update."), updates: count("Updates.") })).describe("The stage each update came in."),
        before: z
          .looseObject({ people: count("People approved long enough after filing to have every span."), days: count("Days in a span."), updates: z.array(z.number().int()).describe("Updates in each span, oldest first; the last ends the day before the approval.") })
          .nullable()
          .describe("Updates before an approval."),
        after: z
          .looseObject({ days: count("The window in days."), of: count("Updates that can be followed that long."), share: share("Share an approval came after") })
          .nullable()
          .describe("The other direction: how many updates an approval came after."),
      })
      .nullable()
      .describe("The group's figures, or null under the floor."),
    inWords: z.array(z.string()).describe("The group's main figures as sentences, each with its people and day."),
    why: z.string().nullable().describe("Why there's no figure, or null."),
    questions: z.array(z.looseObject({ q: z.string().describe("A question people ask."), a: z.string().describe("Its answer, with the count and day.") })).optional().describe("With no filter: the number questions, each answered in words."),
  })
  .describe("How often USCIS account updates come and what came next, counted from updates people shared. Not a forecast for any case.");

export const ImmigrationProgramsSchema = z
  .looseObject({
    programs: z
      .array(
        z.looseObject({
          program: z.string().describe("The program's name in addresses."),
          name: z.string().describe("Its name."),
          url: z.string().describe("Its page on PERM Tracker."),
          answer: z.string().describe("Where it stands, in a sentence."),
          asOf: z.string().nullable().describe("The day that was read, as YYYY-MM-DD."),
          ceiling: z.number().optional().describe("Refugee admissions: the ceiling for the fiscal year."),
          years: z.array(z.looseObject({ fiscalYear: count("Fiscal year."), ceiling: z.number().nullable().describe("The year's ceiling."), admitted: count("Refugees admitted."), months: z.array(z.looseObject({ month: z.string().describe("YYYY-MM."), admitted: count("Admitted that month.") })).optional().describe("Month by month, for the two newest years.") })).nullable().optional().describe("Refugee admissions by fiscal year."),
          programs: z.array(z.looseObject({ name: z.string().describe("The parole program."), who: z.string().describe("Who it's for."), newRequests: z.string().describe("New requests."), alreadyParoled: z.string().describe("People already paroled.") })).optional().describe("Parole programs one by one."),
          questions: z.array(z.looseObject({ q: z.string().describe("Question."), a: z.string().describe("Answer, with its source's day.") })).optional().describe("The page's questions."),
          sources: z.array(z.looseObject({ label: z.string().describe("Source."), href: z.string().describe("Its address.") })).optional().describe("The official pages."),
        }),
      )
      .describe("The one asked for in full, or the three in short."),
  })
  .describe("Where the diversity visa, refugee admissions and humanitarian parole programs stand, each with the day it was read.");
