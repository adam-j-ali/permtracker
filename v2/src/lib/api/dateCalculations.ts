/**
 * The date calculators as one read: /v1/dates/{calculation} and the assistant's calculate_date tool. Each calculation
 * calls the same rule its page at /tools calls (convex/lib/perm and the plain modules beside it), with the page's own
 * citations, so an answer here and the calculator can't disagree. Worked out from the dates sent and never stored.
 */
import {
  calculateCapGap,
  calculateCspa,
  CSPA_FINAL_ACTION_POLICY_FROM,
  calculatePWDExpiration,
  calculateRFIDueDate,
  greenCardRenewalWindow,
  i751FilingWindow,
  n400EarliestFiling,
  n400FirstFilingDay,
  n400RefileDay,
  overlappingTrips,
  n400TripsCheck,
  type Trip,
  RFE_MAX_RESPONSE_DAYS,
  rfeResponseDeadline,
  type BulletinMonth,
  type CountryKey,
} from "@convex/lib/perm";
import { isValidISODate } from "@convex/lib/perm/dates";
import { easternDay } from "@convex/lib/time";
import { annualFeeDue, FEE_PENALTIES_ON_HOLD } from "@/lib/asylumClock";
import { categoriesIn, LINE_COUNTRIES } from "@/lib/bulletinLineHistory";
import {
  ANNUAL_ASYLUM_FEE_RULES,
  CAP_GAP_NOTES,
  CAP_GAP_RULES,
  DEADLINE_NOTICE,
  GREEN_CARD_RENEWAL_RULES,
  I751_RULES,
  N400_RULES,
  N400_TRIP_RULES,
  PERM_FILING_RULES,
  PWD_VALIDITY_RULES,
  RFI_RULES,
  USCIS_RFE_RULES,
} from "@/lib/calculatorRules";
import { SITE_URL } from "@/lib/constants/site";
import { cspaDateWarnings, cspaVerdict, long } from "@/lib/cspaWords";
import { EAD_CATEGORIES, eadExtension, eadVerdictText } from "@/lib/eadExtension";
import { permDeadlines } from "@/lib/permDeadlines";
import { softFail } from "@/lib/softRead";

import type { ReadResult } from "./reads";

/** What a calculation may be sent, by name. Dates are YYYY-MM-DD. */
export type DateAsk = (name: string) => string;

export interface DatedDay {
  label: string;
  date: string;
  detail: string | null;
}

interface Worked {
  dates: DatedDay[];
  summary: string | null;
  warnings: string[];
  /** The visa bulletin the answer read, for a calculation that reads them. */
  bulletin?: { usedMonth: string | null; readThrough: string | null };
  /** The rules of this answer, when the rule it applies names them itself. */
  rules?: string[];
}

/** Every visa bulletin held, both sets, oldest first: what the CSPA age is read from. */
export interface Bulletins {
  employment: readonly BulletinMonth[];
  family: readonly BulletinMonth[];
}

/** What cspa_age reads. A birth date is among them, so /v1 takes them in a POST's body and never in an address. */
export const CSPA_FIELDS = ["birthDate", "category", "country", "priorityDate", "petitionFiled", "petitionApproved", "childFiled", "chart"] as const;

interface Calculation {
  /** The page that calculates it. */
  path: string;
  rules: string[];
  source: string;
  /** The names this calculation reads; anything else packed into `values` is refused. */
  takes: readonly string[];
  work: (ask: Asked, today: string, bulletins: Bulletins | null) => Worked;
}

const FAILED = "Those dates couldn't be worked out.";

/** What a caller's words couldn't give the calculation, said back to them. */
class Unreadable extends Error {}

/** The caller's values, checked as each calculation asks for them. */
interface Asked {
  text: DateAsk;
  day: (name: string, what: string) => string;
  maybeDay: (name: string, what: string) => string | undefined;
}

