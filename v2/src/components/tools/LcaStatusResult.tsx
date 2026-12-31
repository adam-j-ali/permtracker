import { DecidedPath, decidedSpan } from "@/components/tools/DecidedPath";
import { LinePicture } from "@/components/tools/LinePicture";
import { ShareLine } from "@/components/updates/ShareLine";
import { dolShareWhen, dolStatusSpec } from "@/lib/shareSpecs";
import { SITE_URL } from "@/lib/constants/site";
import { IntentLink } from "@/components/ui/intent-link";
import { SocCodeLink } from "@/components/soc/SocCodeLink";
import { DolUnanswered } from "@/components/tools/DolUnanswered";
import { lookupLcaCaseOutcome, lookupLcaDisclosed, lookupLcaRecord, type LcaDisclosedRow, type LcaRecordDetail } from "@/lib/db/lcaCasesTypes";
import { naicsTitle } from "@/lib/naicsTitles";
import { OLD_LCA_NUMBER_RE } from "@/lib/flagCaseNumber";
import { LcaPayLater, LcaPlaceAndPay } from "@/components/lca/LcaPlaceAndPay";
import { WatchThisNumber } from "@/components/tools/WatchThisNumber";
import { AnswerPanel } from "@/components/tools/Insight";
import { PageSection } from "@/components/data/PageSection";
import { RecordList } from "@/components/data/RecordList";
import { lcaOutcome } from "@/lib/lcaBoard";
import { lcaClosed } from "@/lib/lcaClosed";
import { h1bPetitionFilingOpens } from "@convex/lib/perm/calculators/h1b";
import { nextStepsFor } from "@convex/lib/alertNextSteps";
import { isLookupGap } from "@/lib/dolMiss";
import { formatDay } from "@/lib/dolFormat";
import { statusRecordRows, statusSourceLine } from "@/lib/statusDates";
import { workerStatus } from "@/lib/workerStatus";
import { prettyStatus } from "@/components/queue/stages";
import { sameDecision, statusVerdict } from "@/lib/statusTone";
import { softFail } from "@/lib/softRead";
import { getSeenDecision } from "@/lib/db/statusHistory";
import { getFilingsNearLca } from "@/lib/db/relatedFilings";
import { FilingsNearLca } from "./EmployerWageRequests";
import { SeenDecision } from "./SeenDecision";
import { caseHref } from "@/lib/caseLinks";
import { KeepWhole } from "@/components/ui/keep-whole";

/**
 * A labor condition application (ETA-9035) by number: DOL's own status,
 * the employer and title it names, and what an LCA status means.
 *
 * No queue panel, on purpose. DOL's stated target for an LCA is seven
 * business days, so "where does it sit in the line" is not the question;
 * "is it certified yet, and is this the employer and title I expected" is.
 */

/** What each LCA status means, in a sentence. */
function statusMeaning(status: string): string {
  const u = status.toUpperCase();
  if (u === "IN PROCESS") return "DOL is reviewing it. Its target is seven business days from filing, and most LCAs are certified within that.";
  if (lcaOutcome(u) === "certified") return "DOL has certified the wage and working-condition attestations.";
  const closed = lcaClosed(u);
  if (closed) return `${closed.meaning} ${closed.next}`;
  return "DOL's status for this case, as shown on its own case status page.";
}

/**
 * What a certified LCA is for, in the words its alert email uses (convex/lib/alertNextSteps.ts): the H-1B petition,
 * with the first day USCIS takes it when DOL's file gives the job's start. An H-1B1 or E-3 LCA (I-201, I-202, I-203)
 * names its own visa, and a certification later withdrawn offers nothing. No date for the petition's decision.
 */
