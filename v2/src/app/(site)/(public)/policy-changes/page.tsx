import type { Metadata } from "next";
import { MoreText } from "@/components/data/MoreText";
import Link from "next/link";
import { ListPages } from "@/components/ui/list-pages";

import { DataProvenance } from "@/components/data/DataProvenance";
import { PhoneFold } from "@/components/ui/phone-fold";
import { SectionFold } from "@/components/ui/section-fold";
import { longDate, shortDate } from "@convex/lib/months";
import { formatInt } from "@/lib/format";
import { FinePrint } from "@/components/data/FinePrint";
import { RecordStrip } from "@/components/home/RecordStrip";
import { DocRow } from "@/components/policy/DocRow";
import { dateLine } from "@/components/policy/docText";
import { PolicyFollowForm } from "@/components/policy/PolicyFollowForm";
import { PolicySearch } from "@/components/policy/PolicySearch";
import { monthYear } from "@/components/policy/format";
import { OflcArchive } from "@/components/policy/OflcArchive";
import { PolicyStrip, StripLegend } from "@/components/policy/PolicyStrip";
import { docExplainers, ruleExplainers } from "@/lib/policy/ruleExplainers";
import { RulePipeline } from "@/components/policy/RulePipeline";
import { SupremeCourtCases } from "@/components/policy/SupremeCourtCases";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { openGraphBase } from "@/lib/openGraphBase";
import { buildFeed, buildStrip, feedLedger } from "@/lib/policyFeed";
import { POLICY_ATOM, POLICY_RSS } from "@/lib/policyFeedXml";
import { AUDIENCES, audiencesOf, policyFacets, policySearchItems } from "@/lib/policySearch";
import type { RecordFigure } from "@/lib/recordCounts";
import { withSocialCard } from "@/lib/socialCard";
import { getCommentCounts } from "@/lib/db/policyComments";
import { listPolicyNotices } from "@/lib/db/policyNotices";
import { getRulePipeline } from "@/lib/db/rulePipeline";
import { listSupremeCourtCases } from "@/lib/db/supremeCourt";
import { easternDay } from "@/lib/time";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * Policy changes, from the record itself.
 *
 * The newest three Register documents that have a day stand as cards, then the search and the
 * rest of the Register as closed lines. After them the rules on their way: OIRA's
 * review, public inspection and publication, each step dated
 * (`lib/db/rulePipeline`, drawn by RulePipeline), and what's coming next:
 * documents filed for public inspection (published
 * the next business day, sometimes later) and presidential actions the White
 * House has posted and the Register hasn't published yet.
 *
 * Then the Federal Register's documents (rules, proposed rules, notices and
 * presidential documents) from USCIS, DHS, State, DOL and the President,
 * with the Register's own dates: when a rule takes effect, when comments
 * close and where to file one, the citation, the DATES paragraph verbatim,
 * and the first page as printed. And the agencies' own announcements (USCIS's
 * newsroom and Policy Manual, DOL's newsroom, OFLC), which is where a change
 * often appears before the Register. Every source is read every 30 minutes
 * or every weekday hour (`scripts/lib_policy_feed.py`).
 *
 * What a reader meets is a twelve-month strip and collapsed rows. A crawler
 * reads every Register document's title, abstract and dates, because a
 * <details> keeps its body in the DOM, and each long list's newest rows; the
 * older years of the agencies' and the courts' lists load when a reader opens
 * one (/policy-changes/archive.json), which kept 0.62 MB out of a page that
 * had reached 1.64 MB. No summary, no take on what a document means: the
 * document is one click away and says it itself.
 */

const TITLE = "Immigration Policy Changes on the Record";
const DESCRIPTION =
  "Rules, notices, presidential actions and agency announcements on PERM, work visas, green cards, asylum and TPS, with an email when one is recorded.";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: {
    canonical: "/policy-changes",
    types: { "application/rss+xml": POLICY_RSS, "application/atom+xml": POLICY_ATOM },
  },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: "/policy-changes" },
}, "policy-changes");

// Every source asks for a rebuild the moment it writes something
// (/api/revalidate-policy); six hours keeps a "days left" figure honest on a
// day nothing moved.
export const revalidate = 21600;

/** ", the newest Dec 23, 2026" for a closed list's line, or nothing where the list is empty. */
const newestDay = (day: string | null | undefined) => {
  const said = day ? shortDate(day) : null;
  return said ? `, the newest ${said}` : "";
};

