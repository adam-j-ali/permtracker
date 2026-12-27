/**
 * The steps to change H-1B employers ("an H-1B transfer"), each from USCIS's page, DOL's rule or the I-129's own
 * instructions, with the day it was read. The page draws them (components/tools/H1bTransferChecklist.tsx).
 */
import { FEE_SCHEDULE as S, GRACE_PERIOD_DAYS } from "@/lib/perm";

export const H1B_TRANSFER_READ = "2026-12-25";
/** The day the grace period, portability and green card case rules were read. */
export const H1B_TRANSFER_CASE_READ = "2026-12-26";
export const H1B_TRANSFER_ID = "h1b-transfer";

const H1B_PAGE = "https://www.uscis.gov/working-in-the-united-states/h-1b-specialty-occupations";
const INSTRUCTIONS = "https://www.uscis.gov/sites/default/files/document/forms/i-129instr.pdf";
export const cfr20 = (section: string, p: string) => ({
  label: `20 CFR ${section}${p}`,
  href: `https://www.ecfr.gov/current/title-20/chapter-V/part-655/subpart-H/section-${section}#p-${section}${p}`,
});
const PORTABILITY = {
  label: "8 CFR 214.2(h)(2)(i)(H)",
  href: "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-214/subpart-A/section-214.2#p-214.2(h)(2)(i)(H)",
};

export const ecfr = (label: string, title: number, path: string, section: string, p: string) => ({
  label,
  href: `https://www.ecfr.gov/current/title-${title}/chapter-${path}/section-${section}${p ? `#p-${section}${p}` : ""}`,
});
const GRACE = ecfr("8 CFR 214.1(l)(2)", 8, "I/subchapter-B/part-214/subpart-A", "214.1", "(l)(2)");
const INA_214N = {
  label: "INA 214(n), 8 U.S.C. 1184(n)",
  href: "https://www.govinfo.gov/content/pkg/USCODE-2024-title8/html/USCODE-2024-title8-chap12-subchapII-partII-sec1184.htm",
};
const GREEN_CARD_RULES = [
  ecfr("20 CFR 656.30(c)(2)", 20, "V/part-656/subpart-C", "656.30", "(c)(2)"),
  ecfr("8 CFR 204.5(e)", 8, "I/subchapter-B/part-204/subpart-A", "204.5", "(e)"),
  ecfr("8 CFR 205.1(a)(3)(iii)(C)", 8, "I/subchapter-B/part-205", "205.1", "(a)(3)(iii)(C)"),
  ecfr("8 CFR 245.25", 8, "I/subchapter-B/part-245", "245.25", ""),
];

/** Who a cap-exempt employer is (5), when leaving one counts a worker (6), and that nobody is counted twice in six years (7). */
const CAP_LAW = {
  label: "8 U.S.C. 1184(g)(5) to (7)",
  href: "https://www.govinfo.gov/content/pkg/USCODE-2024-title8/html/USCODE-2024-title8-chap12-subchapII-partII-sec1184.htm",
};

export interface TransferStep {
  id: string;
  /** Who does it. */
  who: "you" | "employer";
  title: string;
  text: string;
  sources: ReadonlyArray<{ label: string; href: string }>;
  /** A page here that goes further. */
  more?: { label: string; href: string };
}