const asked = (get: DateAsk): Asked => {
  const text: DateAsk = (name) => get(name).trim();
  const maybeDay = (name: string, what: string) => {
    const value = text(name);
    if (!value) return undefined;
    if (!isValidISODate(value)) throw new Unreadable(`${name}, ${what}, must be a real day as YYYY-MM-DD.`);
    return value;
  };
  return {
    text,
    maybeDay,
    day: (name, what) => {
      const value = maybeDay(name, what);
      if (!value) throw new Unreadable(`Send ${name}, ${what}, as YYYY-MM-DD.`);
      return value;
    },
  };
};

const on = (label: string, date: string, detail: string | null = null): DatedDay => ({ label, date, detail });

/** Whether a calculation reads the visa bulletin archive, so the caller reads it first. */
export const needsBulletins = (calculation: string) => calculation === "cspa_age";

/** The most trips one call reads, and the characters they take at "2024-01-05:2024-03-01," each. */
const MAX_TRIPS = 100;
export const TRIPS_MAX_LENGTH = MAX_TRIPS * 22;
/** The filing days the trip count answers: from this one to this many years after today. */
const EARLIEST_FILING_DAY = "1950-01-01";
const FILING_YEARS_AHEAD = 10;

/** "2024-01-05:2024-03-01,2025-02-01:2025-02-20": each trip's day left and day back. */
function readTrips(sent: string): Trip[] {
  const tooMany = `Send at most ${MAX_TRIPS} trips: those inside the years before you file are the ones that count.`;
  if (sent.length > TRIPS_MAX_LENGTH) throw new Unreadable(tooMany);
  const trips = sent
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => {
      const [left = "", returned = "", extra] = t.split(":");
      if (extra !== undefined || !isValidISODate(left) || !isValidISODate(returned) || returned < left) {
        throw new Unreadable("Send trips as day left:day back, comma-separated, each YYYY-MM-DD with the return not before the departure.");
      }
      return { left, returned };
    });
  if (trips.length > MAX_TRIPS) throw new Unreadable(tooMany);
  if (overlappingTrips(trips)) throw new Unreadable("Two of those trips overlap. Check the dates.");
  return trips;
}

/** A value that's a real day or the one word that says there's none; anything else is refused, naming it. */
function dayOr(a: Asked, name: string, what: string, none: string): string | null {
  const value = a.text(name);
  if (value.toLowerCase() === none) return null;
  if (!value) throw new Unreadable(`Send ${name}: ${what}, as YYYY-MM-DD, or ${none}.`);
  return a.day(name, what);
}

