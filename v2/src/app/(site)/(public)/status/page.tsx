/**
 * Whether the site and its data are working right now: one verdict, then the server's own report, the newest check of
 * DOL's case record, and every source this site reads with when it was last read.
 *
 * Everything here is read from records the site already keeps, never typed in: the freshness registry the ingests
 * write (data_freshness, the rule in src/lib/sourceStatus.ts that /methodology's table and each page's source line
 * follow), the server's health report (perm_docs['server_health'], judged by the off-server watch's own rule) and the
 * DOL check stamps (perm_docs['latest_check'] and ['sweep_coverage'], src/lib/checkTimes.ts). A part with nothing on
 * record is left out.
 */
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { CheckCircleIcon, QuestionIcon, WarningCircleIcon, XCircleIcon } from "@phosphor-icons/react/ssr";

import { LiveTag } from "@/components/data/LiveTag";
import { PageSection } from "@/components/data/PageSection";
import { STATE_TONE, SourceStatusTable } from "@/components/data/SourceStatusTable";
import { keepWhole } from "@/components/ui/keep-whole";
import { checkedPhrase } from "@/lib/checkTimes";
import { getFreshness, type DatasetFreshness } from "@/lib/db/publicData";
import { getServerReport } from "@/lib/db/serverHealth";
import { getCheckTimes } from "@/lib/db/sweepCoverage";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { sourceState, sourceStatusRows, statusVerdict, type SourceState, type VerdictTone } from "@/lib/sourceStatus";
import { checkedLabel } from "@/lib/time";
import { PagePicture } from "@/components/ui/page-picture";
import { UptimeHistory } from "@/components/status/UptimeHistory";
import { queryStatic } from "@/lib/convexStatic";
import { api } from "@convex/_generated/api";
import { easternDay } from "@convex/lib/time";
import { longDate } from "@convex/lib/months";
import { historyOf } from "@convex/lib/uptime";
import incidents from "../../../../../content/incidents.json";

const TITLE = "Site Status and Data Freshness";
const DESCRIPTION =
  "Whether PERM Tracker is running and each source it reads is on schedule, from DOL and USCIS to the State Department, with when each was last read.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: "/status" },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/status" },
  },
  "status",
);

/** Ten minutes, the server's own reporting interval: a status page a day old would misstate the one thing it's for. */
export const revalidate = 600;

/** The verdict's mark: a shape and its colour beside the words that say it, so the colour is never alone. */
const VERDICT_MARK: Record<VerdictTone, { Icon: typeof CheckCircleIcon; tone: string }> = {
  good: { Icon: CheckCircleIcon, tone: "text-data-good-ink" },
  wait: { Icon: WarningCircleIcon, tone: "text-data-warn-ink" },
  late: { Icon: XCircleIcon, tone: "text-data-bad-ink" },
  unknown: { Icon: QuestionIcon, tone: "text-data-none-ink" },
};

/** When this render read the records: the page is rebuilt every ten minutes, so it names its own time. */
function readNow(): string {
  return checkedLabel(Date.now());
}

interface Part {
  name: string;
  state: SourceState;
  text: string;
  /** When it was last read, for the Live tag. */
  at: number;
}

/** The server's own report, said plainly: running, a problem it flagged, or quiet since its last report. */
function serverPart(report: Awaited<ReturnType<typeof getServerReport>>): Part | null {
  if (!report) return null;
  const at = checkedLabel(report.reportedAt);
  if (report.quiet) return { name: "The site's server", state: "overdue", at: report.reportedAt, text: `Its own check hasn't reported since ${at}.` };
  if (report.needsLook) return { name: "The site's server", state: "quiet", at: report.reportedAt, text: `Running. Its own check flagged a problem at ${at}.` };
  return { name: "The site's server", state: "current", at: report.reportedAt, text: `Running. Last reported at ${at}.` };
}