export const H1B_TRANSFER_STEPS: readonly TransferStep[] = [
  {
    id: "timing",
    who: "you",
    title: "Check the day your stay ends",
    text: `The new petition has to reach USCIS before your authorized stay ends, and you can't have worked without permission since you last entered. If your job has already ended, you have up to ${GRACE_PERIOD_DAYS} days, or until your I-94 ends if that's sooner, once in each approved period. You can't work during them unless something else allows it, and DHS can shorten them.`,
    sources: [PORTABILITY, GRACE, { label: "USCIS, H-1B specialty occupations", href: H1B_PAGE }],
  },
  {
    id: "cap",
    who: "you",
    title: "Ask if the lottery applies",
    text: "If you move from a cap-exempt employer, such as a university, to one that isn't exempt, the new petition is subject to the yearly cap. The exception is someone already counted toward the cap in the past six years. A new employer that's subject to the cap has to register you first, typically in March, for a start on or after October 1.",
    sources: [{ label: "USCIS, H-1B specialty occupations", href: H1B_PAGE }, CAP_LAW],
    more: { label: "Cap-exempt employers", href: "/h1b-cap-exempt-employers" },
  },
  {
    id: "leaving",
    who: "you",
    title: "Read what your contract says about leaving",
    text: "Your current employer can't charge you a penalty for leaving before an agreed date. It may ask for liquidated damages, a fair estimate of its loss that the contract set in advance. Your state's law decides which of the two a clause is, and the training fee can never be part of it.",
    sources: [cfr20("655.731", "(c)(10)(i)")],
  },
  {
    id: "papers",
    who: "you",
    title: "Prove you kept your status",
    text: "Your last two pay stubs, your W-2, your I-94, your passport and your I-797 approval notice. The new employer also sends evidence that you're qualified for the job, and a copy of any license or other official permission the job needs in your state.",
    sources: [
      { label: "I-129 instructions (PDF)", href: INSTRUCTIONS },
      { label: "USCIS's checklist for the I-129", href: "https://www.uscis.gov/i-129Checklist" },
    ],
  },
  {
    id: "lca",
    who: "employer",
    title: "Get a labor condition application certified",
    text: "The employer files it with the Department of Labor, no more than six months before the job starts, and states the wage and the place of work. The department usually answers within seven working days. USCIS won't take the petition without it.",
    sources: [cfr20("655.730", "(b)")],
    more: { label: "Look up an LCA", href: "/lca-cases" },
  },
  {
    id: "petition",
    who: "employer",
    title: "File Form I-129 with USCIS",
    text: `It includes the certified application, evidence that the job is a specialty occupation, your contract or its terms, and a request to extend your stay. Premium processing is optional and costs $${S.i907I129.toLocaleString("en-US")}.`,
    sources: [{ label: "USCIS's checklist for the I-129", href: "https://www.uscis.gov/i-129Checklist" }, PORTABILITY],
    more: { label: "Every fee, added up", href: "/uscis-processing-times/i-129#h1b-fees" },
  },
  {
    id: "costs",
    who: "employer",
    title: "Pay the petition's costs",
    text: "The training fee can't be passed on to you in any form. The employer also can't take its attorney fees, or the cost of preparing and filing the application and the petition, out of the wage it's required to pay you.",
    sources: [cfr20("655.731", "(c)(9)"), cfr20("655.731", "(c)(10)(ii)")],
  },
  {
    id: "start",
    who: "you",
    title: "Start once USCIS has it",
    text: "You can start the day USCIS receives a properly filed petition, or on the start date it asks for if that's later. You don't have to wait for the approval. The receipt notice shows the day USCIS received it.",
    sources: [PORTABILITY, INA_214N, { label: "USCIS, H-1B specialty occupations", href: H1B_PAGE }],
    more: { label: "Check the receipt's status", href: "/uscis-case-status" },
  },
  {
    id: "copy",
    who: "employer",
    title: "Give you a copy of the labor condition application",
    text: "You get the certified, signed copy no later than the day you report to work. Check that the wage and the place of work match your offer.",
    sources: [cfr20("655.734", "(a)(3)")],
  },
  {
    id: "green-card",
    who: "you",
    title: "Check what happens to your green card case",
    text: "A PERM is good only for the job, the person and the area it names, so a new employer's job generally needs a new one. An approved I-140 keeps your priority date for a later petition, unless USCIS revokes it for fraud, a labor certification problem or a material error. If your old employer withdraws it 180 days or more after approval, or after your I-485 has been pending 180 days, it stays approved. With an I-485 pending 180 days or more, a new job in the same or a similar occupation can carry your case, if the I-140 is approved, or is still pending then and is approved later.",
    sources: GREEN_CARD_RULES,
    more: { label: "Work out your own dates", href: "/tools/job-change-check#exact-days" },
  },
  {
    id: "decision",
    who: "you",
    title: "Know what a denial means",
    text: "If USCIS denies the petition, your permission to work for the new employer ends with that decision. You can work for your previous employer only if the period approved for that job hasn't run out. If you've moved twice and both petitions are still pending, a denial of the first also stops the second from extending your stay, unless an earlier approved period is still running.",
    sources: [{ label: "USCIS, H-1B specialty occupations", href: H1B_PAGE }, PORTABILITY],
  },
];
