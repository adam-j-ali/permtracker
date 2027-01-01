/**
 * What comes next, after an alert: the step that follows the one DOL, USCIS or
 * the State Department just recorded, and the page or alert that helps with it.
 *
 * A green card is a chain of filings (the wage request, the PERM, the I-140,
 * the visa bulletin, the I-485), and a subscriber hears from us about one link
 * of it. The email that says that link is done is the one place the next link
 * is worth naming, so the final case alerts, the receipt alerts and the
 * bulletin alerts carry it, and the confirmation pages offer the next alert in
 * the chain.
 *
 * ## Rules every line here follows
 *
 * - **One step, one short sentence, one link.** The step that matters first
 *   comes first. A second sentence is there only when a computed date needs
 *   the caveat that says where the exact date is printed.
 * - **Links go only to pages and alerts that exist.** Each path below is held
 *   to a page under src/app by `alertNextSteps.test.ts`, and every link in
 *   every email by `email-links-exist.test.tsx`.
 * - **A link names its page as the site does.** A link to a page in the site
 *   map starts with that page's one name (src/lib/siteMap.ts), then says what
 *   it does there; the test holds the two equal.
 * - **No date is typed.** The I-140's last day comes from the central
 *   calculator (`calculateETA9089Expiration`, certification + 179, the date
 *   DOL prints), a denial's from `calculateDenialReviewDeadline` (the letter's
 *   date + 30), and the day each counts from is the day DOL's record changed,
 *   so the copy says "about" and points at the date on DOL's own paper.
 * - **A prevailing wage request is not always a PERM step.** `P-100` is a
 *   PERM job's wage; `P-200` to `P-203` are H-1B, H-1B1 and E-3 jobs', whose
 *   next filing is the LCA. Only `P-100` is told about the PERM.
 * - **Nothing here prices the receipt alert.** The owner's
 *   call for the USCIS tracking (Nov 11 2026): no price, never paid or free.
 * - **Nothing here says a case will be approved or when.**
 *
 * @module convex/lib/alertNextSteps
 */

import { isFamilyLine } from "./bulletinLineNames";
import { SITE_URL } from "./links";
import { submittedDay } from "./filingDay";
import { longDate } from "./months";
import { EASTERN_TIMEZONE, easternDay, MS_PER_DAY } from "./time";
import { calculateETA9089Expiration } from "./perm/calculators/eta9089";
import { calculateDenialReviewDeadline } from "./perm/calculators/denialReview";
import { roadAuthUrl } from "./roadNumbers";
import { shareTimelineHref } from "./timelineShareRoads";
import { isMissedAppointment } from "./uscisWatch";
import { statusAnchor } from "../../src/lib/uscis/statusGroups";
import { isPermWageRequest, type FlagProgram } from "../../src/lib/flagCaseNumber";

export interface NextLink {
  /** Absolute https://permtracker.app URL. */
  href: string;
  /** Self-describing link text. */
  text: string;
}

export interface NextStep {
  /** A short label, sentence case: "The I-140". */
  title: string;
  /** One short sentence; two only when a computed date needs its caveat. */
  body: string;
  /** The one page or alert for this step. Its text stands alone: the rating page shows it without the step. */
  link?: NextLink;
  /** Draw `link` as the block's button: the onward alert. One step at most. */
  button?: boolean;
}

export interface NextSteps {
  steps: NextStep[];
  /** Further reading after the steps, each one standing alone. */
  links: NextLink[];
}

