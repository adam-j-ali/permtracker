/**
 * The emails a follow of open jobs sends, each part built from the same words: an employer's new jobs, a search's new
 * matches, and the last one, when an employer's job list can't be read any more. Drawn by src/emails/FollowNews.tsx.
 */
import type { FollowNewsProps } from "../../src/emails/FollowNews";
import type { FollowScope } from "../../src/lib/employerCaseMoves";
import type { AlertSummary } from "./alertDelivery";
import { formatInt, fullStop, upperFirst } from "./format";
import { NO_SPONSOR_LINE, SAYS_SPONSOR } from "./jobMatch";
import { filterWords, jobPlacesLine, jobsClosing, jobsFollowFooter, jobsLine, newJobs, searchCount, searchFooter, searchWords, type JobFilter, type NewJob } from "./jobsFollow";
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
/** A job's mark and line by what its posting says about sponsorship. */
const SPONSOR_LINE = {
  yes: { tint: "good", body: `${SAYS_SPONSOR.yes}.` },
  no: { tint: "bad", body: `${SAYS_SPONSOR.no}.` },
  unsaid: { tint: "flat", body: undefined },
} as const;

/** "December 19". */
const dayWords = (iso: string): string => (longDate(iso) ?? iso).replace(/, \d{4}$/, "");
/** "Dec 26" with a space no line breaks at. */
const oneLine = (day: string): string => day.replace(" ", "\u00a0");
const openJobsUrl = (pageUrl: string): string => `${pageUrl}#jobs-h`;

interface NewJobs {
  /** The subject and the heading. */
  title: string;
  line: string;
  /** Where all of them are listed, and what that button is called. */
  all: string;
  allLabel: string;
  moreLabel: (rest: number) => string;
  /** The ones named, in the email's order, out of `total`: a search's job says who the employer is, and where that employer's jobs are. */
  jobs: readonly (NewJob & { employer?: { name: string; pageUrl: string } })[];
  total: number;
  closing: string;
  why: string;
  summaryTitle: string;
}

function jobsNews(a: NewJobs & Ends): JobsMail {
  const items = a.jobs.map((j) => {
    // A job open in several places has a posting for each, which the employer's page lists.
    const href = j.places.length === 1 ? j.places[0]!.url : j.employer ? openJobsUrl(j.employer.pageUrl) : a.all;
    return { employer: j.employer?.name, place: jobPlacesLine(j.places), posted: monthDay(j.posted), title: j.title, href, ...SPONSOR_LINE[j.sponsor ?? "unsaid"] };
  });
  const rest = a.total - items.length;
  const small = [...(a.jobs.some((j) => !j.sponsor) ? [NO_SPONSOR_LINE] : []), a.closing];
  const more = a.moreLabel(rest);
  return {
    subject: a.title.slice(0, SUBJECT_MAX),
    mail: {
      preview: `${jobsLine(a.jobs, a.total)}.`,
      title: a.title,
      line: a.line,
      parts: [
        {
          items: items.map(({ employer, place, posted, ...i }) => ({ ...i, over: [employer, place, posted ? `Posted ${oneLine(posted)}` : null].filter(Boolean).join(" · ") })),
          ...(rest > 0 ? { link: { href: a.all, label: more } } : {}),
        },
      ],
      button: { href: a.all, label: a.allLabel },
      small,
      why: a.why,
      stops: [{ href: a.stopUrl, label: STOP }],
      prefsUrl: a.prefsUrl,
    },
    text: [
      `${fullStop(a.title)} ${a.line}`,
      "",
      ...items.flatMap((i) => [
        `${i.title} (${[i.employer, i.place].filter(Boolean).join(", ")}${i.posted ? `, posted ${i.posted}` : ""}).${i.body ? ` ${i.body}` : ""}`,
        i.href,
        "",
      ]),
      ...(rest > 0 ? [`${more}.`, ""] : []),
      small.join(" "),
      "",
      `${a.allLabel}: ${a.all}`,
      "",
      a.why,
      `${STOP}: ${a.stopUrl}`,
      `All your email settings: ${a.prefsUrl}`,
      "",
      "PERM Tracker",
      TEXT_LEGAL_LINE,
    ].join("\n"),
    summary: { title: a.summaryTitle, line: jobsLine(a.jobs, a.total), url: a.all, tone: "neutral" },
  };
}

const sinceLine = (kept: string, since: string): string => `${upperFirst(kept ? `${kept}, new since ${dayWords(since)}` : `new since ${dayWords(since)}`)}.`;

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
  return jobsNews({
    ...a,
    title: `${newJobs(a.total)} at ${a.name}`,
    line: sinceLine(filterWords(a.filter).trim(), a.since),
    all: openJobsUrl(a.pageUrl),
    allLabel: "See all its open jobs",
    moreLabel: (rest) => `And ${formatInt(rest)} more on its page`,
    closing: jobsClosing(a.permRecent),
    why: jobsFollowFooter(a.name, a.scope, a.filter),
    summaryTitle: a.name,
  });
}

export function searchJobsMail(a: {
  /** The finder's page for the search, absolute. */
  searchUrl: string;
  jobs: NewJobs["jobs"];
  total: number;
  since: string;
  scope: FollowScope;
  filter: JobFilter;
} & Ends): JobsMail {
  const words = searchWords(a.filter);
  return jobsNews({
    ...a,
    title: searchCount(a.total, a.filter),
    line: `From employers that have filed PERM, new since ${dayWords(a.since)}.`,
    all: a.searchUrl,
    allLabel: "See these jobs",
    moreLabel: (rest) => `And ${formatInt(rest)} more in your search`,
    closing: jobsClosing(0),
    why: searchFooter(a.scope, a.filter),
    summaryTitle: upperFirst(words.replace(/^new /, "")),
  });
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
    text: [fullStop(`${title}: ${a.name}`), "", `${last} ${ended}`, "", `${go.label}: ${go.href}`, "", why, `All your email settings: ${a.prefsUrl}`, "", "PERM Tracker", TEXT_LEGAL_LINE].join("\n"),
    summary: { title: a.name, line: "We can't read its job list any more, so this follow has ended", url: go.href, tone: "neutral" },
  };
}