export const DATE_CALCULATIONS = {
  perm_filing: {
    path: "/tools/perm-deadline-calculator",
    rules: PERM_FILING_RULES,
    source: "Worked out from the dates sent, by 20 CFR 656.10, 656.17 and 656.40",
    takes: ["determined", "firstStep", "lastStep", "noSundayPaper"],
    work: (a) => {
      const pwdDate = a.day("determined", "the day DOL issued the wage determination");
      const firstRecruitment = a.maybeDay("firstStep", "the first recruitment step") ?? "";
      const lastRecruitment = a.maybeDay("lastStep", "the last day of the required recruitment steps") ?? "";
      const paper = a.text("noSundayPaper");
      if (paper && paper !== "yes" && paper !== "no") throw new Unreadable("Send noSundayPaper: yes when the area has no Sunday newspaper, or leave it out.");
      const r = permDeadlines({ pwdDate, firstRecruitment, lastRecruitment, noSundayPaper: paper === "yes" });
      // The days are already checked, so no answer here is a fault of ours.
      if (!r) throw new Error("permDeadlines gave no answer for real days");
      const missing = !lastRecruitment ? "lastStep" : !firstRecruitment ? "firstStep" : null;
      return {
        dates: r.rows.map((row) => on(row.label, row.date, row.detail)),
        summary: null,
        warnings: [
          ...r.warnings,
          ...(missing ? [`Send ${missing} to get the first day the application can be filed.`] : []),
          ...(r.shutdownRecruitmentEnd
            ? [`This recruitment ended during the 2025 government shutdown (${long(r.shutdownRecruitmentEnd)}), which DOL treated differently. The calculator's page explains it.`]
            : []),
        ],
      };
    },
  },
  pwd_validity: {
    path: "/tools/pwd-validity",
    rules: PWD_VALIDITY_RULES,
    source: "Worked out from the date sent, by 20 CFR 656.40(c) and DOL's wage-year rule",
    takes: ["determined"],
    work: (a) => ({
      dates: [on("Wage determination expires", calculatePWDExpiration(a.day("determined", "the day DOL issued it")))],
      summary: null,
      warnings: [],
    }),
  },
  perm_audit: {
    path: "/tools/rfi-deadline",
    rules: RFI_RULES,
    source: "Worked out from the date sent, by 20 CFR 656.20",
    takes: ["letterDate"],
    work: (a) => ({
      dates: [
        on(
          "Answer due",
          calculateRFIDueDate(a.day("letterDate", "the date on the audit letter or request, not the day it arrived")),
          "30 days. A day printed on the letter replaces this one.",
        ),
      ],
      summary: null,
      warnings: [],
    }),
  },
  uscis_rfe: {
    path: "/tools/rfe-response-deadline",
    rules: USCIS_RFE_RULES,
    source: "Worked out from the notice's date, by 8 CFR 103.2(b)(8) and 103.8(b)",
    takes: ["noticeDate", "responseDays", "mailed"],
    work: (a) => {
      const noticeDate = a.day("noticeDate", "the date on the notice");
      const days = Number(a.text("responseDays"));
      if (!Number.isInteger(days) || days < 1 || days > RFE_MAX_RESPONSE_DAYS) {
        throw new Unreadable(`Send responseDays, the days the notice gives, from 1 to ${RFE_MAX_RESPONSE_DAYS}.`);
      }
      const mailed = a.text("mailed");
      if (mailed !== "yes" && mailed !== "no") throw new Unreadable("Send mailed: yes if USCIS mailed the notice, no if it posted it to the online account.");
      const r = rfeResponseDeadline({ noticeDate, responseDays: days, mailed: mailed === "yes" });
      return {
        dates: [on("Response must arrive by", r.due, r.movedBecause ? `Counted to ${long(r.counted)}, which was ${r.movedBecause}, so it moves to the next business day.` : null)],
        summary: null,
        warnings: ["The date printed on the notice is the one USCIS holds the answer to."],
      };
    },
  },
  cap_gap: {
    path: "/tools/cap-gap-calculator",
    rules: CAP_GAP_RULES,
    source: "Worked out from the dates sent, by 8 CFR 214.2(f)(5)(vi)",
    takes: ["requestedStart", "filed", "optEnds", "approvedStart"],
    work: (a) => {
      const r = calculateCapGap({
        requestedStart: a.day("requestedStart", "the H-1B start date the petition asks for"),
        filed: a.day("filed", "the day the petition was filed"),
        optEnds: a.day("optEnds", "the last day of the OPT work authorization"),
        approvedStart: a.maybeDay("approvedStart", "the approved petition's start date"),
      });
      if (!r.gap) return { dates: [], summary: CAP_GAP_NOTES.noGap, warnings: [] };
      const what = r.optValidAtFiling ? "Status and OPT work authorization" : "Status";
      return {
        dates: [on(`${what} extended until`, r.until, r.byApproval ? "The approved petition's start date, which comes before April 1." : "April 1, or the approved start date if that's earlier.")],
        summary: null,
        warnings: [...(!r.optValidAtFiling ? [CAP_GAP_NOTES.optEnded] : []), CAP_GAP_NOTES.ends],
      };
    },
  },
  i751_window: {
    path: "/tools/i751-filing-window",
    rules: I751_RULES,
    source: "Worked out from the card's date, by 8 CFR 216.4(a)",
    takes: ["cardExpires"],
    work: (a, today) => {
      const r = i751FilingWindow({ cardExpires: a.day("cardExpires", "the date on the conditional green card"), today });
      return {
        dates: [on("First day to file the I-751", r.opens), on("Last day to file", r.lastDay), on("Card expires", r.expires)],
        summary: r.stage === "early" ? "The window hasn't opened yet." : r.stage === "open" ? "The window is open." : "The window has passed.",
        warnings: [],
      };
    },
  },
  green_card_renewal: {
    path: "/tools/green-card-renewal",
    rules: GREEN_CARD_RENEWAL_RULES,
    source: "Worked out from the card's date, by 8 CFR 264.5",
    takes: ["cardExpires"],
    work: (a, today) => {
      const r = greenCardRenewalWindow({ cardExpires: a.day("cardExpires", "the date on the green card"), today });
      return {
        dates: [on("First day to file the I-90", r.opens), on("Card expires", r.expires)],
        summary: r.stage === "early" ? "It's too early to renew." : r.stage === "open" ? "You can file now." : "The card has expired. You can still file.",
        warnings: [],
      };
    },
  },
  citizenship_early_filing: {
    path: "/tools/n400-early-filing",
    rules: N400_RULES,
    source: "Worked out from the dates sent, by INA 334(a) and 8 CFR 334.2(b)",
    takes: ["residentSince", "basis", "marriedOn", "spouseCitizenSince"],
    work: (a) => {
      const basis = a.text("basis");
      if (basis !== "five_years" && basis !== "married_three_years") {
        throw new Unreadable("Send basis: five_years, or married_three_years for the three-year rule through a U.S. citizen spouse.");
      }
      const married = basis === "married_three_years";
      const r = n400EarliestFiling({
        residentSince: a.day("residentSince", "the Resident since date on the green card"),
        path: married ? "three" : "five",
        marriedOn: married ? a.day("marriedOn", "the wedding day") : undefined,
        spouseCitizenSince: married ? a.maybeDay("spouseCitizenSince", "the day the spouse became a citizen, if after the wedding") : undefined,
      });
      return {
        dates: [
          on("Earliest day to file the N-400", r.earliest, r.setByMarriage ? "The marriage's three years set this day." : "90 days before the residence is complete."),
          on("Continuous residence complete", r.residenceComplete),
          ...(r.marriageComplete ? [on("Three years married to a citizen complete", r.marriageComplete)] : []),
        ],
        summary: null,
        warnings: r.leapDay ? ["A February 29 anniversary fell in a year without one and was counted on March 1."] : [],
      };
    },
  },
  citizenship_trips: {
    path: "/tools/n400-physical-presence",
    rules: N400_TRIP_RULES,
    source: "Worked out from the dates sent, by INA 316(a) and 319(a) and the USCIS Policy Manual, Volume 12",
    takes: ["filingOn", "basis", "trips"],
    work: (a, today) => {
      const basis = a.text("basis");
      if (basis !== "five_years" && basis !== "married_three_years") {
        throw new Unreadable("Send basis: five_years, or married_three_years for the three-year rule through a U.S. citizen spouse.");
      }
      const path = basis === "married_three_years" ? "three" : "five";
      const filingOn = a.day("filingOn", "the day you'll file the N-400");
      const latest = `${Number(today.slice(0, 4)) + FILING_YEARS_AHEAD}${today.slice(4)}`;
      if (filingOn < EARLIEST_FILING_DAY || filingOn > latest) {
        throw new Unreadable(`Send filingOn, the day you'll file, between ${long(EARLIEST_FILING_DAY)} and ${long(latest)}.`);
      }
      const trips = readTrips(a.text("trips"));
      if (trips.some((t) => t.returned > filingOn)) {
        throw new Unreadable("Send only trips you'll be back from by filingOn, or a later filingOn.");
      }
      const r = n400TripsCheck({ path, filingOn, trips });
      const broken = r.trips.filter((t) => t.verdict === "breaks");
      const presumed = r.trips.filter((t) => t.verdict === "presumed");
      const clear = r.presenceMet && !broken.length;
      return {
        dates: [
          on("The period starts", r.periodStart, `${r.presentDays} days in the US of the ${r.needDays} needed; ${r.daysAbroad} days abroad.`),
          ...(clear && !presumed.length ? [] : [on("First day your trips allow, with no more of them", n400FirstFilingDay({ path, from: filingOn, trips, unpresumed: true }))]),
          ...broken.map((t) => on("First day to file again after a break", n400RefileDay(path, t), `The trip from ${long(t.left)} to ${long(t.returned)} breaks continuous residence.`)),
        ],
        summary: broken.length
          ? "A trip of a year or more breaks your residence."
          : !r.presenceMet
            ? "Not enough days in the US yet."
            : presumed.length
              ? "Enough days, and a long trip to explain."
              : "Enough days, and no trip over 180 days.",
        warnings: presumed.map((t) => `The trip from ${long(t.left)} to ${long(t.returned)} is over 180 days, so USCIS presumes it broke your residence unless you show it didn't.`),
      };
    },
  },
  work_permit_extension: {
    path: "/tools/ead-extension",
    rules: [],
    source: "Worked out from the dates sent, by 8 CFR 274a.13(d) and (e)",
    takes: ["cardExpires", "category", "renewalReceived", "sameCategory", "i94Until"],
    work: (a) => {
      const cardExpires = a.day("cardExpires", "the Card Expires date on the work permit");
      const category = a.text("category").toUpperCase().replace(/[^A-Z0-9]/g, "");
      const code = category.replace(/^([A-Z])0*(\d+)$/, (_, letter: string, n: string) => letter + n.padStart(2, "0"));
      if (!code) throw new Unreadable("Send category, the code on the renewal receipt, like C09.");
      const same = a.text("sameCategory") || "yes";
      if (same !== "yes" && same !== "no") throw new Unreadable("Send sameCategory as yes or no.");
      const v = eadExtension({
        cardExpires,
        renewalReceived: a.maybeDay("renewalReceived", "the Received Date on the renewal receipt") ?? null,
        category: code,
        sameCategory: same === "yes",
        i94Until: a.maybeDay("i94Until", "the I-94's end date") ?? null,
      });
      const words = eadVerdictText(v, cardExpires);
      return {
        dates: v.kind === "extended" ? [on("Work permit extended through", v.through)] : [on("Card expires", cardExpires)],
        summary: `${words.head}. ${words.body}`,
        warnings: EAD_CATEGORIES.some((c) => c.code === code) ? [] : [`${code} isn't a category on the list the extension covered.`],
      };
    },
  },
  cspa_age: {
    path: "/tools/cspa-age-calculator",
    rules: [],
    source: "Worked out from the dates sent and the State Department's visa bulletins, by INA 203(h) and the USCIS Policy Manual",
    takes: CSPA_FIELDS,
    work: (a, today, bulletins) => {
      // The sandbox and any caller without the archive: nothing is assumed about the line.
      if (!bulletins) throw new Unreadable("The CSPA age reads the visa bulletin archive, which this key can't reach.");
      const birth = a.day("birthDate", "the child's date of birth");
      const category = a.text("category").toUpperCase();
      const lines = [
        { set: bulletins.employment, categories: categoriesIn(bulletins.employment) },
        { set: bulletins.family, categories: categoriesIn(bulletins.family) },
      ];
      const held = lines.find((l) => l.categories.includes(category));
      if (!held) throw new Unreadable(`Send category, the line the green card is in: ${lines.flatMap((l) => l.categories).join(", ")}.`);
      const country = a.text("country").toLowerCase() as CountryKey;
      if (!LINE_COUNTRIES.includes(country)) throw new Unreadable(`Send country, the one the line is charged to: ${LINE_COUNTRIES.join(", ")} (worldwide is all other countries).`);
      const priorityDate = a.day("priorityDate", "the priority date on the petition notice");
      const petitionFiled = a.day("petitionFiled", "the receipt date of the petition the green card rests on (the parent's I-140, or the I-130)");
      const approved = dayOr(a, "petitionApproved", "that petition's approval date", "pending");
      if (approved && approved < petitionFiled) throw new Unreadable("The approval date is before the receipt date. Check both.");
      // With the petition still pending, whether the child has filed changes nothing.
      const sought = approved ? dayOr(a, "childFiled", "the day the child filed the I-485 or DS-260 or paid the visa fee", "no") : null;
      let chart = a.text("chart");
      if (sought && sought < CSPA_FINAL_ACTION_POLICY_FROM) {
        if (chart !== "finalAction" && chart !== "datesForFiling") {
          throw new Unreadable(`The child filed before ${long(CSPA_FINAL_ACTION_POLICY_FROM)}, so send chart, the one USCIS named for filing that month: finalAction or datesForFiling.`);
        }
      } else chart = "finalAction";
      const r = calculateCspa({
        birthDate: birth,
        petitionFiled,
        ...(approved ? { petitionApproved: approved } : {}),
        priorityDate,
        category,
        country,
        bulletins: held.set,
        ...(sought ? { soughtToAcquire: sought } : {}),
        chart: chart as "finalAction" | "datesForFiling",
        today,
      });
      const verdict = cspaVerdict(r, priorityDate, sought);
      const w = r.counted;
      const qualifiesBy = r.lastQualifyingDay ?? r.lastQualifyingDayIfApprovedToday;
      return {
        dates: [
          on("Child turns 21", r.turns21),
          ...(w ? [on("Visa counted as available", w.availableFrom)] : qualifiesBy ? [on("A visa must be available by", qualifiesBy, "For the CSPA age to be under 21.")] : []),
          ...(r.status === "open" && w?.underTwentyOne ? [on("Child must file by", w.seekBy)] : []),
        ],
        summary: `${verdict.head}. ${verdict.body}`,
        warnings: [...cspaDateWarnings({ birth, filed: petitionFiled, pd: priorityDate, sought, today }), ...r.caveats],
        bulletin: { usedMonth: w ? w.availableFrom.slice(0, 7) : null, readThrough: r.newestBulletin },
        rules: r.citations,
      };
    },
  },
  annual_asylum_fee: {
    path: "/tools/annual-asylum-fee",
    rules: ANNUAL_ASYLUM_FEE_RULES,
    source: "Worked out from the filing day, by H.R. 1 and USCIS's notice at 91 FR 62540",
    takes: ["filed"],
    work: (a, today) => {
      const filed = a.day("filed", "the day USCIS received the Form I-589");
      if (filed > today) throw new Unreadable("The filing date is after today.");
      return {
        dates: [on("Next annual fee falls due", annualFeeDue(filed, today), "USCIS sends a notice. Immigration courts set their own day in a written order.")],
        summary: null,
        warnings: [FEE_PENALTIES_ON_HOLD],
      };
    },
  },
} as const satisfies Record<string, Calculation>;

