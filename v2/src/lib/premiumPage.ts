/**
 * The premium processing page's rows: each filing 8 CFR 106.4(e) gives a period, with its fee from USCIS's schedule.
 * The days come from the one clock and the fees from the one fee schedule, so neither is typed here. The master search's
 * premium list and /v1/uscis/premium answer from these rows too, so both are read from their own files alone.
 */
import { FEE_SCHEDULE } from "@convex/lib/perm/calculators/greenCardFees";
import { CLOSED_BY_ORDER_LINE, PREMIUM_FROM_PREREQUISITES, premiumBusinessDays, type I140PremiumClass, type PremiumForm } from "@convex/lib/perm/calculators/premiumClock";

import { formatDollars } from "@/lib/format";

export interface PremiumRow {
  key: string;
  form: PremiumForm;
  name: string;
  who: string;
  days: number;
  fee: number;
  /** 106.4(f)(2)(ii): the period waits until USCIS has everything it needs. */
  fromPrerequisites: boolean;
  href: string;
  link: string;
}

export const PREMIUM_GUIDE = "/guides/i140-processing-times-and-premium";

function row(key: string, form: PremiumForm, name: string, who: string, fee: number, cls: I140PremiumClass = "standard"): PremiumRow {
  return {
    key,
    form,
    name,
    who,
    fee,
    days: premiumBusinessDays(form, cls),
    fromPrerequisites: PREMIUM_FROM_PREREQUISITES.has(form) || cls === "e13OrNiw",
    href: `/uscis-processing-times/${form.toLowerCase()}#premium-sample`,
    link: `How fast USCIS acts on a premium ${form}`,
  };
}

export const PREMIUM_ROWS: readonly PremiumRow[] = [
  row("i129", "I-129", "Work visa petition (I-129)", "H-1B, L-1, O, P, Q, E, H-3 and TN.", FEE_SCHEDULE.i907I129),
  row("i129-h2b", "I-129", "H-2B or R-1 petition (I-129)", "Seasonal workers and religious workers. An H-2A petition can't have it.", FEE_SCHEDULE.i907I129H2bR),
  row("i140", "I-140", "Green card petition (I-140)", "EB-1A, EB-1B, and EB-2 or EB-3 with a PERM.", FEE_SCHEDULE.i907I140),
  row("i140-long", "I-140", "EB-1C or NIW petition (I-140)", "Multinational managers, and the national interest waiver.", FEE_SCHEDULE.i907I140, "e13OrNiw"),
  row("i539", "I-539", "Student or exchange status (I-539)", "F-1, F-2, J-1, J-2, M-1 and M-2.", FEE_SCHEDULE.i907I539),
  row("i765", "I-765", "Student work permit (I-765)", "OPT and the STEM OPT extension.", FEE_SCHEDULE.i907I765),
];

const fees = [...new Set(PREMIUM_ROWS.map((r) => r.fee))].sort((a, b) => a - b).map((f) => formatDollars(f));

export const PREMIUM_PAGE_FAQS: readonly { q: string; a: string }[] = [
  {
    q: "How much is premium processing?",
    a: `${fees.slice(0, -1).join(", ")} or ${fees[fees.length - 1]}, by the form, on USCIS's fee schedule of ${FEE_SCHEDULE.edition}. It's on top of the form's own fee.`,
  },
  {
    q: "Does the address I mail it to change how long it takes?",
    a: "No. A lockbox like Elgin or Phoenix only opens the package, takes the fee and issues the receipt number. It then sends the package to the USCIS service center that decides the case, so nothing is mailed twice. What matters is the right address for where the job is, because the count starts the day the package gets there.",
  },
  {
    q: "Does premium processing make an approval more likely?",
    a: "No. It buys an answer by a date. The answer can be an approval, a denial or a request for more evidence.",
  },
  {
    q: "Can I get premium processing for an I-485?",
    a: "No. The regulation lists the I-129, the I-140, and some I-539s and I-765s. The I-485 and the work permit filed with it aren't on it.",
  },
  {
    q: "Is there premium processing for a PERM?",
    a: "No. Premium processing is USCIS's service for its own forms (8 CFR 106.4). A PERM is DOL's, and DOL offers no paid way to a faster answer. Once DOL certifies it, the I-140 that follows can go premium.",
  },
  {
    q: "Do weekends count?",
    a: "No. Only days the federal government is open count, so weekends, federal holidays and days offices close for weather are left out. " + CLOSED_BY_ORDER_LINE,
  },
];
