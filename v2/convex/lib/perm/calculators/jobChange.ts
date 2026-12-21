import { longDate } from "../../months";
import { dayFromNumber, dayNumber, daysBetween } from "../../time";
import { GRACE_PERIOD_DAYS, type JobChangeRuleId } from "./jobChangeRules";
import { RETENTION_DAYS, retentionDayFrom } from "./priorityDateRetention";

/**
 * The job change and layoff check: what changing employers, or losing the job, does to each part of an
 * employment-based green card case, from a few answers.
 *
 * Every rule it applies is cited from ./jobChangeRules, and every 180-day day comes from the retention calculator's
 * own clock (retentionDayFrom), so this file holds only which rule applies to which answers. It decides nothing
 * that's a finding: whether a job is "similar", or why USCIS revoked something, is USCIS's call on the evidence, and
 * the words say so.
 */

export type CaseStage = "none" | "pwd" | "perm-filed" | "perm-certified" | "i140-pending" | "i140-approved" | "i140-denied";
export type ClockBand = "under-180" | "180-plus";
export type Answer = "no" | "yes" | "unsure";
export type I485State = "none" | "pending" | "denied";
/** h1b; grace-other: E-1, E-2, E-3, H-1B1, L-1, O-1 or TN; ead-only: a work permit from a pending I-485; other. */
export type WorkStatus = "h1b" | "grace-other" | "ead-only" | "other";
export type LeavingReason = "laid-off" | "choice";
export type NewJob = "same-similar" | "different" | "none-yet";

/** A 180-day clock's start: the exact day when the reader has it, or which side of 180 days it's on. The day wins. */
export interface ClockStart {
  on?: string;
  band?: ClockBand;
}

export interface JobChangeInput {
  /** Today, YYYY-MM-DD, as an Eastern day. */
  today: string;
  stage: CaseStage;
  /** When the I-140 was approved (stage i140-approved). */
  i140Approved?: ClockStart;
  /** Whether the employer has withdrawn the I-140 (stage i140-pending or i140-approved). */
  withdrawn?: Answer;
  /** For an approved I-140 that was withdrawn: whether it had been approved 180 days, or the I-485 pending 180 days, by then. */
  withdrawnLate?: Answer;
  i485: I485State;
  /** When USCIS received the I-485 (i485 pending). */
  i485Filed?: ClockStart;
  status: WorkStatus;
  reason: LeavingReason;
  /** The last paid day of the job, YYYY-MM-DD, when known: the grace period starts the day after. */
  lastDay?: string;
  newJob: NewJob;
}

export type Tone = "good" | "warn" | "bad" | "info";
export type FindingKey = "priority-date" | "i140" | "perm" | "i485" | "status";

export interface Finding {
  key: FindingKey;
  /** The part of the case, as a short heading. */
  title: string;
  tone: Tone;
  headline: string;
  detail: string[];
  rules: JobChangeRuleId[];
}

export interface NextStep {
  text: string;
  href?: string;
  linkText?: string;
}

export interface KeyDate {
  key: "i140-safe" | "i485-portable" | "grace-ends";
  label: string;
  on: string;
}

export interface JobChangeResult {
  findings: Finding[];
  steps: NextStep[];
  dates: KeyDate[];
}

/** A real calendar day, YYYY-MM-DD; February 30 and an empty field aren't. */
const isDay = (s: string | undefined): s is string => !!s && Number.isFinite(dayNumber(s));

interface Clock {
  /** True once 180 days have run, false before, null when the reader didn't say. */
  runs: boolean | null;
  /** The day it runs, when the start day is known. */
  from: string | null;
}

function clockOf(start: ClockStart | undefined, today: string): Clock {
  const on = start?.on;
  if (isDay(on)) return { runs: daysBetween(on, today) >= RETENTION_DAYS, from: retentionDayFrom(on) };
  if (start?.band) return { runs: start.band === "180-plus", from: null };
  return { runs: null, from: null };
}

const USCIS_SUPP_J = "https://www.uscis.gov/i-485supj";
const USCIS_AFTER_JOB = "https://www.uscis.gov/working-in-the-united-states/information-for-employers-and-employees/options-for-nonimmigrant-workers-following-termination-of-employment";