export default async function StatusPage() {
  // Each read is a part the page can live without, and says so: an unread registry is the verdict "couldn't load",
  // never "nothing late"; an unread server report or check stamp leaves its line out.
  const [freshness, server, checks, uptimeDays] = await Promise.all([
    getFreshness().catch(softFail<Record<string, DatasetFreshness>>("status.getFreshness", {})),
    getServerReport().catch(softFail("status.getServerReport", null)),
    getCheckTimes().catch(softFail("status.getCheckTimes", null)),
    queryStatic(api.uptime.days, {}, revalidate).catch(softFail("status.uptime", null)),
  ]);
  const history = uptimeDays ? historyOf(uptimeDays, easternDay()) : null;
  const listed = incidents as { date: string; what: string }[];
  const verdict = statusVerdict(sourceStatusRows(freshness));
  const mark = VERDICT_MARK[verdict.tone];
  const caseRecord = freshness["perm-case-status"];
  const parts: Part[] = [
    serverPart(server),
    checks
      ? {
          name: "PERM case checks",
          // The colour is the registry's own state for the case record, the row the table lists as Per-case statuses.
          state: caseRecord ? sourceState(caseRecord) : "undated",
          at: checks.newest,
          text: `DOL's record ${checkedPhrase(checks)}.`,
        }
      : null,
  ].filter((p): p is Part => p !== null);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6">
      <header className="pt-10 sm:pt-12">
        <PagePicture name="plug" />{" "}
        <h1 className={PAGE_TITLE}>Site status</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-soft">
          Whether the site is running and each source behind it is on schedule.
        </p>
      </header>{" "}
      <section data-answer="" aria-labelledby="verdict" className="object mt-8 max-w-3xl p-5 sm:p-6">
        <h2 id="verdict" className={`flex items-start gap-3 ${SECTION_TITLE}`}>
          <mark.Icon weight="fill" className={`mt-0.5 size-8 shrink-0 ${mark.tone}`} aria-hidden="true" />{" "}
          <span>{keepWhole(verdict.headline)}</span>
        </h2>{" "}
        {verdict.detail ? <p className="mt-2 text-base leading-relaxed text-soft">{keepWhole(verdict.detail)}</p> : null}{" "}
        {parts.length > 0 ? (
          <dl className="mt-5 grid grid-cols-1 gap-4 border-t-2 border-border pt-4 sm:grid-cols-2 [&>*]:min-w-0">
            {parts.map((p) => (
              <div key={p.name}>
                <dt className="flex items-center gap-2 text-base font-bold">
                  <span aria-hidden="true" className={`inline-block size-3 shrink-0 ${STATE_TONE[p.state]}`} />{" "}
                  {p.name} {p.state === "overdue" ? null : <LiveTag at={p.at} />}
                </dt>{" "}
                <dd className="mt-1 text-base leading-relaxed text-soft">{p.text}</dd>
              </div>
            ))}
          </dl>
        ) : null}{" "}
        <p className="mt-4 text-sm text-muted-foreground">{`As of ${readNow()}.`}</p>
      </section>{" "}
      {history ? (
        <PageSection id="uptime" title="Has the site been answering?">
          <UptimeHistory history={history} />
        </PageSection>
      ) : null}{" "}
      {listed.length > 0 ? (
        <PageSection id="incidents" title="Incidents">
          <ul className="space-y-3 text-base leading-relaxed">
            {listed.map((i) => (
              <li key={`${i.date} ${i.what}`}>
                <span className="font-bold">{longDate(i.date) ?? i.date}</span>{" "}
                <span className="block text-soft">{keepWhole(i.what)}</span>
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}{" "}
      {Object.keys(freshness).length > 0 ? (
        <PageSection
          id="sources"
          title="Every source"
          lede="How current each source is: the newest data it holds, and whether that's as new as its own schedule says it should be."
        >
          <SourceStatusTable freshness={freshness} stamped={false} />
        </PageSection>
      ) : null}{" "}
      <nav aria-label="Related pages" className="mt-12 border-t-2 border-border pt-4">
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-base">
          <li>
            <IntentLink href="/methodology#source-status" className="link inline-flex min-h-11 items-center">
              How each source is counted
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/developers" className="link inline-flex min-h-11 items-center">
              Immigration data API
            </IntentLink>
          </li>
        </ul>
      </nav>
    </div>
  );
}