function AfterLca({ caseNumber, status, begins }: { caseNumber: string; status: string; begins: string | null }) {
  const step = nextStepsFor({ program: "lca", caseNumber, status, isFinal: true, approved: lcaOutcome(status) === "certified" })?.steps[0];
  if (!step) return null;
  const petition = !/^I-20[123]-/i.test(caseNumber.trim());
  const start = begins && /^\d{4}-\d{2}-\d{2}/.test(begins) ? begins.slice(0, 10) : null;
  const opens = petition && start ? formatDay(h1bPetitionFilingOpens(start)) : null;
  return (
    <PageSection title="What comes next">
      <h3 className="font-heading text-lg font-semibold">
        <KeepWhole>{step.title}</KeepWhole>
      </h3>{" "}
      <p className="mt-2 max-w-[65ch] text-base leading-relaxed">
        <KeepWhole>{step.body}</KeepWhole>{" "}
        {opens ? <KeepWhole>{`This job starts ${formatDay(start)}, so USCIS takes the petition from ${opens}, six months before.`}</KeepWhole> : null}
      </p>{" "}
      <ul className="mt-3">
        {[
          { href: "/uscis-case-status", label: "Look up its USCIS receipt" },
          ...(petition
            ? [
                { href: "/uscis-processing-times/i-129", label: "How long USCIS takes with an I-129" },
                { href: "/premium-processing", label: "Premium processing: the days and the fee" },
              ]
            : []),
        ].map((l) => (
          <li key={l.href}>
            <IntentLink href={l.href} className="link inline-flex min-h-11 items-center">
              <KeepWhole>{l.label}</KeepWhole>
            </IntentLink>{" "}
          </li>
        ))}
      </ul>
    </PageSection>
  );
}

function employerLink(name: string | null) {
  return name ? (
    <IntentLink href={`/lca-cases?q=${encodeURIComponent(name)}`} className="link">
      {name}
    </IntentLink>
  ) : (
    "Not given"
  );
}

/**
 * Where the job is and what it pays, from the quarterly file; while DOL has published neither, that in words. A read
 * that failed (`undefined`) shows nothing: it isn't "not published".
 */
function PlaceAndPay({ d, detail }: { d: LcaDisclosedRow | null | undefined; detail: LcaRecordDetail | null }) {
  if (d === undefined) return null;
  return (
    <PageSection title="Place and pay" lede={d ? "What the employer told DOL it will pay, and where the job is." : undefined}>
      {d ? (
        <LcaPlaceAndPay
          pay={{
            // Either read fills a field the other lacks.
            city: d.worksiteCity ?? detail?.worksiteCity ?? null,
            county: detail?.worksiteCounty ?? null,
            state: d.worksiteState,
            wage: d.wage,
            wageUnit: d.wageUnit,
            prevailing: detail?.prevailingWage ?? null,
            prevailingUnit: detail?.prevailingUnit ?? null,
            level: detail?.level ?? null,
          }}
        />
      ) : (
        <LcaPayLater className="max-w-[65ch]" />
      )}
    </PageSection>
  );
}

/**
 * The rest of the decided record in DOL's quarterly LCA file, which the live endpoint never says. A few LCAs cite the
 * wage request their wage came from, and that one links to its own page.
 */
function Disclosed({ d, detail }: { d: LcaDisclosedRow; detail: LcaRecordDetail | null }) {
  const wageRequest = detail?.wageRequest ?? null;
  // Either read fills a field the other lacks.
  const firm = d.attorneyName ? { name: d.attorneyName, slug: d.attorneySlug } : detail?.attorneyName ? { name: detail.attorneyName, slug: detail.attorneySlug } : null;
  const industry = naicsTitle(d.naics ?? detail?.naics);
  const answer = (v: boolean | null | undefined) => (v === true ? "Yes" : v === false ? "No" : null);
  return (
    <PageSection title="More in DOL's file" lede="The job, the petition it's for and the employer's answers.">
      <RecordList
        rows={[
          ...(d.socTitle || d.socCode
            ? [
                {
                  label: "Occupation",
                  value: (
                    <>
                      {d.socTitle ?? "Not given"}
                      {d.socCode ? <span className="font-mono text-sm font-normal text-muted-foreground">, <SocCodeLink code={d.socCode} /></span> : null}
                    </>
                  ),
                },
              ]
            : []),
          ...(detail?.prevailingSource ? [{ label: "Prevailing wage from", value: detail.prevailingSource }] : []),
          ...(d.visaClass ? [{ label: "Visa class", value: workerStatus(d.visaClass) }] : []),
          ...(detail?.workers ? [{ label: "Workers", value: String(detail.workers) }] : []),
          ...(detail?.kinds.length ? [{ label: "Kind of petition", value: detail.kinds.join("; ") }] : []),
          ...(detail?.begins || detail?.ends
            ? [{ label: "The job's dates", value: `${formatDay(detail?.begins) ?? "Not given"} to ${formatDay(detail?.ends) ?? "not given"}` }]
            : []),
          ...(firm
            ? [
                {
                  label: "Law firm",
                  raw: true,
                  value: firm.slug ? (
                    <IntentLink href={`/perm-attorneys/${firm.slug}`} className="link">
                      {firm.name}
                    </IntentLink>
                  ) : (
                    firm.name
                  ),
                },
              ]
            : []),
          ...(industry ? [{ label: "Industry", value: `${industry.title} (NAICS ${industry.code})` }] : []),
          ...(answer(detail?.h1bDependent) ? [{ label: "H-1B dependent employer", value: answer(detail?.h1bDependent)! }] : []),
          ...(answer(detail?.willfulViolator) ? [{ label: "Found a willful violator", value: answer(detail?.willfulViolator)! }] : []),
          { label: "Received by DOL", value: formatDay(d.receivedDate) ?? "Unknown" },
          { label: "Decided", value: formatDay(d.decisionDate) ?? "Unknown" },
          ...(wageRequest
            ? [
                {
                  label: "Wage request it cites",
                  raw: true,
                  value: (
                    <IntentLink href={caseHref(wageRequest)} className="link font-mono">
                      {wageRequest}
                    </IntentLink>
                  ),
                },
              ]
            : []),
        ]}
      />
    </PageSection>
  );
}

