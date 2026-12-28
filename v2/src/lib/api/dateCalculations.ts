/**
 * The date calculators as one read: /v1/dates/{calculation} and the assistant's calculate_date tool. Each calculation
 * calls the same rule its page at /tools calls (convex/lib/perm and the plain modules beside it), with the page's own
 * citations, so an answer here and the calculator can't disagree. Worked out from the dates sent and never stored.
 */
import { longDate } from "@convex/lib/months";
import {
  calculateCapGap,
  calculatePWDExpiration,
  calculateRFIDueDate,
  greenCardRenewalWindow,
  i751FilingWindow,
  n400EarliestFiling,
  RFE_MAX_RESPONSE_DAYS,
  rfeResponseDeadline,
} from "@convex/lib/perm";
import { isValidISODate } from "@convex/lib/perm/dates";
import { easternDay } from "@convex/lib/time";
import { annualFeeDue, FEE_PENALTIES_ON_HOLD } from "@/lib/asylumClock";
import {
  ANNUAL_ASYLUM_FEE_RULES,
  CAP_GAP_NOTES,
  CAP_GAP_RULES,
  DEADLINE_NOTICE,
  GREEN_CARD_RENEWAL_RULES,
  I751_RULES,
  N400_RULES,
  PERM_FILING_RULES,
  PWD_VALIDITY_RULES,
  RFI_RULES,
  USCIS_RFE_RULES,
} from "@/lib/calculatorRules";
import { SITE_URL } from "@/lib/constants/site";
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
}

interface Calculation {
  /** The page that calculates it. */
  path: string;
  rules: string[];
  source: string;
  /** The names this calculation reads; anything else packed into `values` is refused. */
  takes: readonly string[];
  work: (ask: Asked, today: string) => Worked;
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
const long = (iso: string) => longDate(iso) ?? iso;

export const DATE_CALCULATIONS = {
  perm_filing: {
    path: "/tools/perm-deadline-calculator",
    rules: PERM_FILING_RULES,
    source: "Worked out from the dates sent, by 20 CFR 656.10, 656.17 and 656.40",
    takes: ["determined", "firstStep", "lastStep"],
    work: (a) => {
      const pwdDate = a.day("determined", "the day DOL issued the wage determination");
      const firstRecruitment = a.maybeDay("firstStep", "the first recruitment step") ?? "";
      const lastRecruitment = a.maybeDay("lastStep", "the last recruitment step") ?? "";
      const r = permDeadlines({ pwdDate, firstRecruitment, lastRecruitment });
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

export function calculateDates(calculation: string, get: DateAsk, today = easternDay()): ReadResult<Record<string, unknown>> {
  if (!Object.hasOwn(DATE_CALCULATIONS, calculation)) return bad(`calculation is one of: ${DATE_CALCULATION_NAMES.join(", ")}.`);
  const c: Calculation = DATE_CALCULATIONS[calculation as DateCalculationName];
  // One parameter may carry them all, which is how the assistant's tool sends them.
  const packed = new URLSearchParams(get("values"));
  const unknown = [...packed.keys()].filter((name) => !c.takes.includes(name));
  if (unknown.length) return bad(`${calculation} doesn't take ${unknown.join(", ")}. It takes: ${c.takes.join(", ")}.`);
  let worked: Worked;
  try {
    worked = c.work(asked((name) => get(name) || packed.get(name) || ""), today);
  } catch (err) {
    if (err instanceof Unreadable) return bad(err.message);
    // Anything else is a fault: recorded, and answered without its own words.
    return softFail("api.calculateDates", { ok: false as const, status: 503 as const, code: "unavailable", message: FAILED })(err);
  }
  return {
    ok: true,
    data: { calculation, today, ...worked, rules: c.rules, notice: `${DEADLINE_NOTICE} It isn't legal advice.` },
    meta: { source: c.source, asOf: today, url: `${SITE_URL}${c.path}` },
  };
}
