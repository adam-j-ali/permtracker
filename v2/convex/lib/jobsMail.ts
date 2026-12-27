/**
 * The two emails a follow of open jobs sends, each part built from the same words: an employer's new jobs, and the last
 * one, when its job list can't be read any more. Drawn by src/emails/FollowNews.tsx.
 */
import type { FollowNewsProps } from "../../src/emails/FollowNews";
import type { FollowScope } from "../../src/lib/employerCaseMoves";
import type { AlertSummary } from "./alertDelivery";
import { formatInt, upperFirst } from "./format";
import { SAYS_SPONSOR } from "./jobMatch";
import { filterWords, jobPlacesLine, jobsClosing, jobsFollowFooter, jobsLine, newJobs, type JobFilter, type NewJob } from "./jobsFollow";
import { longDate, monthDay } from "./months";
import { TEXT_LEGAL_LINE } from "./textFooter";

export interface JobsMail {
  subject: string;
  mail: FollowNewsProps;
  text: string;
  summary: AlertSummary;
}

interface Ends {
  /** The link that stops this one follow. */
  stopUrl: string;
  prefsUrl: string;
}

const SUBJECT_MAX = 78;
const STOP = "Stop this alert";
const SPONSOR_TINT = { yes: "good", no: "bad", unsaid: "flat" } as const;

/** "December 19". */
const dayWords = (iso: string): string => (longDate(iso) ?? iso).replace(/, \d{4}$/, "");
const openJobsUrl = (pageUrl: string): string => `${pageUrl}#jobs-h`;

export function newJobsMail(a: {
  name: string;
  /** The employer's page, absolute. */
  pageUrl: string;
  /** The ones named, in the email's order, out of `total`. */
  jobs: readonly NewJob[];
  total: number;
  /** The day they're new since. */
  since: string;
  scope: FollowScope;
  filter: JobFilter;
  permRecent: number;
} & Ends): JobsMail {
  const title = `${newJobs(a.total)} at ${a.name}`;
  const kept = filterWords(a.filter).trim();
  const since = `new since ${dayWords(a.since)}`;
  const line = `${upperFirst(kept ? `${kept}, ${since}` : since)}.`;
  const all = openJobsUrl(a.pageUrl);
  const items = a.jobs.map((j) => {
    const says = j.sponsor ?? "unsaid";
    // A job open in several places has a posting for each, which the employer's page lists.
    const href = j.places.length === 1 ? j.places[0]!.url : all;
    return { place: jobPlacesLine(j.places), posted: monthDay(j.posted), title: j.title, href, says: `${SAYS_SPONSOR[says]}.`, tint: SPONSOR_TINT[says] };
  });
  const rest = a.total - items.length;
  const closing = jobsClosing(a.permRecent);
  const more = `And ${formatInt(rest)} more on its page`;
  return {
    subject: title.slice(0, SUBJECT_MAX),
    mail: {
      preview: `${jobsLine(a.jobs, a.total)}.`,
      title,
      line,
      parts: [
        {
          items: items.map((i) => ({ tint: i.tint, over: [i.place, i.posted ? `Posted ${i.posted}` : null].filter(Boolean).join(" · "), title: i.title, href: i.href, body: i.says })),
          ...(rest > 0 ? { link: { href: all, label: more } } : {}),
        },
      ],
      button: { href: all, label: "See all its open jobs" },
      small: [closing],
      why: jobsFollowFooter(a.name, a.scope, a.filter),
      stops: [{ href: a.stopUrl, label: STOP }],
      prefsUrl: a.prefsUrl,
    },
    text: [
      `${title}. ${line}`,
      "",
      ...items.flatMap((i) => [`${i.title} (${i.place}${i.posted ? `, posted ${i.posted}` : ""}). ${i.says}`, i.href, ""]),
      ...(rest > 0 ? [`${more}.`, ""] : []),
      closing,
      "",
      `See all its open jobs: ${all}`,
      "",
      jobsFollowFooter(a.name, a.scope, a.filter),
      `${STOP}: ${a.stopUrl}`,
      `All your email settings: ${a.prefsUrl}`,
      "",
      "PERM Tracker",
      TEXT_LEGAL_LINE,
    ].join("\n"),
    summary: { title: a.name, line: jobsLine(a.jobs, a.total), url: all, tone: "neutral" },
  };
}

export function listLostMail(a: {
  name: string;
  pageUrl: string;
  /** Its own careers page, when we have a link that worked lately. */
  careersUrl: string | null;
  /** The last day its list was read; null when it never was. */
  lastRead: string | null;
} & Ends): JobsMail {
  const title = "We can't read this job list any more";
  const last = a.lastRead ? `We last read the job list at ${a.name} on ${longDate(a.lastRead)}.` : `We can't read the job list at ${a.name}.`;
  const ended = "We'd miss its new jobs, so we've ended this follow, and this is its last email.";
  const go = a.careersUrl ? { href: a.careersUrl, label: "See its careers page" } : { href: a.pageUrl, label: "See this employer" };
  const why = `You followed new jobs at ${a.name} on PERM Tracker. That follow has ended.`;
  return {
    subject: `We can't read the job list at ${a.name} any more`.slice(0, SUBJECT_MAX),
    mail: { preview: `${last} This follow has ended.`, title, line: a.name, tint: "sand", lines: [`${last} ${ended}`], button: go, why, prefsUrl: a.prefsUrl },
    text: [`${title}: ${a.name}.`, "", `${last} ${ended}`, "", `${go.label}: ${go.href}`, "", why, `All your email settings: ${a.prefsUrl}`, "", "PERM Tracker", TEXT_LEGAL_LINE].join("\n"),
    summary: { title: a.name, line: "We can't read its job list any more, so this follow has ended", url: go.href, tone: "neutral" },
  };
}