export interface NextStepInput {
  program: FlagProgram;
  caseNumber: string;
  /** Canonical status (`canonicalStatus`). */
  status: string;
  isFinal: boolean;
  /** `isProgramApproval(program, status)`. */
  approved: boolean;
  /** This case's PERM filing day on DOL's record, "YYYY-MM-DD". PERM only. */
  priorityDate?: string | null;
  /** The day DOL's record showed the certification, "YYYY-MM-DD". PERM only. */
  certifiedOn?: string | null;
  /** The day DOL's record showed the denial, "YYYY-MM-DD". PERM's DENIED only. */
  deniedOn?: string | null;
  employerName?: string | null;
  jobTitle?: string | null;
  /** A certified PERM's one-tap bulletin alert link for this address (lib/bulletinStartLink.ts); the public form without it. */
  bulletinUrl?: string | null;
  /**
   * Where the steps are read: the email (the default), or a Telegram chat, whose follow of a case ends with DOL's
   * decision and whose news comes as a message, so only the words about how we keep watching differ.
   */
  channel?: "email" | "telegram";
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The paths these emails link to, in one place so the route test can read
 * them. Anchors are part of the contract: `#bulletin-alert` and
 * `#queue-alert` are ids on the forms, `#step-by-step` the RFI page's
 * section.
 */
export const NEXT_PATHS = {
  bulletinAlert: "/visa-bulletin#bulletin-alert",
  queueAlert: "/tools/perm-timeline-calculator#queue-alert",
  certifiedGuide: "/guides/perm-certified-what-next",
  approvedPetitionGuide: "/guides/i140-approved-what-next",
  waitingGuide: "/guides/waiting-on-your-green-card",
  greenCardLine: "/tools/i485-queue-position#people-ahead",
  planner: "/tools/green-card-timeline",
  i140Wait: "/uscis-processing-times/i-140",
  priorityDates: "/tools/i485-queue-position#bulletin",
  familyCutoffs: "/visa-bulletin/family",
  consulates: "/consular-posts",
  uscisTimes: "/uscis-processing-times",
  i129Times: "/uscis-processing-times/i-129",
  uscisLookup: "/uscis-case-status",
  uscisStatuses: "/uscis-case-statuses",
  rfeDeadline: "/tools/rfe-response-deadline",
  workAndTravelGuide: "/guides/ead-and-advance-parole-timelines",
  i485StepsGuide: "/guides/i485-timeline-each-step",
  eadRenewalGuide: "/guides/ead-renewal-no-automatic-extension",
  denialGuide: "/guides/perm-denied-what-happens-next",
  appealGuide: "/guides/perm-appeal-reconsideration-balca",
  rfiSteps: "/perm-rfi-audit#step-by-step",
  nordGuide: "/guides/perm-nord-issued-meaning",
  shareTimeline: shareTimelineHref(),
  deadlineTool: "/tools/perm-deadline-calculator",
  pwdValidity: "/tools/pwd-validity",
  lcaGuide: "/guides/what-an-lca-is",
  pwdGuide: "/guides/track-a-prevailing-wage-request",
  caseLookup: "/perm-case-status",
  processingTimes: "/perm-queue#wait",
  methodology: "/methodology",
} as const;

const at = (path: string) => `${SITE_URL}${path}`;

/**
 * The links more than one email uses, worded once. Each starts with its page's
 * name in the site map (src/lib/siteMap.ts), as `alertNextSteps.test.ts` holds.
 */
export const NEXT_LINKS = {
  i140Wait: {
    href: at(NEXT_PATHS.i140Wait),
    text: "I-140 processing time: how long USCIS takes, and the premium processing clock",
  },
  uscisLookup: {
    href: at(NEXT_PATHS.uscisLookup),
    text: "USCIS case status: look up a receipt number, and get an email when the status changes",
  },
  planner: {
    href: at(NEXT_PATHS.planner),
    text: "Green card timeline and planner: every step dated from your own dates",
  },
  priorityDates: {
    href: at(NEXT_PATHS.priorityDates),
    text: "Your place in the green card line: your date against every bulletin",
  },
  familyCutoffs: {
    href: at(NEXT_PATHS.familyCutoffs),
    text: "Family-sponsored cutoffs: F1 to F4 by country, and how far each moved",
  },
  consulates: {
    href: at(NEXT_PATHS.consulates),
    text: "Consulates: the month each one is scheduling, and the visas issued there",
  },
  rfeDeadline: {
    href: at(NEXT_PATHS.rfeDeadline),
    text: "USCIS RFE response deadline: the day USCIS must receive your answer",
  },
  uscisTimes: {
    href: at(NEXT_PATHS.uscisTimes),
    text: "USCIS processing times: every form, from USCIS's own figures",
  },
} as const satisfies Record<string, NextLink>;

/** What follows a filing at USCIS: the receipt number, and the alert that watches it. */
function receiptSentence(filing: string): string {
  return `Once ${filing} is filed, USCIS sends a receipt number, and our USCIS page emails you when the status changes.`;
}

/**
 * The review stages with a page of their own on the site (`/perm-rfi-audit/<slug>`: every case waiting there, how
 * long, and every case that left with where it went). The site's list is `reviewStages()` in
 * `src/components/rfi/stageMeta.ts`, which Convex can't import; `alertNextSteps.test.ts` holds the two equal.
 */
const STAGE_PAGES: Record<string, string> = {
  "APPLICATION ON HOLD": "application-on-hold",
  "RFI ISSUED": "rfi-issued",
  "NORD ISSUED": "nord-issued",
  "SUPERVISED RECRUITMENT": "supervised-recruitment",
  "PENDING AUDIT RESPONSE": "pending-audit-response",
  "RECONSIDERATION APPEALS": "reconsideration-appeals",
  "BALCA APPEALS": "balca-appeals",
  "REQUEST FOR REVIEW": "request-for-review",
  "DENIED - BALCA DISMISSED": "denied-balca-dismissed",
};

/** The site path of a review stage's page, or null for a status without one. */
export function stagePagePath(status: string): string | null {
  const slug = STAGE_PAGES[status.trim().toUpperCase()];
  return slug ? `/perm-rfi-audit/${slug}` : null;
}

/** The visa bulletin's alert form, with the priority date shown beside it when we know it. */
export function bulletinAlertUrl(priorityDate?: string | null): string {
  const [path, hash] = NEXT_PATHS.bulletinAlert.split("#");
  const q = priorityDate && ISO_DAY.test(priorityDate) ? `?pd=${priorityDate}` : "";
  return `${SITE_URL}${path}${q}#${hash}`;
}

/**
 * A status first seen before this hour, Eastern, was decided the day before:
 * FLAG shows a new status the day DOL decides it and the morning sweep reads
 * it the next morning. Held equal to `SEEN_NEXT_MORNING_BEFORE_HOUR` in
 * src/lib/scorecard/score.ts by alertNextSteps.test.ts.
 */
export const SEEN_NEXT_MORNING_BEFORE_HOUR = 12;

const EASTERN_HOUR = new Intl.DateTimeFormat("en-US", { timeZone: EASTERN_TIMEZONE, hour: "numeric", hourCycle: "h23" });

/**
 * The day DOL acted on a status we first saw at `seenMs`, "YYYY-MM-DD". In
 * the morning that's the day before, so a deadline counted from it can only
 * come out early, never late.
 */
export function dayDolActed(seenMs: number): string {
  const day = easternDay(seenMs);
  if (Number(EASTERN_HOUR.format(seenMs)) >= SEEN_NEXT_MORNING_BEFORE_HOUR) return day;
  return new Date(Date.parse(`${day}T12:00:00Z`) - MS_PER_DAY).toISOString().slice(0, 10);
}

/** The filing day on DOL's record, "YYYY-MM-DD": DOL's own submitted time as an Eastern day (`submittedDay`), else the row's day. */
export function filingDayOnRecord(submitted: string | null | undefined, filingDate: string | null | undefined): string | null {
  const day = submittedDay(submitted);
  if (day) return day;
  return filingDate && ISO_DAY.test(filingDate.slice(0, 10)) ? filingDate.slice(0, 10) : null;
}

/** The I-140's last day for a certification on `certifiedOn`, or null. */
export function i140DueBy(certifiedOn: string | null | undefined): string | null {
  if (!certifiedOn || !ISO_DAY.test(certifiedOn)) return null;
  const due = calculateETA9089Expiration(new Date(`${certifiedOn}T00:00:00Z`));
  return Number.isNaN(due.getTime()) ? null : due.toISOString().slice(0, 10);
}

/** The last day to ask DOL to look again at a denial dated `deniedOn` (the letter's date + 30), or null. */
export function denialReviewDueBy(deniedOn: string | null | undefined): string | null {
  if (!deniedOn || !ISO_DAY.test(deniedOn)) return null;
  const due = calculateDenialReviewDeadline(deniedOn);
  return ISO_DAY.test(due) ? due : null;
}

// A PERM job's prevailing wage request: the rule lives beside the other case-number rules, so the forms read it too.
export { isPermWageRequest };

const LCA_VISA: Record<string, string> = {
  "I-200": "H-1B",
  "I-201": "H-1B1",
  "I-202": "H-1B1",
  "I-203": "E-3",
};

/** The priority date and the bulletin alert for it: a certified PERM's, and an approved I-140's. */
function priorityDateStep(body: string, priorityDate: string | null, alertUrl?: string | null): NextStep {
  return {
    title: "Your priority date",
    body,
    link: { href: alertUrl || bulletinAlertUrl(priorityDate), text: "Email me when the bulletin moves" },
    button: true,
  };
}

/** The last stretch, for anyone whose next wait is the bulletin. */
const REST_OF_THE_WAY: NextStep = {
  title: "The rest of the way",
  body: "Once the bulletin reaches your date, the I-485 or a visa interview abroad comes next.",
  link: NEXT_LINKS.planner,
};

function permCertified(input: NextStepInput): NextSteps {
  const due = i140DueBy(input.certifiedOn);
  const pd = input.priorityDate && ISO_DAY.test(input.priorityDate) ? input.priorityDate : null;
  return {
    steps: [
      {
        title: "The I-140",
        body: due
          ? `The employer files the I-140 with USCIS within 180 days of the certification, so by about ${longDate(due)}. The exact last day is the expiration date DOL printed on the certification.`
          : "The employer files the I-140 with USCIS within 180 days of the certification. The exact last day is the expiration date DOL printed on the certification.",
        link: NEXT_LINKS.i140Wait,
      },
      {
        title: "The receipt number",
        body: receiptSentence("the I-140"),
        link: NEXT_LINKS.uscisLookup,
      },
      priorityDateStep(
        pd
          ? `The priority date is ${longDate(pd)}, the day DOL's record gives for this PERM filing. The visa bulletin decides when that date can be used.`
          : "The priority date is this case's PERM filing date. The visa bulletin decides when that date can be used.",
        pd,
        input.bulletinUrl,
      ),
      REST_OF_THE_WAY,
    ],
    links: [
      { href: at(NEXT_PATHS.certifiedGuide), text: "What happens after a PERM is certified, step by step" },
      { href: at(NEXT_PATHS.greenCardLine), text: "Your place in the green card line: everyone ahead of your priority date" },
      // A certified PERM is an employment road; the form asks the path.
      { href: at(shareTimelineHref({ basis: "employment", route: null })), text: "Add your dates to the green card timelines as your case moves" },
    ],
  };
}

function permDenied(input: NextStepInput, status: string): NextSteps {
  if (status === "DENIED") {
    const due = denialReviewDueBy(input.deniedOn);
    return {
      steps: [
        {
          title: "The employer's options",
          body: due
            ? `The employer can ask DOL to reconsider, or ask DOL's appeals board to review the denial, by about ${longDate(due)}. The exact last day is 30 days from the date on the denial letter.`
            : "The employer can ask DOL to reconsider, or ask DOL's appeals board to review the denial, within 30 days of the date on the denial letter.",
          link: { href: at(NEXT_PATHS.appealGuide), text: "How reconsideration and the appeals board work" },
        },
        // A Telegram chat's follow ends with the decision, so only the email can say it's still watching.
        ...(input.channel === "telegram"
          ? []
          : [
              {
                title: "We're still watching",
                body: "If the employer asks, DOL's record moves to RECONSIDERATION APPEALS or BALCA APPEALS, and we'll email you when that happens.",
                link: {
                  href: at(stagePagePath("RECONSIDERATION APPEALS")!),
                  text: "How long reconsideration is taking, from the cases we've followed",
                },
              },
            ]),
      ],
      links: [{ href: at(NEXT_PATHS.denialGuide), text: "What a denial means, and the options after one" }],
    };
  }
  // The Board's decision (DENIED - BALCA AFFIRMED, DENIED - BALCA DISMISSED).
  return {
    steps: [
      {
        title: "The end of DOL's review",
        body: "The appeals board's decision is the last step at DOL, and the guide covers what can follow, filing again included.",
        link: { href: at(NEXT_PATHS.denialGuide), text: "What a denial means, and the options after one" },
      },
    ],
    links: [],
  };
}

function pwdIssued(input: NextStepInput): NextSteps {
  if (!isPermWageRequest(input.caseNumber)) {
    return {
      steps: [
        {
          title: "The LCA",
          body: "This wage is for an H-1B, H-1B1 or E-3 job, so the next filing is usually the LCA, where the employer can use this wage as the prevailing wage.",
          link: { href: at(NEXT_PATHS.lcaGuide), text: "What an LCA is, and how to look one up" },
        },
      ],
      links: [],
    };
  }
  const tell = input.channel === "telegram" ? "we'll send the case number here" : "we'll email you the case number";
  const who =
    input.employerName && input.jobTitle
      ? `If DOL's record shows a PERM application from ${input.employerName} for ${input.jobTitle}, ${tell}.`
      : `If DOL's record shows a PERM application from the same employer for the same job, ${tell}.`;
  return {
    steps: [
      {
        title: "Recruitment, then the PERM application",
        body: "The employer has to start recruitment, or file the PERM application (the ETA-9089), while this wage is still valid. The PERM's filing date becomes your priority date.",
        link: { href: at(NEXT_PATHS.deadlineTool), text: "PERM deadlines: the recruitment and filing dates from this wage" },
      },
      {
        title: "We'll watch for the PERM",
        body: `${who} DOL's record doesn't name the worker, so we'll say the case may be yours.`,
      },
    ],
    links: [
      { href: at(NEXT_PATHS.pwdValidity), text: "Wage determination validity: the day this wage expires" },
      { href: at(NEXT_PATHS.queueAlert), text: "Once the PERM is filed, an email when DOL's queue reaches the filing month" },
    ],
  };
}

function lcaCertified(caseNumber: string): NextSteps {
  const visa = LCA_VISA[caseNumber.trim().toUpperCase().slice(0, 5)] ?? "H-1B";
  const first: NextStep =
    visa === "H-1B"
      ? {
          title: "The H-1B petition",
          body: `The employer files the petition with USCIS on Form I-129, with this certified LCA. ${receiptSentence("the petition")}`,
          link: NEXT_LINKS.uscisLookup,
        }
      : {
          title: `The ${visa} visa`,
          body: "The certified LCA goes with the visa request: a petition to USCIS on Form I-129, or an application at a U.S. consulate abroad.",
        };
  return {
    steps: [
      first,
      {
        title: "If a green card comes later",
        body: "The first DOL step is a prevailing wage request, and you can watch that one here too, by P- number.",
        link: { href: at(NEXT_PATHS.pwdGuide), text: "If a green card follows: watching the wage request" },
      },
    ],
    // The rating page shows these links without the steps above them, so each says what it's for on its own.
    links:
      visa === "H-1B"
        ? [{ href: at(NEXT_PATHS.i129Times), text: "How long USCIS takes with an H-1B petition (Form I-129)" }]
        : [NEXT_LINKS.uscisLookup],
  };
}

/**
 * The next step after a final status, or null when there is nothing honest to
 * add (a withdrawal, an expiry, a seasonal filing, any status still pending).
 */
export function nextStepsFor(input: NextStepInput): NextSteps | null {
  if (!input.isFinal) return null;
  const status = input.status.trim().toUpperCase();
  if (input.program === "perm") {
    if (status === "CERTIFIED") return permCertified(input);
    if (status.startsWith("DENIED")) return permDenied(input, status);
    return null;
  }
  if (input.program === "pwd" && input.approved) return pwdIssued(input);
  if (input.program === "lca" && status === "CERTIFIED") return lcaCertified(input.caseNumber);
  return null;
}

/**
 * The steps as an email prints them. Its road strip draws what's after them, so "The rest of the way" is only its
 * link to the planner, and a case's own timeline form takes the place of the general one.
 */
export function stepsForEmail(next: NextSteps | null, timelineUrl: string | null = null): NextSteps | null {
  if (!next) return null;
  const share = `${SITE_URL}${NEXT_PATHS.shareTimeline.split(/[?#]/)[0]}`;
  const steps = next.steps.filter((s) => s !== REST_OF_THE_WAY);
  const links = timelineUrl
    ? next.links.map((l) => (l.href.startsWith(share) ? { href: timelineUrl, text: "Add your dates to this case as they come, so others can see how long each step takes" } : l))
    : next.links;
  return { steps, links: steps.length < next.steps.length ? [NEXT_LINKS.planner, ...links] : links };
}

/**
 * The one next step on a case or a receipt still waiting: the person's own road, which holds it and what follows it.
 * Null once it's decided (its own next steps say what to do), on bad news, and for a number no green card road holds.
 */
export function roadBox(number: string, is: { isFinal: boolean; bad: boolean }): { title: string; body: string; href: string; button: string } | null {
  const href = is.isFinal || is.bad ? null : roadAuthUrl("/signup", number);
  if (!href) return null;
  return { title: "See what comes after this", body: "Your own road shows the likely decision date and every step that follows.", href, button: "See my road" };
}

/** The road's next step for a receipt alert: null beside another button, after bad news, and when only a date is new. */
export function receiptsBox(
  items: readonly { receipt: string; tone: "good" | "bad" | "neutral"; isFinal: boolean; newDate?: unknown }[],
  next: NextSteps | null,
): ReturnType<typeof roadBox> {
  const changed = items.filter((i) => !i.newDate);
  if (next?.steps.some((s) => s.button) || changed.some((i) => i.tone === "bad") || changed.every((i) => i.isFinal)) return null;
  const [first] = items;
  if (first && items.length === 1) return roadBox(first.receipt, { isFinal: false, bad: false });
  // Every receipt this address follows shows in an account opened with it (caseReceipts.mine's followed).
  return {
    title: "See them all on one road",
    body: "An account with this address shows every receipt you follow, when each is likely decided and every step that follows.",
    href: `${SITE_URL}/signup?side=waiting`,
    button: "See my road",
  };
}

/** The road's box as the plain text prints it. */
export const boxText = (box: ReturnType<typeof roadBox>): string[] => (box ? [`${box.title}. ${box.body}`, `${box.button}: ${box.href}`, ""] : []);

/** Every link a block carries, in its order: each step's, then the further reading. */
export function allLinks(next: NextSteps | null): NextLink[] {
  if (!next) return [];
  return [...next.steps.flatMap((s) => (s.link ? [s.link] : [])), ...next.links];
}

/**
 * The same steps for the owner of a saved case: the bulletin alert is the
 * case's own switch on its Green card tab (convex/caseBulletinAlert.ts), which
 * reads the line from the case's category and chargeability, never the public
 * form.
 */
export function forSavedCase(next: NextSteps | null, caseUrl: string): NextSteps | null {
  if (!next) return null;
  const bulletinForm = `${SITE_URL}${NEXT_PATHS.bulletinAlert.split("#")[0]}`;
  return {
    ...next,
    steps: next.steps.map((s) =>
      s.link && s.link.href.startsWith(bulletinForm)
        ? { ...s, link: { href: `${caseUrl}?tab=greenCard`, text: "Turn on this case's bulletin alert" } }
        : s,
    ),
  };
}

/**
 * The "Also on PERM Tracker" links, after the employer's own page (which the
 * template adds when it shows the employer's record). DOL's PERM queue is
 * named only to someone still waiting in it: a decided case, an LCA or a
 * seasonal filing has nothing to read there.
 */
export function alsoLinksFor(input: Pick<NextStepInput, "program" | "status" | "isFinal">): NextLink[] {
  const status = input.status.trim().toUpperCase();
  const out: NextLink[] = [];
  const stagePage = input.program === "perm" ? stagePagePath(status) : null;
  if (stagePage) {
    out.push({ href: at(stagePage), text: "How long cases wait at this status, and where the ones that left went" });
  }
  if (input.program === "perm" && status === "RFI ISSUED") {
    out.push({ href: at(NEXT_PATHS.rfiSteps), text: "What happens after an RFI, step by step, from the ones we've followed" });
  }
  if (input.program === "perm" && status === "NORD ISSUED") {
    out.push({ href: at(NEXT_PATHS.nordGuide), text: "What a NORD means, and the 30 days the employer has to appeal" });
  }
  if (!input.isFinal && input.program === "perm" && status !== "NORD ISSUED") {
    out.push({ href: at(NEXT_PATHS.processingTimes), text: "The filing month DOL's queue has reached" });
  }
  if (!input.isFinal && input.program === "pwd") {
    out.push({ href: at(NEXT_PATHS.processingTimes), text: "The month DOL's wage-request queue has reached" });
  }
  // A decided case's email carries no figures to source.
  if (!input.isFinal) out.push({ href: at(NEXT_PATHS.methodology), text: "Where every figure in this email comes from" });
  return out;
}

/** The plain-text part's lines for a next-steps block: each step, then its link. */
export function nextStepsText(next: NextSteps | null): string[] {
  if (!next) return [];
  return [
    "What comes next:",
    ...next.steps.flatMap((s) => [`  ${s.title}. ${s.body}`, ...(s.link ? [`  ${s.link.text}: ${s.link.href}`] : [])]),
    ...next.links.map((l) => `  ${l.text}: ${l.href}`),
    "",
  ];
}

// ============================================================================
// After a USCIS receipt moves, and after the bulletin moves
// ============================================================================

/**
 * The forms with a processing-time page of their own (`/uscis-processing-times/<form lowercased>`). The site's list
 * is `FORM_PAGES` in src/lib/uscisForms.ts, which Convex can't import; `alertNextSteps.test.ts` holds the two equal.
 */
export const USCIS_FORMS_WITH_PAGES: readonly string[] = [
  "I-140",
  "I-485",
  "I-765",
  "I-131",
  "I-129",
  "I-539",
  "I-130",
  "I-360",
  "I-526",
  "I-824",
  "I-290B",
  "I-751",
  "I-90",
  "I-589",
  "I-129F",
  "N-400",
  "I-821",
  "I-821D",
  "I-829",
  "I-526E",
  "I-601A",
  "I-730",
  "I-914",
  "I-918",
  "N-565",
  "N-336",
  "N-648",
  "N-600",
  "I-102",
  "I-600",
  "I-800",
  "I-817",
  "I-929",
  "I-956",
  "I-956F",
  "G-325A",
  "I-129CW",
  "I-212",
  "I-407",
  "I-600A",
  "I-601",
  "I-612",
  "I-192",
  "I-765V",
  "I-800A",
  "N-600K",
];

/** The form a USCIS receipt is for, as its page names it ("I-485", "G-325A", "I-129CW"), or null. */
export function formOf(form: string | null): string | null {
  const m = /^\s*([GIN])-?(\d+[A-Z]{0,2})\b/i.exec(form ?? "");
  return m ? `${m[1]!.toUpperCase()}-${m[2]!.toUpperCase()}` : null;
}

/** What a receipt alert knows about one receipt: the form, and the tone and finality its status group gives. */
export interface ReceiptMove {
  form: string | null;
  /** The status it moved to, for the few whose step isn't their group's. */
  toStatus?: string;
  tone: "good" | "bad" | "neutral";
  isFinal: boolean;
}

/** Forms whose approval is a card or document USCIS mails: the green card, the work permit, the travel document, a
 * replacement green card, the citizenship certificate. */
const CARD_FORMS: readonly string[] = ["I-485", "I-765", "I-131", "I-90", "N-600"];

/** Whether USCIS is waiting on the person: bad news that isn't final is a request for evidence or a notice of intent. */
const needsAnswer = (r: ReceiptMove): boolean => (r.tone === "bad" && !r.isFinal) || isMissedAppointment(r.toStatus);

function receiptSteps(r: ReceiptMove): NextStep[] {
  const form = formOf(r.form);
  if (isMissedAppointment(r.toStatus)) {
    return [
      {
        title: "Ask for a new appointment within 10 days",
        body: "USCIS counts 10 calendar days from the missed date and asks for proof of why. After that USCIS can dismiss the case or send the case to immigration court.",
        link: { href: at(`${NEXT_PATHS.uscisStatuses}#${statusAnchor(r.toStatus!)}`), text: "What to do after a missed appointment" },
      },
    ];
  }
  if (needsAnswer(r)) {
    return [
      {
        title: "The answer to USCIS",
        body: "USCIS's notice gives the day the answer must arrive.",
        link: NEXT_LINKS.rfeDeadline,
      },
    ];
  }
  if (r.tone === "good" && r.isFinal && form === "I-140") {
    return [
      priorityDateStep("The visa bulletin decides when the I-140's priority date can be used.", null),
      {
        title: "What to do now",
        body: "When the I-485 can go in, what the approval already gives, and what can undo the approval.",
        link: { href: at(NEXT_PATHS.approvedPetitionGuide), text: "I-140 approved: what happens next" },
      },
    ];
  }
  // An approval whose card or document comes in the mail (Nov 26 2026: an approved I-485 used to end with nothing):
  // the card's own statuses, and for a green card, what happens to the papers filed with it and the timeline.
  if (r.tone === "good" && r.isFinal && form && CARD_FORMS.includes(form)) {
    const mail: NextStep = {
      title: form === "I-485" ? "Your green card in the mail" : "Your card or document in the mail",
      body: "USCIS mails the card to the address on the case. This receipt stays watched, so you'll hear about the mailing and the delivery.",
      link: { href: at(NEXT_PATHS.uscisStatuses), text: "What each USCIS status means, the card's too" },
    };
    if (form !== "I-485") return [mail];
    return [
      mail,
      {
        title: "Your work permit and travel document",
        body: "One still pending when the green card is approved is often closed, because the card takes over.",
      },
      {
        title: "Your timeline",
        body: "Your dates help people at your office see how long each step takes. Sharing is anonymous and takes a minute.",
        // An approved I-485 adjusted status in the US; the receipt doesn't say its basis, so the form asks it.
        link: { href: at(shareTimelineHref({ basis: null, route: "adjustment" })), text: "Add your dates to the green card timelines" },
        button: true,
      },
    ];
  }
  if (r.isFinal) return [];
  return [waitStep(form), ...(WHILE_IT_WAITS[form || ""] || [])];
}

/** How long the form takes: its own processing-time page, or the index for a form without one. */
function waitStep(form: string | null): NextStep {
  if (form === "I-140") {
    return { title: "How long the I-140 takes", body: "USCIS publishes figures too, and premium processing runs on a clock of its own.", link: NEXT_LINKS.i140Wait };
  }
  // USCIS posts no processing time for these: their pages have what's waiting and completed instead.
  if (form === "I-589" || form === "N-648" || form === "I-192") {
    return {
      title: `How many ${form}s are waiting`,
      body: "USCIS posts no processing time for this form. USCIS does publish how many are waiting and how many are completed.",
      link: { href: at(`${NEXT_PATHS.uscisTimes}/${form.toLowerCase()}`), text: `The ${form}, in USCIS's own figures` },
    };
  }
  if (form && USCIS_FORMS_WITH_PAGES.includes(form)) {
    return {
      title: `How long the ${form} takes`,
      // Some forms' pages carry only the time USCIS posts (no quarterly row of their own), so no "quarter by quarter".
      body: "USCIS publishes how long a decision takes.",
      link: { href: at(`${NEXT_PATHS.uscisTimes}/${form.toLowerCase()}`), text: `${form} processing time: USCIS's own figures` },
    };
  }
  return { title: "How long this form takes", body: "USCIS publishes how long each form takes to decide.", link: NEXT_LINKS.uscisTimes };
}

/**
 * What the wait itself means, for the forms where it changes what a person may do: someone past PERM is told about
 * the step they're on, never sent back to it. Travel while an I-485 waits ends the application unless there's a travel
 * document or, under 8 CFR 245.2(a)(4)(ii)(C), H-1B or L-1 status (an H-4 or L-2 family member's too); a work permit
 * renewal filed since October 30, 2025 no longer extends the old card (8 CFR 274a.13, final October 14, 2026).
 */
const WHILE_IT_WAITS: Readonly<Record<string, readonly NextStep[]>> = {
  "I-485": [
    {
      title: "Work and travel while the I-485 waits",
      body: "Leaving the US without the travel document can end the application, though H-1B and L-1 status carries an exception.",
      link: { href: at(NEXT_PATHS.workAndTravelGuide), text: "The work permit and travel document while an I-485 waits" },
    },
    {
      title: "The steps still ahead",
      body: "Biometrics, the work permit, a move to a field office and the interview each take their own time.",
      link: { href: at(NEXT_PATHS.i485StepsGuide), text: "I-485 timeline: how long each step takes now" },
    },
  ],
  "I-765": [
    {
      title: "If this is a renewal",
      body: "A renewal filed since October 30, 2025 doesn't extend the old card during the wait.",
      link: { href: at(NEXT_PATHS.eadRenewalGuide), text: "EAD renewals no longer extend automatically: who is affected" },
    },
  ],
};

/**
 * What comes next after one or more receipts moved, or null when nothing honest follows (a denial, a withdrawal, an
 * approval of anything but an I-140). Several receipts share one block: the one USCIS is waiting on comes first, a
 * receipt that only waits says nothing beside one that was decided or needs an answer, and no step is named twice.
 */
export function receiptNextSteps(moves: readonly ReceiptMove[]): NextSteps | null {
  const news = moves.filter((m) => m.isFinal || needsAnswer(m));
  const told = news.length > 0 ? [...news.filter(needsAnswer), ...news.filter((m) => !needsAnswer(m))] : moves;
  const steps: NextStep[] = [];
  for (const s of told.flatMap(receiptSteps)) {
    if (!steps.some((t) => t.title === s.title)) steps.push(s);
  }
  return steps.length > 0 ? { steps, links: [] } : null;
}

/**
 * After a bulletin moved: read your own date against it, then what follows once it's reached. A reader whose date the
 * email already called current (`isCurrent`) gets only what follows.
 */
export function bulletinNextSteps(category?: string, isCurrent = false): NextSteps {
  const { steps, links } = allBulletinSteps(category);
  return { steps: isCurrent ? steps.slice(1) : steps, links };
}

function allBulletinSteps(category?: string): NextSteps {
  if (category && isFamilyLine(category)) {
    return {
      steps: [
        {
          title: "Your own date",
          body: "Your priority date is the day USCIS received the I-130. Read that date against the new cutoff, and against how far each family line has moved.",
          link: NEXT_LINKS.familyCutoffs,
        },
        {
          title: "The rest of the way",
          body: "Once the bulletin reaches your date, a visa interview abroad comes next, or the I-485 if you're in the United States.",
          link: NEXT_LINKS.consulates,
        },
      ],
      links: [],
    };
  }
  return {
    steps: [
      {
        title: "Your own date",
        body: "Read your priority date against the new cutoff, and against every bulletin since October 2014.",
        link: NEXT_LINKS.priorityDates,
      },
      REST_OF_THE_WAY,
    ],
    links: [],
  };
}

// ============================================================================
// The confirmation pages: the next alert in the chain
// ============================================================================

export interface ConfirmOffer {
  href: string;
  /** The link text. */
  label: string;
  /** One sentence under it. */
  detail: string;
}

const QUEUE_OFFER: ConfirmOffer = {
  href: at(NEXT_PATHS.queueAlert),
  label: "An email when DOL's queue reaches a filing month",
  detail: "One email, the day DOL's analyst-review queue gets to the month a PERM was filed.",
};

const CASE_OFFER: ConfirmOffer = {
  href: at(NEXT_PATHS.caseLookup),
  label: "Alerts on the case itself, by case number",
  detail: "Look the case up, then choose Email me changes. You'll hear about every move DOL records.",
};

const BULLETIN_OFFER: ConfirmOffer = {
  href: `${SITE_URL}${NEXT_PATHS.bulletinAlert}`,
  label: "After the PERM is certified, an email when the visa bulletin moves",
  detail: "When a new bulletin changes the cutoff for your category and country, and not otherwise.",
};

const RECEIPT_OFFER: ConfirmOffer = {
  href: at(NEXT_PATHS.uscisLookup),
  label: "After the I-140 is filed, an email when USCIS changes the status",
  detail: "Type the receipt number on the USCIS case status page, then add your email under the answer.",
};

/**
 * What a confirmation page offers next. Links only: turning anything on still
 * goes through its own form and its own confirmation email.
 */
export function confirmOffers(
  kind: "case" | "queue" | "bulletin" | "employer" | "uscis" | "block" | "month" | "posted" | "policy",
  caseNumbers: readonly string[] = [],
  programOf?: (caseNumber: string) => FlagProgram,
): ConfirmOffer[] {
  if (kind === "queue") return [CASE_OFFER, BULLETIN_OFFER];
  if (kind === "employer") return [CASE_OFFER];
  // A bulletin line is watched after the PERM: its receipts are the I-140's and the I-485's.
  if (kind === "bulletin") return [{ ...RECEIPT_OFFER, label: "An email when USCIS changes the status of your I-140 or I-485" }];
  // A receipt is watched after the PERM too: what's left is the bulletin reaching the priority date.
  if (kind === "uscis") return [{ ...BULLETIN_OFFER, label: "An email when the visa bulletin moves for your category and country" }];
  // A block is followed by someone whose case is already at USCIS: their own receipt is next, never the PERM.
  if (kind === "block") return [{ ...RECEIPT_OFFER, label: "An email when USCIS changes the status of your own case" }];
  // A filing month is followed while the receipt notice is lost or hasn't come: the receipt is next, once it does.
  if (kind === "month") return [{ ...RECEIPT_OFFER, label: "Once your receipt notice comes, an email when USCIS changes your case" }];
  // A posted time is followed by someone with a case at USCIS, or about to file one: their own receipt is next.
  if (kind === "posted") return [{ ...RECEIPT_OFFER, label: "An email when USCIS changes the status of your own case" }];
  // Policy changes are followed with or without a case: watching one is the next thing on offer.
  if (kind === "policy") return [CASE_OFFER];
  const programs = new Set(caseNumbers.map((n) => (programOf ? programOf(n) : "perm")));
  const offers: ConfirmOffer[] = [];
  if (programs.has("perm")) offers.push(QUEUE_OFFER, RECEIPT_OFFER);
  if (caseNumbers.some(isPermWageRequest)) {
    offers.push({
      ...QUEUE_OFFER,
      label: "Once the PERM is filed, an email when DOL's queue reaches the filing month",
    });
  }
  // One link per destination, whichever program asked for it first.
  return offers.filter((o, i) => offers.findIndex((p) => p.href === o.href) === i);
}