/** The result as one line and its picture: the status and its day, never the number, the employer or the job. */
function lcaShare(status: string, when: string, day: string) {
  const line = `A DOL H-1B LCA: ${prettyStatus(status)}, ${when}. ${SITE_URL}/lca-cases`;
  const spec = dolStatusSpec({ kicker: "H-1B LCA at DOL", status: prettyStatus(status), when });
  return (
    <ShareLine
      quiet
      className="mt-10"
      event="lookup_line_shared"
      line={line}
      day={day}
      picture={<LinePicture spec={spec} line={line} file="lca-status" event="lookup_line_shared" day={day} />}
    />
  );
}

export async function LcaLookup({ caseNumber }: { caseNumber: string }) {
  const [{ row, dolMiss }, disclosed, detail] = await Promise.all([
    // A failure to read our own table is also "could not settle it", never "no record".
    // An FY2008 number (I-07135-3458699) was never in DOL's live service: never spend a question on one.
    lookupLcaCaseOutcome(caseNumber, { discover: !OLD_LCA_NUMBER_RE.test(caseNumber.trim().toUpperCase()) }).catch(
      softFail("LcaStatusResult.lookupLcaCaseOutcome", { row: null, dolMiss: "records" as const }),
    ),
    lookupLcaDisclosed(caseNumber).catch(softFail("LcaStatusResult.lookupLcaDisclosed", undefined)),
    // The record stands without these rows, so a failed read is recorded and the rows are left out.
    lookupLcaRecord(caseNumber).catch(softFail("LcaStatusResult.lookupLcaRecord", null)),
  ]);
  const label = (n: string) => (
    <>
      <KeepWhole>{/^I-20[123]-/i.test(n) ? "LCA " : "H-1B LCA "}</KeepWhole><span translate="no">{n}</span>
    </>
  );

  // The employer's PERM filings for the same job near this LCA. A failure only drops the section.
  const employer = { name: row?.employerName ?? disclosed?.employerName ?? null, slug: row?.employerSlug ?? disclosed?.employerSlug ?? null };
  const jobTitle = row?.jobTitle ?? disclosed?.jobTitle ?? null;
  const related = (
    <FilingsNearLca
      found={await getFilingsNearLca({
        employerSlug: employer.slug,
        jobTitle,
        filed: row?.filingDate ?? disclosed?.receivedDate ?? null,
      }).catch(softFail("LcaStatusResult.getFilingsNearLca", null))}
      employerName={employer.name}
      jobTitle={jobTitle}
    />
  );

  if (!row && disclosed) {
    return (
      <div>
        <AnswerPanel
          {...statusVerdict(disclosed.status)}
          label={label(disclosed.caseNumber)}
          source="From DOL's quarterly disclosure file, which lists decided LCAs only"
        >
          DOL decided this LCA:{" "}
          <b className="font-semibold" translate="no">
            {prettyStatus(disclosed.status)}
          </b>
          . Its live case system didn&apos;t return the number, so the record below is from the quarterly file.
        </AnswerPanel>{" "}
        <PlaceAndPay d={disclosed} detail={detail} />{" "}
        <AfterLca caseNumber={disclosed.caseNumber} status={disclosed.status} begins={detail?.begins ?? null} />{" "}
        <Disclosed d={disclosed} detail={detail} />
        <PageSection title="The record">
          <RecordList
            rows={[
              { label: "Employer", raw: true, value: employerLink(disclosed.employerName) },
              { label: "Job title", value: disclosed.jobTitle ?? "Not given", raw: !!disclosed.jobTitle },
            ]}
          />
        </PageSection>{" "}
        {related}{" "}
        {disclosed.decisionDate
          ? lcaShare(disclosed.status, `decided ${formatDay(disclosed.decisionDate)}`, disclosed.decisionDate.slice(0, 10))
          : null}
      </div>
    );
  }

  if (!row && isLookupGap(dolMiss)) {
    return <DolUnanswered caseNumber={caseNumber} label="H-1B LCA" miss={dolMiss} watch="lca" />;
  }

  if (!row) {
    return (
      <AnswerPanel
        verdict="No record"
        direction="flat"
        label={label(caseNumber)}
        actions={
          <div className="mt-6 border-t border-foreground/10 pt-6">
            <WatchThisNumber caseNumber={caseNumber} program="lca" variant="inline" />
          </div>
        }
      >
        DOL&apos;s case system answered and holds nothing under this number. Check it on{" "}
        <a target="_blank" href="https://flag.dol.gov/case-status-search" className="link" rel="noopener">
          DOL&apos;s case status page
        </a>
        , or find it by employer on the{" "}
        <IntentLink href="/lca-cases" className="link">
          LCA search
        </IntentLink>
        .
      </AnswerPanel>
    );
  }

  const filed = formatDay(row.filingDate);
  // Decided in DOL's live record, its own decision day not out yet.
  const undated = row.isFinal && !disclosed?.decisionDate;
  const seen = undated ? await getSeenDecision("lca", row.caseNumber, row.status) : null;
  // DOL's day dates the status its file records, never one the case moved to since.
  const dated = { ...row, decidedOn: sameDecision(row.status, disclosed?.status) ? disclosed?.decisionDate : null };
  const share = dolShareWhen(dated, dated.decidedOn);
  const span = row.isFinal ? decidedSpan(row.filingDate, dated.decidedOn, seen?.day) : null;
  return (
    <div>
      <AnswerPanel
        {...(row.isFinal ? statusVerdict(row.status) : { verdict: "Waiting" })}
        label={label(row.caseNumber)}
        source={span && !span.own ? undefined : statusSourceLine(dated, formatDay)}
        picture={span ? <DecidedPath span={span} status={row.status} /> : undefined}
        pictureFirst
        actions={
          // An LCA is usually decided within seven business days, so the alert
          // is offered only while it's pending: on a certified one it would be
          // a subscription to nothing.
          row.isFinal ? undefined : (
            <div className="mt-6 border-t border-foreground/10 pt-6">
              <WatchThisNumber caseNumber={row.caseNumber} program="lca" variant="inline" />
            </div>
          )
        }
      >
        DOL&apos;s status for this LCA is{" "}
        <b className="font-semibold" translate="no">
          {prettyStatus(row.status)}
        </b>
        .{filed && !span ? ` It was filed ${filed}.` : ""} {statusMeaning(row.status)}{" "}
        {undated ? <SeenDecision status={row.status} seen={seen} filedOn={row.filingDate} drawn={span !== null} /> : null}
      </AnswerPanel>

      <PlaceAndPay d={disclosed} detail={detail} />{" "}
      {row.isFinal ? <AfterLca caseNumber={row.caseNumber} status={row.status} begins={detail?.begins ?? null} /> : null}{" "}
      {disclosed ? <Disclosed d={disclosed} detail={detail} /> : null}

      <PageSection title="The record" lede="As DOL holds it.">
        <RecordList
          rows={[
            { label: "Employer", raw: true, value: employerLink(row.employerName) },
            { label: "Job title", value: row.jobTitle ?? "Not given", raw: !!row.jobTitle },
            { label: "Case number", value: row.caseNumber, raw: true, mono: true },
            { label: "Filed with DOL", value: filed ?? "Unknown" },
            ...statusRecordRows(dated, formatDay),
          ]}
        />
      </PageSection>{" "}
      {related}{" "}
      {share ? lcaShare(row.status, share.when, share.day) : null}
    </div>
  );
}