export function checkJobChange(input: JobChangeInput): JobChangeResult {
  const { today, stage, reason, newJob } = input;
  const approved = stage === "i140-approved";
  const pending140 = stage === "i140-pending";
  const denied140 = stage === "i140-denied";
  const hasI140 = approved || pending140 || denied140;
  const beforeI140 = !hasI140;
  const withdrawn = (approved || pending140) && input.withdrawn === "yes";

  // An I-485 needs an I-140 to rest on, so an answer about one before any I-140 is set aside.
  const i485: I485State = hasI140 ? input.i485 : "none";
  const i485Pending = i485 === "pending";
  const c140 = approved ? clockOf(input.i140Approved, today) : { runs: null, from: null };
  const c485 = i485Pending ? clockOf(input.i485Filed, today) : { runs: null, from: null };
  const i485Ran = c485.runs === true;

  // 205.1(a)(3)(iii)(C): a withdrawal revokes an approved I-140 only if it came before both clocks ran.
  const revoked = approved && withdrawn && input.withdrawnLate === "no";
  const revokedUnknown = approved && withdrawn && input.withdrawnLate !== "yes" && input.withdrawnLate !== "no";
  const safeNow = approved && !withdrawn && (c140.runs === true || i485Ran);
  // Whether the I-140 can carry an I-485 to a new job: approved and standing, or pending and approvable later.
  const basis: "valid" | "maybe" | "none" = denied140 || revoked
    ? "none"
    : revokedUnknown
      ? "maybe"
      : pending140 && withdrawn
        ? (i485Ran ? "maybe" : "none")
        : hasI140
          ? "valid"
          : "none";
  const canPort = i485Pending && i485Ran && basis !== "none" && newJob !== "different";

  const status: WorkStatus = input.status === "ead-only" && !i485Pending ? "other" : input.status;
  const graceEnds = (status === "h1b" || status === "grace-other") && isDay(input.lastDay)
    ? dayFromNumber(dayNumber(input.lastDay) + GRACE_PERIOD_DAYS)
    : null;

  const dates: KeyDate[] = [];
  if (approved && !withdrawn && c140.from) dates.push({ key: "i140-safe", label: "A withdrawal can't revoke the I-140 from", on: c140.from });
  if (i485Pending && c485.from) dates.push({ key: "i485-portable", label: "The I-485 can move to a new job from", on: c485.from });
  if (graceEnds) dates.push({ key: "grace-ends", label: "The 60 days end, at the latest, on", on: graceEnds });

  const findings: Finding[] = [
    priorityDate(),
    i140(),
    perm(),
    i485Finding(),
    statusFinding(),
  ];

  return { findings, steps: nextSteps(), dates };

  function priorityDate(): Finding {
    const base = { key: "priority-date" as const, title: "Your priority date" };
    if (stage === "none") {
      return { ...base, tone: "info", headline: "Nothing filed yet, so there's no date to lose", detail: [
        "A priority date starts with a PERM. You keep it once an I-140 on that PERM gets approved.",
      ], rules: ["priority-date-kept"] };
    }
    if (beforeI140) {
      return { ...base, tone: "warn", headline: "It isn't yours to keep yet", detail: [
        stage === "pwd"
          ? "Your priority date will be the day DOL receives your PERM."
          : "The day DOL received your PERM will be your priority date.",
        "It carries to a new employer only once an I-140 on that PERM is approved.",
      ], rules: ["priority-date-kept"] };
    }
    if (denied140) {
      return { ...base, tone: "bad", headline: "A denied I-140 sets no priority date", detail: [
        "An earlier approved I-140, if you have one, still keeps its own date.",
      ], rules: ["denied-no-date", "priority-date-kept"] };
    }
    if (pending140) {
      if (withdrawn && i485Ran) {
        return { ...base, tone: "warn", headline: "It can still count", detail: [
          "Your I-485 has been pending 180 days or more.",
          "So USCIS can still approve the I-140 if it was approvable, and its date would be yours.",
        ], rules: ["supplement-j", "uscis-portability-manual", "priority-date-kept"] };
      }
      if (withdrawn) {
        return { ...base, tone: "bad", headline: "This I-140 won't give you a date", detail: [
          "A withdrawn petition is never approved, and only an approved one gives a date you keep.",
        ], rules: ["priority-date-kept", "uscis-portability-manual"] };
      }
      return { ...base, tone: "warn", headline: "It's yours to keep once the I-140 is approved", detail: [
        "An approved I-140 gives its date to any later EB-1, EB-2 or EB-3 petition.",
        "If it's withdrawn or denied first, it sets no date.",
      ], rules: ["priority-date-kept", "denied-no-date"] };
    }
    return { ...base, tone: "good", headline: "Your priority date stays yours", detail: [
      "An approved I-140 gives its date to any later EB-1, EB-2 or EB-3 petition, with this employer or a new one.",
      "You'd lose it only if USCIS revoked the approval for fraud, a willful misrepresentation, a revoked or invalidated labor certification, or a material error.",
      ...(withdrawn ? ["An employer's withdrawal isn't one of those reasons."] : []),
    ], rules: ["priority-date-kept"] };
  }

  function i140(): Finding {
    const base = { key: "i140" as const, title: "Your I-140" };
    if (beforeI140) {
      return { ...base, tone: "info", headline: "No I-140 yet, so there's nothing to withdraw", detail: [
        "A new employer files its own I-140 after its own PERM.",
      ], rules: ["perm-job"] };
    }
    if (denied140) {
      return { ...base, tone: "bad", headline: "A denied I-140 can't back a green card or a move", detail: [
        "Moving an I-485 needs an I-140 that's approved, or pending and approved later.",
      ], rules: ["supplement-j", "denied-no-date"] };
    }
    if (pending140) {
      if (withdrawn) {
        return i485Ran
          ? { ...base, tone: "warn", headline: "Withdrawn, but it may still count", detail: [
              "With your I-485 pending 180 days or more, USCIS can still approve it if it was approvable.",
              "Then it can back a job in the same or a similar occupation.",
            ], rules: ["uscis-portability-manual", "supplement-j"] }
          : { ...base, tone: "bad", headline: "Withdrawn before approval, so it won't be approved", detail: [
              "USCIS acknowledges a withdrawal of a pending I-140 instead of deciding it.",
              ...(i485Pending ? ["It also denies an I-485 filed on it."] : []),
            ], rules: ["uscis-portability-manual"] };
      }
      return i485Ran
        ? { ...base, tone: "good", headline: "It can still back a move", detail: [
            "Your I-485 has been pending 180 days or more.",
            "If the I-140 is approved, it can back a new job in the same or a similar occupation.",
          ], rules: ["supplement-j", "portability"] }
        : { ...base, tone: "warn", headline: "The employer can still withdraw it", detail: [
            "A pending I-140 the employer withdraws is never approved.",
            ...(i485Pending ? ["USCIS then denies the I-485 filed on it."] : []),
          ], rules: ["uscis-portability-manual"] };
    }
    // Approved.
    if (withdrawn) {
      if (input.withdrawnLate === "yes") {
        return { ...base, tone: "good", headline: "Withdrawn, and still approved", detail: [
          "It came 180 days or more after approval, or with your I-485 pending 180 days, so the approval stands.",
          "The withdrawal still ended this employer's job offer.",
          "A green card on it now needs a new petition, unless your I-485 can move to a new job.",
        ], rules: ["withdrawal-180"] };
      }
      if (input.withdrawnLate === "no") {
        return { ...base, tone: "bad", headline: "The withdrawal revoked it", detail: [
          "It came within 180 days of approval, before your I-485 had been pending 180 days.",
          "The I-140 can't back a green card or a move now.",
          "Your priority date still stays yours.",
        ], rules: ["withdrawal-180", "priority-date-kept"] };
      }
      return { ...base, tone: "warn", headline: "It depends on when it was withdrawn", detail: [
        "Withdrawn 180 days or more after approval, or with your I-485 pending 180 days, it stays approved.",
        "Withdrawn earlier than both, it's revoked.",
        "Your priority date stays yours either way.",
      ], rules: ["withdrawal-180", "priority-date-kept"] };
    }
    if (safeNow) {
      return { ...base, tone: "good", headline: "It stays approved even if it's withdrawn now", detail: [
        c140.runs === true
          ? "It's been approved 180 days or more."
          : "Your I-485 has been pending 180 days or more.",
        "So a withdrawal, or the business closing, no longer revokes it.",
        "A withdrawal would still end this employer's job offer.",
      ], rules: ["withdrawal-180", "closure-180"] };
    }
    if (c140.runs === false) {
      return { ...base, tone: "warn", headline: "A withdrawal now would revoke it", detail: [
        c140.from
          ? `Until ${longDate(c140.from)}, a withdrawal or the business closing revokes the approval.`
          : "Until it's been approved 180 days, a withdrawal or the business closing revokes the approval.",
        "From then on, it stays approved.",
        "Your priority date stays yours either way.",
      ], rules: ["withdrawal-180", "closure-180", "priority-date-kept"] };
    }
    return { ...base, tone: "info", headline: "The line is 180 days after approval", detail: [
      "Before then, a withdrawal or the business closing revokes the approval.",
      "From then on, it stays approved, and your priority date stays yours either way.",
    ], rules: ["withdrawal-180", "closure-180", "priority-date-kept"] };
  }

  function perm(): Finding {
    const base = { key: "perm" as const, title: "Your PERM and wage request" };
    if (stage === "none") {
      return { ...base, tone: "info", headline: "Nothing filed, so nothing stays behind", detail: [
        "A new employer that sponsors you starts with its own wage request and PERM.",
      ], rules: ["pwd-employer", "perm-job"] };
    }
    if (canPort) {
      return { ...base, tone: "good", headline: "They stay behind your I-140, so you won't need a new PERM", detail: [
        "Moving your I-485 keeps the I-140 and the PERM under it valid for the new job.",
      ], rules: ["portability", "uscis-portability-manual"] };
    }
    // The reviewed wording (Dec 16 2026): leaving for a while is fine; cutting ties for good before the I-140 is filed and
    // approved loses the PERM, since only the employer that filed it can file the I-140 on it.
    const beforeI140 = stage === "perm-filed" || stage === "perm-certified" || stage === "i140-pending";
    return { ...base, tone: "warn", headline: "They stay with this employer and this job", detail: [
      ...(beforeI140
        ? ["Only the employer that filed your PERM can use it to file the I-140, so cutting ties with them for good before your I-140 is filed and approved means losing your PERM."]
        : []),
      "A PERM is valid only for its job, the worker it names and its area.",
      "The employer asks DOL for the wage request, so that stays too.",
      "A new employer starts its own wage request and PERM.",
    ], rules: ["perm-job", "pwd-employer"] };
  }

  function i485Finding(): Finding {
    const base = { key: "i485" as const, title: "Your I-485 and moving it (AC21)" };
    if (beforeI140) {
      return { ...base, tone: "info", headline: "Not filed yet, so there's nothing to move", detail: [
        "Moving an I-485 to a new job needs one pending 180 days, on an I-140.",
        "Until then, a new employer starts again with its own PERM.",
      ], rules: ["portability"] };
    }
    if (i485 === "none") {
      return { ...base, tone: "info", headline: "No I-485, so there's nothing to move", detail: [
        "Moving to a new job under AC21 needs an I-485 pending 180 days or more.",
        approved
          ? "A new employer files a new PERM and I-140, and that I-140 can claim your priority date."
          : "A new employer starts its own PERM and I-140.",
      ], rules: approved ? ["portability", "priority-date-kept"] : ["portability"] };
    }
    if (i485 === "denied") {
      return { ...base, tone: "bad", headline: "A denied I-485 can't move", detail: [
        "Moving it needs an application that's still pending.",
        ...(approved ? ["Your priority date from the approved I-140 still stays yours."] : []),
      ], rules: approved ? ["portability", "priority-date-kept"] : ["portability"] };
    }
    // Pending.
    if (basis === "none") {
      return { ...base, tone: "bad", headline: "It can't move on this I-140", detail: [
        "Moving it needs an I-140 that's approved, or pending and approved later, and never revoked.",
        "Without one, the I-485 can't be approved on this case.",
      ], rules: ["supplement-j"] };
    }
    if (basis === "maybe" && revokedUnknown) {
      return { ...base, tone: "warn", headline: "It depends on the withdrawal", detail: [
        "If the withdrawal left the I-140 approved, the I-485 can move once it's been pending 180 days.",
        "If the withdrawal revoked it, the I-485 can't move.",
      ], rules: ["supplement-j", "withdrawal-180"] };
    }
    if (i485Ran) {
      const pendingNote = pending140 ? ["The I-140 still needs approval. USCIS approves it if it was approvable from filing to your I-485's 180th day."] : [];
      if (newJob === "different") {
        return { ...base, tone: "warn", headline: "A different kind of job can't take it", detail: [
          "Moving it covers only a job in the same or a similar occupation.",
          approved
            ? "A different job means a new PERM and I-140, and that I-140 can claim your priority date."
            : "A different job means a new PERM and I-140.",
        ], rules: approved ? ["portability", "supplement-j", "priority-date-kept"] : ["portability", "supplement-j"] };
      }
      if (newJob === "none-yet") {
        return { ...base, tone: "good", headline: "It can move once you have an offer", detail: [
          "It's been pending 180 days or more.",
          "When you get an offer in the same or a similar occupation, send it to USCIS on Form I-485 Supplement J.",
          "It has to be a job you mean to take once the green card is approved.",
          ...pendingNote,
        ], rules: ["portability", "supplement-j"] };
      }
      return { ...base, tone: "good", headline: "Your I-485 can move to the new job", detail: [
        "It's been pending 180 days or more, so the I-140 stays valid for a same or similar job.",
        "You tell USCIS on Form I-485 Supplement J, with the new employer's job offer.",
        "USCIS decides whether the job is similar, comparing job codes, duties, skills, education and pay.",
        ...pendingNote,
      ], rules: ["portability", "supplement-j", "uscis-portability-manual"] };
    }
    const until = c485.from ? `It can move to a same or similar job from ${longDate(c485.from)}.` : null;
    if (c485.runs === false) {
      return { ...base, tone: "warn", headline: until ? until.replace(/\.$/, "") : "It can't move yet", detail: [
        ...(until ? ["That's 180 days after USCIS received it."] : ["It can move to a same or similar job once it's been pending 180 days."]),
        "Before then, only this employer's job offer can carry it.",
        reason === "laid-off"
          ? "It keeps counting while it's pending, so Supplement J can go in from that day if USCIS hasn't decided it first."
          : "If USCIS decides it after that offer has ended, it can deny it.",
      ], rules: ["portability", "supplement-j", "uscis-portability-manual"] };
    }
    return { ...base, tone: "info", headline: "The line is 180 days after USCIS received it", detail: [
      "From then, it can move to a same or similar job on Form I-485 Supplement J.",
      "Before then, only this employer's job offer can carry it.",
    ], rules: ["portability", "supplement-j"] };
  }

  function statusFinding(): Finding {
    const base = { key: "status" as const, title: "Your status and the 60 days" };
    if (status === "ead-only") {
      return { ...base, tone: "good", headline: "The 60-day limit isn't what keeps you here", detail: [
        "Your pending I-485 keeps you in a period of authorized stay, whatever happens to the job.",
        "That lasts while the I-485 is pending.",
      ], rules: ["uscis-after-job-ends"] };
    }
    if (status === "other") {
      return { ...base, tone: "info", headline: "The 60-day grace period isn't for your status", detail: [
        "It covers E-1, E-2, E-3, H-1B, H-1B1, L-1, O-1 and TN workers and their families.",
        "On F-1 OPT, USCIS counts days without a job instead: 90, or 150 with the STEM extension.",
        ...(i485Pending ? ["Your pending I-485 keeps you in a period of authorized stay meanwhile."] : []),
      ], rules: ["grace", "uscis-after-job-ends"] };
    }
    return { ...base, tone: i485Pending ? "good" : "warn", headline: graceEnds
      ? `Your status can last to ${longDate(graceEnds)} at the latest`
      : "You have up to 60 days", detail: [
      "After the job ends, your status can hold for up to 60 days in a row, or until your I-94 ends if that's sooner.",
      "The days start after your last paid day, and USCIS can give fewer.",
      "You can't work in them unless something else allows it, and leaving the country ends them.",
      ...(i485Pending ? ["Your pending I-485 also keeps you in a period of authorized stay, apart from the 60 days."] : []),
      status === "h1b"
        ? "A new H-1B employer: you can start once it files a nonfrivolous H-1B petition for you, or on its start date if later."
        : "In L-1, O-1, TN or E status, a new employer's petition must be approved before you start.",
      "DHS proposed ending the 60 days on September 11, 2026. A proposal changes nothing until a final rule is published.",
    ], rules: status === "h1b"
      ? ["grace", "uscis-after-job-ends", "h1b-portability", "grace-proposal"]
      : ["grace", "uscis-after-job-ends", "grace-proposal"] };
  }

  function nextSteps(): NextStep[] {
    const out: NextStep[] = [];
    if (reason === "choice" && approved && !withdrawn && c140.runs === false && !i485Ran) {
      out.push({ text: c140.from
        ? `If you can, wait to leave until ${longDate(c140.from)}. From then, a withdrawal can't revoke the I-140.`
        : "If you can, wait to leave until the I-140 has been approved 180 days. From then, a withdrawal can't revoke it." });
    }
    if (reason === "choice" && i485Pending && c485.runs === false && basis !== "none" && newJob !== "different") {
      out.push({ text: c485.from
        ? `If you can, change jobs on or after ${longDate(c485.from)}. From then, your I-485 can move with you.`
        : "If you can, change jobs once your I-485 has been pending 180 days. From then, it can move with you." });
    }
    if (reason === "laid-off" && i485Pending && c485.runs === false && basis !== "none" && newJob !== "different") {
      out.push({ text: c485.from
        ? `From ${longDate(c485.from)}, file Form I-485 Supplement J with a same or similar job offer, if USCIS hasn't decided the I-485 first.`
        : "Once your I-485 has been pending 180 days, file Form I-485 Supplement J with a same or similar job offer, if USCIS hasn't decided it first.",
        href: USCIS_SUPP_J, linkText: "USCIS's Supplement J page" });
    }
    if (reason === "laid-off" && approved && !withdrawn && c140.runs !== true && !i485Ran) {
      out.push({ text: "Ask the employer whether it plans to withdraw the I-140, and when." });
    }
    if (canPort) {
      out.push({ text: newJob === "none-yet"
        ? "When you have an offer in the same or a similar occupation, file Form I-485 Supplement J with it."
        : "Get the new employer's job offer and file Form I-485 Supplement J.", href: USCIS_SUPP_J, linkText: "USCIS's Supplement J page" });
    } else if (stage !== "none") {
      out.push({ text: approved && !revokedUnknown
        ? "Ask the new employer to start a new wage request and PERM. Its I-140 can claim your priority date."
        : "Ask the new employer to start a new wage request and PERM.", href: "/perm-queue#wait", linkText: "How long a PERM takes now" });
    }
    if ((status === "h1b" || status === "grace-other") && !i485Pending) {
      const ways = approved
        ? "a new employer's petition, a change of status or a compelling circumstances work permit"
        : "a new employer's petition or a change of status";
      out.push({ text: `Before the 60 days run out, ${ways} can keep you here lawfully.`, href: USCIS_AFTER_JOB, linkText: "USCIS on your options after a job ends" });
    }
    if (status === "other") {
      out.push({ text: "On OPT, count your days without a job.", href: "/tools/cap-gap-calculator", linkText: "Cap-gap and OPT days" });
    }
    out.push({ text: "Have an immigration attorney check your plan before you act on it." });
    return out;
  }
}