export type DateCalculationName = keyof typeof DATE_CALCULATIONS;
export const DATE_CALCULATION_NAMES = Object.keys(DATE_CALCULATIONS) as DateCalculationName[];

const bad = (message: string): ReadResult<never> => ({ ok: false, status: 400, code: "bad_request", message });

export function calculateDates(calculation: string, get: DateAsk, today = easternDay(), bulletins: Bulletins | null = null): ReadResult<Record<string, unknown>> {
  if (!Object.hasOwn(DATE_CALCULATIONS, calculation)) return bad(`calculation is one of: ${DATE_CALCULATION_NAMES.join(", ")}.`);
  const c: Calculation = DATE_CALCULATIONS[calculation as DateCalculationName];
  // One parameter may carry them all, which is how the assistant's tool sends them.
  const packed = new URLSearchParams(get("values"));
  const unknown = [...packed.keys()].filter((name) => !c.takes.includes(name));
  if (unknown.length) return bad(`${calculation} doesn't take ${unknown.join(", ")}. It takes: ${c.takes.join(", ")}.`);
  let worked: Worked;
  try {
    worked = c.work(asked((name) => get(name) || packed.get(name) || ""), today, bulletins);
  } catch (err) {
    if (err instanceof Unreadable) return bad(err.message);
    // Anything else is a fault: recorded by its calculation and kind alone, since its own words could hold a date sent.
    const fault = new Error(`${calculation}: ${err instanceof Error ? err.name : typeof err}`);
    return softFail("api.calculateDates", { ok: false as const, status: 503 as const, code: "unavailable", message: FAILED })(fault);
  }
  return {
    ok: true,
    data: { calculation, today, rules: c.rules, ...worked, notice: `${DEADLINE_NOTICE} It isn't legal advice.` },
    meta: { source: c.source, asOf: today, url: `${SITE_URL}${c.path}` },
  };
}