const LINK =
  "font-semibold link";

/** How many of the Register's newest documents stand as cards above the search. */
const NEWEST_CARDS = 3;
/** The rest, closed lines, this many to a page. */
const PER_PAGE = 20;

export default async function PolicyChangesPage() {
  const today = easternDay();
  const [rows, pipeline, comments, courtCases] = await Promise.all([
    listPolicyNotices(),
    getRulePipeline(today),
    getCommentCounts(),
    listSupremeCourtCases(),
  ]);
  const feed = buildFeed(rows, today);
  const ledger = feedLedger(feed, today);
  const strip = buildStrip(feed, today);
  const newestOf = (type: string) => feed.register.find((d) => d.type === type)?.publicationDate ?? null;
  const record: RecordFigure[] = [];
  const push = (value: number, label: string, href: string, asOf: string | null) => {
    if (value > 0 && asOf) record.push({ value, label, href, asOf, asOfKind: "newest" });
  };
  push(ledger.rules, "final rules in the Federal Register", "#register", newestOf("Rule"));
  push(
    ledger.proposed,
    ledger.proposedOpen > 0
      ? `proposed rules, ${ledger.proposedOpen} open for comment`
      : "proposed rules, none open for comment",
    "#register",
    newestOf("Proposed Rule"),
  );
  push(ledger.notices, "notices", "#register", newestOf("Notice"));
  push(ledger.presidential, "presidential documents", "#register", newestOf("Presidential Document"));
  push(ledger.coming, "filed or signed, not yet published", "#coming",
    [...feed.filed.map((d) => d.piFiled ?? d.publicationDate), ...feed.signed.map((d) => d.publicationDate)].sort().pop() ?? null);
  push(ledger.announcements, "agency announcements", "#agencies", feed.announcements[0]?.publicationDate ?? null);
  push(ledger.decisions, "court and BALCA decisions", "#decisions", feed.decisions[0]?.publicationDate ?? null);
  push(ledger.refugee, "refugee and asylum rulings", "#refugee-asylum-rulings", feed.refugee[0]?.publicationDate ?? null);
  push(ledger.bills, "bills in Congress", "#congress", feed.bills[0] ? (feed.bills[0].dates ?? feed.bills[0].publicationDate) : null);
  const earlier = strip.earlierRegister + strip.earlierAnnouncements;
  const coming = [...feed.filed, ...feed.signed];
  const empty = feed.register.length === 0 && feed.announcements.length === 0 && coming.length === 0;
  // The search box's parts; its documents load when someone uses it (src/lib/policySearch.ts).
  const facets = policyFacets(policySearchItems(feed, today));

  const inRegister = ledger.rules + ledger.proposed + ledger.notices + ledger.presidential;
  const newestRegister = feed.register.map((d) => d.publicationDate).sort().at(-1);
  const explainers = docExplainers();
  // A card says what changed, when and for whom, so it takes documents whose row prints a date and that touch someone.
  const newest = feed.register.filter((d) => d.status !== "withdrawn" && dateLine(d, today) && audiencesOf(d).length > 0).slice(0, NEWEST_CARDS);
  const rest = feed.register.filter((d) => !newest.includes(d));
  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-14">
      <PagePicture name="news" />{" "}
      <h1 className={PAGE_TITLE}>
        Policy changes, on the record
      </h1>{" "}
      {inRegister > 0 && newestRegister ? (
        <p className="mt-5 max-w-3xl text-lg leading-relaxed" data-answer="">
          {`${formatInt(inRegister)} Federal Register documents on immigration are listed here, the newest published ${longDate(newestRegister)}.`}
        </p>
      ) : null}{" "}
      <p className="mt-3 max-w-3xl text-lg leading-relaxed text-soft">
        <KeepWhole>
          {"Every rule, notice, presidential action, bill and court decision on PERM, work visas, green cards, " +
            "asylum, TPS and citizenship."}
        </KeepWhole>
      </p>{" "}
      <MoreText gist="Read from the White House, Congress, the courts and the agencies." className="mt-3">
        <p className="text-base leading-relaxed text-soft">
          <KeepWhole>{"They come from the White House, the Federal Register, Congress, the courts, USCIS, ICE, DOL, OFLC and the State Department, each read as often as it allows."}</KeepWhole>
        </p>
      </MoreText>{" "}
      <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
        Follow them in a feed reader:{" "}
        <a href={POLICY_RSS} className={LINK}>
          RSS
        </a>{" "}
        or{" "}
        <a href={POLICY_ATOM} className={LINK}>
          Atom
        </a>
        . Or{" "}
        <a href="/policy-changes/changes.csv" download className={LINK}>
          download them as a CSV file
        </a>
        , newest first.
      </p>{" "}

      {empty ? (
        <p className="mt-10 bg-tint p-5 text-base border-2 border-border">
          No documents are held yet. Until some are, the Register&apos;s own search is at{" "}
          <a href="https://www.federalregister.gov/documents/search?conditions%5Bterm%5D=%22labor+certification%22" className={LINK} rel="noopener" target="_blank">federalregister.gov</a>.
        </p>
      ) : (
        <>
          {newest.length > 0 ? (
            <section className="mt-10" id="newest">
              <h2 className={SECTION_TITLE}>The newest changes with a date</h2>{" "}
              <div className="mt-6 grid grid-cols-1 items-start gap-4 lg:grid-cols-3 [&>*]:min-w-0">
                {newest.map((d) => (
                  <div key={d.documentNumber} className="border-2 border-border bg-card shadow-hard-sm">
                    <DocRow
                      doc={d}
                      today={today}
                      comments={comments.get(d.documentNumber)}
                      explainer={explainers.get(d.documentNumber)}
                      touches={AUDIENCES.filter((a) => audiencesOf(d).includes(a.key)).map((a) => a.label)}
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : null}{" "}

          <PolicySearch facets={facets}>
          <section className="mt-12" id="register">
            <h2 className={SECTION_TITLE}>In the Federal Register</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              {feed.register.length} {feed.register.length === 1 ? "document" : "documents"}
              {ledger.earliest ? ` since ${monthYear(ledger.earliest)}` : ""}, presidential ones included
              {newest.length > 0 && rest.length > 0 ? `, ${newest.length} of them shown above` : ""}. Open one to
              see the abstract, the effective date and a link to the published document.
            </p>{" "}
            <div id="register-list" className="mt-6 border-2 border-border bg-card shadow-hard-sm">
              {rest.map((d) => (
                <DocRow key={d.documentNumber} doc={d} today={today} comments={comments.get(d.documentNumber)} explainer={explainers.get(d.documentNumber)} />
              ))}
            </div>{" "}
            {/* Paged at every width; every row stays in the HTML. */}
            <ListPages listId="register-list" total={rest.length} perPage={PER_PAGE} phonePerPage={PER_PAGE} paramKey="register" noun="documents" />
          </section>{" "}

          <PolicyFollowForm className="mt-8 max-w-3xl" />{" "}

          <RulePipeline rules={pipeline.rules} today={today} comments={comments} explainers={ruleExplainers()} />{" "}

          <section className="mt-12" id="coming">
            <h2 className={SECTION_TITLE}>Coming next</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              Filed for public inspection, which the Register does the business day
              before it publishes, and actions the White House has signed that the
              Register hasn&apos;t published yet.
            </p>{" "}
            {coming.length > 0 ? (
              <div className="mt-6 border-2 border-border bg-card shadow-hard-sm">
                {coming.map((d) => (
                  <DocRow key={d.documentNumber} doc={d} today={today} explainer={explainers.get(d.documentNumber)} />
                ))}
              </div>
            ) : (
              <p className="mt-4 bg-tint p-4 text-base border-2 border-border">
                Nothing from these agencies is on public inspection or waiting to be
                published right now.
              </p>
            )}
          </section>{" "}

          <RecordStrip record={record} label="Policies recorded" />{" "}

          {/* The year drawn comes first: the picture before the lists. */}
          <section className="mt-12">
            <h2 className={SECTION_TITLE}>The last twelve months</h2>{" "}
            <MoreText gist="Each mark is a document, on the day it was published." className="mt-2">
              <p className="text-base leading-relaxed text-soft">
                The chart shows every rule, proposed rule, notice and presidential document on the day it was
                published, with the agencies&apos; own announcements below. The bar under a proposed rule is the
                time to comment on it, lime while it&apos;s open.
              </p>
            </MoreText>{" "}
            <PolicyStrip strip={strip} />{" "}
            <StripLegend />{" "}
            {earlier > 0 ? (
              <p className="mt-3 tabular-nums text-sm text-muted-foreground">
                {formatInt(earlier)} earlier {earlier === 1 ? "document is" : "documents are"} in the lists below.
              </p>
            ) : null}
          </section>{" "}

          <section className="mt-12" id="agencies">
            <span id="oflc" aria-hidden="true" />
            <SectionFold headingId="agencies-title" foldOnWide headingClass="" title="From the agencies" line={`${feed.announcements.length} ${feed.announcements.length === 1 ? "announcement" : "announcements"}${newestDay(feed.announcements[0]?.publicationDate)}.`}>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              {feed.announcements.length} announcements from USCIS&apos;s newsroom,
              Policy Manual and policy memos, ICE&apos;s newsroom, DOL&apos;s newsroom, OFLC, the State Department&apos;s visa news,
              and White House actions the Federal Register hasn&apos;t printed
              {ledger.announcementsSince ? `, back to ${ledger.announcementsSince.slice(0, 4)}` : ""}. A change
              often appears here before it reaches the Federal Register.
            </p>{" "}
            <OflcArchive feed={feed} list="agencies" today={today} explainers={explainers} />
            </SectionFold>
          </section>{" "}

          {feed.decisions.length > 0 ? (
            <section className="mt-12" id="decisions">
              <SectionFold headingId="decisions-title" foldOnWide headingClass="" title="From the courts and BALCA" line={`${feed.decisions.length} ${feed.decisions.length === 1 ? "decision" : "decisions"}${newestDay(feed.decisions[0]?.publicationDate)}.`}>
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
                {feed.decisions.length} federal court opinions and decisions of DOL&apos;s Board of Alien Labor
                Certification Appeals on these programs, newest first. A person named in a case is shown by initials.
              </p>{" "}
              <OflcArchive feed={feed} list="decisions" today={today} explainers={explainers} />
              </SectionFold>
            </section>
          ) : null}{" "}

          {courtCases.length > 0 ? (
            <section className="mt-12" id="supreme-court">
              <SectionFold headingId="supreme-court-title" foldOnWide headingClass="" title="Immigration at the Supreme Court" line={`${courtCases.length} ${courtCases.length === 1 ? "case" : "cases"} on immigration.`}>
              <SupremeCourtCases cases={courtCases} today={today} />
              </SectionFold>
            </section>
          ) : null}{" "}

          {feed.refugee.length > 0 ? (
            <section className="mt-12" id="refugee-asylum-rulings">
              <SectionFold headingId="refugee-title" foldOnWide headingClass="" title="Refugee and asylum rulings" line={`${feed.refugee.length} ${feed.refugee.length === 1 ? "ruling" : "rulings"}${newestDay(feed.refugee[0]?.publicationDate)}.`}>
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
                {feed.refugee.length} federal court rulings on refugee and asylum policy, newest first: suits that
                challenge a rule or a practice for a whole group, kept apart from the work-visa decisions above. A
                person named in a case is shown by initials.
              </p>{" "}
              <OflcArchive feed={feed} list="refugee" today={today} explainers={explainers} />
              </SectionFold>
            </section>
          ) : null}{" "}

          {feed.bills.length > 0 ? (
            <section className="mt-12" id="congress">
              <SectionFold headingId="congress-title" foldOnWide headingClass="" title="In Congress" line={`${feed.bills.length} ${feed.bills.length === 1 ? "bill" : "bills"} on work visas and employment green cards.`}>
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
                {feed.bills.length} {feed.bills.length === 1 ? "bill" : "bills"} whose titles name a work visa
                or an employment-based green card, newest action first. Each one&apos;s latest action
                says where it stands.
              </p>{" "}
              <div id="bills-list" className="mt-6 border-2 border-border bg-card shadow-hard-sm">
                {feed.bills.map((d) => (
                  <DocRow key={d.documentNumber} doc={d} today={today} explainer={explainers.get(d.documentNumber)} />
                ))}
              </div>{" "}
              {/* Paged at every width; every row stays in the HTML. */}
              <ListPages listId="bills-list" total={feed.bills.length} perPage={6} phonePerPage={6} paramKey="congress" noun="bills" />
              </SectionFold>
            </section>
          ) : null}
          </PolicySearch>{" "}

          <section className="mt-12">
            <PhoneFold anchored row title={<h2 className={SECTION_TITLE}>How documents are selected</h2>}>
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              Documents are picked by the rules below. A missing document
              wasn&apos;t matched, and that doesn&apos;t mean it doesn&apos;t matter.
            </p>{" "}
            <FinePrint summary="The selection rules in full" className="mt-3 max-w-3xl">
              <p>
                <KeepWhole>
                  {"Federal Register documents from USCIS, DHS, the State Department, DOL or the President that " +
                    "match one of eleven terms: labor certification, prevailing wage, H-1B, H-2A, H-2B, CW-1, " +
                    "I-140, adjustment of status, visa bulletin, EB-5, premium processing. Documents from DOL " +
                    "outside its Employment and Training Administration, and the President's, must also name an " +
                    "immigration subject. Dropped by rule: the Unified Agenda omnibus notices, paperwork notices " +
                    "that name no form this site is about, and agency housekeeping such as board appointments and " +
                    "meeting notices. A correction is folded into the document it corrects."}
                </KeepWhole>
              </p>{" "}
              <p className="mt-3">
                <KeepWhole>
                  {"Public inspection filings are kept by the same rules, judged on the title, and followed until " +
                    "the Register publishes them. White House actions are kept when the title names an immigration " +
                    "subject or the text names a work visa at least three times, and are replaced by the " +
                    "Register's document once it's published. USCIS and DOL announcements are kept when they touch " +
                    "work-based immigration, and every OFLC announcement is listed. ICE's news releases are kept " +
                    "when they name students (SEVP, F-1, OPT, CPT), worksite enforcement or Form I-9 audits, or a " +
                    "work visa, or when the title names DACA, TPS or asylum and doesn't report an arrest, a " +
                    "removal or a prosecution. Bills and joint resolutions in " +
                    "the current Congress are kept when the title names a work visa or an employment-based green " +
                    "card. Federal court opinions come from CourtListener when the passage that matched names " +
                    "labor certification, H-1B, H-2A, H-2B, I-140, ETA 9089, an employment-based category or the " +
                    "visa bulletin, from federal courts only. Refugee and asylum rulings come from a second " +
                    "CourtListener search, for opinions that name refugees or asylum beside a class or an " +
                    "Administrative Procedure Act claim, and are listed in their own section. Criminal cases and " +
                    "petitions for review of removal orders are left out of both. A Supreme Court case is listed when the " +
                    "question the Court took, or its summary of the ruling, is about immigration; the names of the " +
                    "parties don't decide it. BALCA's decisions are OALJ's " +
                    "own lists: every en banc PERM decision, and " +
                    "prevailing wage, H-2A and H-2B appeals decided since October 2024. A person named in a case " +
                    "is shown by initials. The comment count beside an open proposed rule is regulations.gov's " +
                    "count of comments posted, which trails what people have sent while the agency screens them. " +
                    "The wording everywhere is the agency's own."}
                </KeepWhole>{" "}
                <Link href="/changelog" className={LINK}>
                  What changed on this site
                </Link>{" "}
                is a separate page.
              </p>
            </FinePrint>
            </PhoneFold>
          </section>
        </>
      )}{" "}

      <DataProvenance
        datasets={[
          "rule-pipeline",
          "rule-pipeline-agenda",
          "policy-notices",
          "policy-notices-pi",
          "policy-notices-wh",
          "policy-notices-uscis",
          "policy-notices-uscis-pm",
          "policy-notices-uscis-closings",
          "policy-notices-uscis-memos",
          "policy-notices-uscis-forms",
          "policy-notices-state",
          "policy-notices-embassies",
          "policy-notices-dol",
          "policy-notices-oig",
          "policy-notices-ice",
          "policy-notices-doj",
          "policy-notices-oflc",
          "policy-notices-congress",
          "policy-comments",
          "policy-notices-courts",
          "policy-notices-dockets",
          "policy-notices-balca",
        ]}
      />

      <ToolPageFooter
        currentHref="/policy-changes"
        reading={[
          { href: "/perm-queue#wait", label: "PERM processing times", note: "DOL's own queue figures, each with its date" },
          { href: "/visa-bulletin", label: "The next visa bulletin", note: "what every earlier same-month bulletin did" },
          { href: "/guides/uscis-hold-by-country", label: "The USCIS country hold", note: "what courts ended and what can still be reviewed" },
          { href: "/guides/three-180-day-clocks", label: "The three 180-day clocks", note: "the rules a rule change usually touches" },
        ]}
      />
      {/* The shared end of a data page: an email or a free account. */}
      <StageClosingBox stage="road" source="data-page-end" className="mt-16 max-w-5xl" />
    </div>
  );
}
