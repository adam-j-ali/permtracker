import { LinePicture } from "@/components/tools/LinePicture";
import { dolStatusSpec } from "@/lib/shareSpecs";
import { IntentLink } from "@/components/ui/intent-link";
import { SocCodeLink } from "@/components/soc/SocCodeLink";
import { DecidedPath, decidedSpan } from "@/components/tools/DecidedPath";
import { PwdLikelySection } from "@/components/tools/PwdLikelySection";
import { AddToMyCases } from "@/components/tools/AddToMyCases";
import { LookupQuestion } from "@/components/tools/LookupQuestion";
import { getPwdDetail, type PwdDetail } from "@/lib/db/pwdDetail";
import { getPwdLikely } from "@/lib/db/pwdLikely";
import { naicsTitle } from "@/lib/naicsTitles";
import { monthInDolTable } from "@/lib/perm";
import { isH1bWageRequest, isOtherVisaRequest, pwdCaseDetermination } from "@/lib/pwdCaseEstimate";
import { formatAsOf, formatMonth } from "@/lib/dolFormat";
import { getPwdEstimatorData } from "@/lib/db/estimate";
import { getPwdDayData, getPwdLine } from "@/lib/db/pwdDayQueue";
import { getProcessingTimes } from "@/lib/db/processingTimes";
import { dolPwdQueue } from "@/lib/dolNow";
import { longDate } from "@convex/lib/months";
import { easternDay } from "@/lib/time";
import { isPermWageRequest } from "@/lib/flagCaseNumber";
import { pwdMatchWindowOpen } from "@/lib/pwdMatchWindow";
import { DolUnanswered } from "@/components/tools/DolUnanswered";
import {
  lookupPwdCaseOutcome,
  lookupPwdDetermination,
  type PwdDisclosedRow,
} from "@/lib/db/pwdCases";
import { wageRequestFileFacts } from "@/lib/dolCarried";
import { calculatePWDExpiration } from "@/lib/perm";
import { formatWage } from "@/lib/wageFormat";
import { YearlyPayNote } from "@/components/data/YearlyPayNote";
import { QueueAlert } from "@/components/queue/QueueAlert";
import { WatchThisNumber } from "@/components/tools/WatchThisNumber";
import { LookupFollowBox } from "@/components/tools/LookupFollowBox";
import { cleanCarriedNumber } from "@/lib/carriedCase";
import { AnswerDate, AnswerNext } from "@/components/tools/AnswerNext";
import { AnswerPanel } from "@/components/tools/Insight";
import { PageSection } from "@/components/data/PageSection";
import { FinePrint } from "@/components/data/FinePrint";
import { RecordList } from "@/components/data/RecordList";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { CalendarBlankIcon, QueueIcon } from "@phosphor-icons/react/ssr";
import { isLookupGap } from "@/lib/dolMiss";
import { formatInt } from "@/lib/format";
import { formatDay } from "@/lib/dolFormat";
import { pwdExpected } from "@convex/lib/expectedStage";
import { permFilingDay } from "@convex/lib/filingDay";
import { daysBetween } from "@convex/lib/time";
import { PWD_PASSED_LINE } from "@/lib/caseRoadView";
import { PWD_STATUSES } from "@/lib/statusDictionary";
import { statusDates, statusRecordRows, statusSourceLine } from "@/lib/statusDates";
import { ShareLine } from "@/components/updates/ShareLine";
import { SITE_URL } from "@/lib/constants/site";
import { prettyStatus } from "@/components/queue/stages";
import { sameDecision, statusVerdict } from "@/lib/statusTone";
import { getPermsNamingPwd, type PermNamingPwd } from "@/lib/db/decidedTimeline";
import { casesCitingPwd, type CaseCitingPwd } from "@/lib/db/caseLinks";
import { CitingCases } from "@/components/tools/CitingCases";
import { getEmployerPermsForWageRequest } from "@/lib/db/employerWageRequests";
import { EmployerPermCasesForWage } from "@/components/tools/EmployerWageRequests";
import { WAGE_ISSUED_RE } from "@/lib/employerWageRequests";
import { softFail } from "@/lib/softRead";
import { getSeenDecision } from "@/lib/db/statusHistory";
import { SeenDecision } from "./SeenDecision";

/**
 * A prevailing wage request (ETA-9141) by number: DOL's own status for it,
 * and where its filing month sits in DOL's wage queue.
 *
 * The estimate half is `estimatePwdDetermination`, the one rule the PWD
 * queue calculator and the scorecard use too (the day rule, DOL's month
 * table only when our count is missing or stale), from the same reads, so a
 * number here and a month picked on the calculator page cannot disagree.
 * DOL runs two wage queues (OEWS survey wages and everything else) and a
 * case record does not say which one it is in, so both frontiers are
 * printed and the month table is anchored on the OEWS one, which is the
 * common case and the later of the two.
 */



/** A share as a percent; one decimal just under 100, so 99.5% never reads as all of them. */
function sharePct(x: number): string {
  return x >= 0.99 && x < 1 ? `${(Math.floor(x * 1000) / 10).toFixed(1)}%` : `${Math.round(x * 100)}%`;
}


const ISSUED = WAGE_ISSUED_RE;

/**
 * How long the determination is good for. `calculatePWDExpiration` is the
 * central OEWS wage-year rule (a January determination expires June 30 of
 * that year, not 90 days on), and it throws on a malformed date, so the
 * date is shape-checked first and a failure prints nothing rather than a
 * wrong day.
 */
function validUntil(decisionDate: string | null): string | null {
  if (!decisionDate || !/^\d{4}-\d{2}-\d{2}$/.test(decisionDate)) return null;
  try {
    return calculatePWDExpiration(decisionDate);
  } catch {
    return null;
  }
}

/** DOL's own determination, from the quarterly disclosure file: the part the live endpoint never says. */
function Determination({ d, perms = [], citing = [], detail = null }: { d: PwdDisclosedRow; perms?: readonly PermNamingPwd[]; citing?: readonly CaseCitingPwd[]; detail?: PwdDetail | null }) {
  const issued = ISSUED.test(d.status.toUpperCase());
  const wage = formatWage(d.wage, d.wageUnit);
  // The determination's own date by the central rule (June 30 of its wage year, or +90 days), from its determination
  // day. Never the file's pw_expires: DOL's file prints a day early on 99.8% of rows (checked Nov 9 2026).
  const until = issued ? validUntil(detail?.determinedOn ?? d.decisionDate) : null;
  const need = (edu: string | null, months: number | null) =>
    [edu && edu.toLowerCase() !== "none" ? edu : null, months ? `${months} months of experience` : null].filter(Boolean).join(", ") || null;
  const required = detail ? need(detail.education, detail.experienceMonths) : null;
  const alternative = detail ? need(detail.altEducation, detail.altExperienceMonths) : null;
  // Either read fills a field the other lacks.
  const city = d.worksiteCity ?? detail?.worksiteCity ?? null;
  const industry = naicsTitle(d.naics ?? detail?.naics);
  return (
    <PageSection title="DOL's determination" lede="From DOL's quarterly disclosure file: the part the live record never says.">
      {issued && wage ? (
        <>
          <p className="font-heading text-3xl font-bold sm:text-4xl">{wage}</p>{" "}
          <YearlyPayNote wage={d.wage} unit={d.wageUnit} />
        </>
      ) : (
        <p className="font-heading text-2xl font-bold">{d.status.charAt(0) + d.status.slice(1).toLowerCase()}</p>
      )}{" "}
      <RecordList
        className="mt-6"
        rows={[
          ...(d.socTitle || d.socCode
            ? [
                {
                  label: "Occupation DOL used",
                  value: (
                    <>
                      {d.socTitle ?? "Not given"}
                      {d.socCode ? <span className="font-mono text-sm font-normal text-muted-foreground">, <SocCodeLink code={d.socCode} /></span> : null}
                    </>
                  ),
                },
              ]
            : []),
          ...(detail?.level ? [{ label: "Wage level DOL set", value: `Level ${detail.level}` }] : []),
          ...(required ? [{ label: "What the job requires", value: required }] : []),
          ...(alternative ? [{ label: "Or, as the alternative", value: alternative }] : []),
          ...(d.worksiteState || city
            ? [{ label: "Worksite", value: [city, d.worksiteState].filter(Boolean).join(", ") }]
            : []),
          ...(industry ? [{ label: "Industry", value: `${industry.title} (NAICS ${industry.code})` }] : []),
          ...(detail?.acwia ? [{ label: "Priced as", value: "A university or research employer (ACWIA), on a separate survey" }] : []),
          ...(d.attorneyName
            ? [
                {
                  label: "Law firm",
                  raw: true,
                  value: d.attorneySlug ? (
                    <IntentLink href={`/perm-attorneys/${d.attorneySlug}`} className="link">
                      {d.attorneyName}
                    </IntentLink>
                  ) : (
                    d.attorneyName
                  ),
                },
              ]
            : []),
          { label: "Received by DOL", value: formatDay(d.receivedDate) ?? "Unknown" },
          { label: issued ? "Determination date" : "Decided", value: formatDay(detail?.determinedOn ?? d.decisionDate) ?? "Unknown" },
          ...(until ? [{ label: "Valid until", value: formatDay(until) }] : []),
        ]}
      />{" "}
      {perms.length > 0 ? (
        <div className="mt-6 border-l-4 border-primary bg-tint px-4 py-3">
          <p className="font-semibold">{perms.length === 1 ? "A decided PERM names this wage request" : "Decided PERM cases name this wage request"}</p>{" "}
          <ul className="mt-1 space-y-1">
            {perms.map((p) => (
              <li key={p.caseNumber}>
                <IntentLink href={`/perm-case-status?case=${encodeURIComponent(p.caseNumber)}`} className="link inline-flex min-h-11 items-center font-mono">
                  {p.caseNumber}
                </IntentLink>{" "}
                <span className="text-soft">
                  {prettyStatus(p.status.toUpperCase())}
                  {p.decisionDate ? `, ${formatDay(p.decisionDate)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}{" "}
      <CitingCases citing={citing} />{" "}
      {until ? (
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          The PERM must be filed, or recruitment started, before the determination expires. Every later date is
          arithmetic on this one, and the{" "}
          <IntentLink href="/tools/perm-deadline-calculator" className="link">
            deadline calculator
          </IntentLink>{" "}
          works them out.
        </p>
      ) : null}
    </PageSection>
  );
}

/** The result as one line to share: the status and its day, never the case number. */
function shareWords(status: string, when: string, day: string) {
  const line = `A DOL wage request: ${prettyStatus(status)}, ${when}. ${SITE_URL}/pwd-cases`;
  const spec = dolStatusSpec({ kicker: "DOL wage request", status: prettyStatus(status), when });
  return (
    <ShareLine
      quiet
      className="mt-10"
      event="lookup_line_shared"
      line={line}
      day={day}
      picture={<LinePicture spec={spec} line={line} file="wage-request-status" event="lookup_line_shared" day={day} />}
    />
  );
}

export async function PwdLookup({ caseNumber }: { caseNumber: string }) {
  const [{ row, dolMiss }, disclosed, est, dayData, perms, line, detail, citing] = await Promise.all([
    // A failure to read our own table is also "could not settle it", never "no record".
    lookupPwdCaseOutcome(caseNumber).catch(softFail("PwdStatusResult.lookupPwdCaseOutcome", { row: null, dolMiss: "records" as const })),
    lookupPwdDetermination(caseNumber).catch(softFail("PwdStatusResult.lookupPwdDetermination", null)),
    getPwdEstimatorData().catch(softFail("PwdStatusResult.getPwdEstimatorData", null)),
    getPwdDayData().catch(softFail("PwdStatusResult.getPwdDayData", null)),
    // The PERM that followed, on its own index; a failure only drops the link.
    getPermsNamingPwd(caseNumber).catch(softFail<PermNamingPwd[]>("PwdStatusResult.getPermsNamingPwd", [])),
    // Where DOL really is in the line, by our own daily check; DOL's table trails it by weeks.
    getPwdLine(),
    // The determination's level, requirements and DOL's own expiration, which the shared row leaves out.
    getPwdDetail(caseNumber),
    // The LCAs and seasonal job orders citing it, on their own partial indexes; a failure only drops the links.
    casesCitingPwd(caseNumber).catch(softFail<CaseCitingPwd[]>("PwdStatusResult.casesCitingPwd", [])),
  ]);
  // No wage printed yet: what DOL will likely set, or likely set until its file prints it, from what it decided before
  // for the same employer and title. A withdrawn or denied request gets no wage, so it gets no estimate of one.
  const issued = row?.status.trim().toUpperCase() === "DETERMINATION ISSUED";
  const likely =
    row && !disclosed && (!row.isFinal || issued)
      ? await getPwdLikely(row.employerSlug ?? null, row.jobTitle ?? null, row.filingDate ?? null).catch(
          softFail("PwdStatusResult.getPwdLikely", null),
        )
      : null;
  // No decided PERM names it yet: the employer's PERM cases for the same job, filed after it (one is very
  // likely the one it supports). A failure only drops the section.
  const likelyPerms =
    perms.length === 0
      ? await getEmployerPermsForWageRequest(
          caseNumber,
          row?.employerSlug ?? disclosed?.employerSlug ?? null,
          row?.jobTitle ?? disclosed?.jobTitle ?? null,
          {
            status: row?.status ?? disclosed?.status ?? null,
            decided: disclosed?.decisionDate ?? null,
            filed: permFilingDay(row?.submittedDate, row?.filingDate) ?? disclosed?.receivedDate ?? null,
          },
        ).catch(softFail("PwdStatusResult.getEmployerPermsForWageRequest", null))
      : null;
  const likelyPermsSection = (
    <EmployerPermCasesForWage
      found={likelyPerms}
      employerName={row?.employerName ?? disclosed?.employerName ?? null}
      jobTitle={row?.jobTitle ?? disclosed?.jobTitle ?? null}
    />
  );
  // Every result ends with the lookup's box. The road holds a PERM job's wage request (P-100), never one for another
  // visa's job; the email is the same alert the answer offers, while there's something left to email about.
  const roadNumber = isPermWageRequest(caseNumber) ? cleanCarriedNumber(caseNumber) : null;
  // The answer above shows the email alert in every case that has one, and an action is offered once a page, so the
  // box offers the road.
  // One optional question, then the box.
  const followBox = (onRoad: boolean = true) => (
    <>
      <LookupQuestion source="pwd-case" className="mt-10" />{" "}
      <LookupFollowBox kind="pwd" carried={onRoad ? roadNumber : null} road={onRoad && roadNumber !== null} />
    </>
  );

  if (!row && disclosed) {
    // DOL's live endpoint has nothing (or did not answer) but the quarterly
    // file holds the decided record: show that, plainly labelled as the file.
    return (
      <div>
        <AnswerPanel
          {...statusVerdict(disclosed.status)}
          label={
            <>
              Wage request <span translate="no">{disclosed.caseNumber}</span>
            </>
          }
          source="From DOL's quarterly disclosure file, which lists decided requests only"
        >
          DOL decided this wage request:{" "}
          <b className="font-semibold" translate="no">
            {prettyStatus(disclosed.status)}
          </b>
          . DOL&apos;s live case system didn&apos;t return the number, so the record below is from the quarterly file.
        </AnswerPanel>
        <Determination d={disclosed} perms={perms} citing={citing} detail={detail} />
        {likelyPermsSection}
        <PageSection title="The record">
          <RecordList
            rows={[
              {
                label: "Employer",
                raw: true,
                value: disclosed.employerName ? (
                  <IntentLink href={`/pwd-cases?q=${encodeURIComponent(disclosed.employerName)}`} className="link">
                    {disclosed.employerName}
                  </IntentLink>
                ) : (
                  "Not given"
                ),
              },
              { label: "Job title", value: disclosed.jobTitle ?? "Not given", raw: !!disclosed.jobTitle },
            ]}
          />
        </PageSection>
        {disclosed.decisionDate
          ? shareWords(disclosed.status, `decided ${formatDay(disclosed.decisionDate)}`, disclosed.decisionDate.slice(0, 10))
          : null}{" "}
        {followBox()}
      </div>
    );
  }

  if (!row && isLookupGap(dolMiss)) {
    return (
      <div>
        <DolUnanswered caseNumber={caseNumber} label="Prevailing wage request" miss={dolMiss} watch="pwd" />
        {followBox()}
      </div>
    );
  }

  if (!row) {
    return (
      <div>
        <AnswerPanel
          verdict="No record"
          direction="flat"
          label={
            <>
              Wage request <span translate="no">{caseNumber}</span>
            </>
          }
          actions={
            <div className="mt-6 border-t border-foreground/10 pt-6">
              <WatchThisNumber caseNumber={caseNumber} program="pwd" variant="inline" />
            </div>
          }
        >
          DOL&apos;s case system holds nothing under this number. The number may be a typo, a filing from the last day, or a
          number from before DOL&apos;s current system. Check it on{" "}
          <a target="_blank" href="https://flag.dol.gov/case-status-search" className="link" rel="noopener">
            DOL&apos;s own case status page
          </a>
          , or find the request by employer on the{" "}
          <IntentLink href="/pwd-cases" className="link">
            wage request search
          </IntentLink>
          .
        </AnswerPanel>
        {followBox()}
      </div>
    );
  }

  const month = row.filingDate?.slice(0, 7) ?? null;
  const h1bJob = isH1bWageRequest(row.caseNumber);
  const notPerm = isOtherVisaRequest(row);
  const h1bMonth = h1bJob && !row.isFinal ? dolPwdQueue(await getProcessingTimes().catch(softFail("PwdStatusResult.getProcessingTimes", null)), "H-1B") : null;
  // THE WAGE-REQUEST ESTIMATE (D6, estimatePwdDetermination): for a PERM request still in line, the day rule (the
  // requests in process filed before it over DOL's pace a working day, counted in the days DOL works); DOL's month
  // table's month when the count is missing or stale; the table's counts for the figures below.
  const today = easternDay();
  const determination = pwdCaseDetermination(row, { est, dayData, today });
  const estimate = determination?.table || null;
  const day = determination?.day || null;
  // DOL's line has passed it: about half of those came in the next two weeks, so it's told how long it has waited and no day.
  const passed = day?.passed === true;
  const dated = passed ? null : day;
  const fallbackMonth = determination?.fallbackMonth || null;

  const pending = !row.isFinal;
  const upper = row.status.toUpperCase();
  // What the word means, from the one dictionary of DOL's status words.
  const statusSummary = PWD_STATUSES.find((e) => e.status === upper.trim())?.summary ?? "";
  const issuedNow = ISSUED.test(upper);
  // DOL's submitted time is in UTC, so an evening filing prints the next day there: its Eastern day is the filing day.
  const filedDay = permFilingDay(row.submittedDate, row.filingDate?.slice(0, 10));
  const filed = formatDay(filedDay);
  const oews = est?.frontier?.oewsMonth ?? null;
  // Decided in DOL's live record, its own determination day not out yet.
  const undated = row.isFinal && !detail?.determinedOn && !disclosed?.decisionDate;
  const seen = undated ? await getSeenDecision("pwd", row.caseNumber, row.status) : null;
  // Issued and still good: what's left to watch for is the PERM case that may follow it.
  const expires = validUntil(detail?.determinedOn ?? disclosed?.decisionDate ?? null);
  const matchWatch = pwdMatchWindowOpen({
    issued: !pending && issuedNow,
    permJob: !notPerm && isPermWageRequest(row.caseNumber),
    expires,
    today,
    permsNaming: perms.length,
  });

  // DOL's day dates the status its file records, never one the request moved to since.
  const ownDay = detail?.determinedOn ?? disclosed?.decisionDate;
  const statusRow = { ...row, decidedOn: ownDay && sameDecision(row.status, disclosed?.status ?? "DETERMINATION ISSUED") ? ownDay : null };
  const span = row.isFinal ? decidedSpan(filedDay, statusRow.decidedOn, seen?.day) : null;
  const held = statusDates(statusRow);
  const shared = held.since
    ? { day: held.since, when: `since ${formatDay(held.since)}${held.sinceOrEarlier ? " or earlier" : ""}` }
    : held.checked
      ? { day: held.checked, when: `as DOL showed it on ${formatDay(held.checked)}` }
      : null;

  return (
    <div>
      <AnswerPanel
        {...(pending ? { verdict: "Waiting" } : statusVerdict(row.status))}
        label={
          <>
            Wage request <span translate="no">{row.caseNumber}</span>
          </>
        }
        lead={
          pending && !notPerm && passed && filedDay ? (
            <AnswerDate
              label="Wage determination"
              date={`Waiting since ${formatDay(filedDay)}`}
              near={{ w: null, stage: "late", today }}
              note={`${formatInt(daysBetween(filedDay, today))} days so far. ${PWD_PASSED_LINE}`}
            />
          ) : pending && !notPerm && (dated || fallbackMonth) ? (
            <AnswerDate
              label={dated ? "Likely determined around" : "Likely determined in"}
              date={dated ? formatDay(dated.date) : formatMonth(fallbackMonth!)}
              near={dated ? { w: pwdExpected(dated), today } : undefined}
              note={
                <a href="#wage-queue" className="link inline-flex min-h-11 items-center">
                  How this is worked out
                </a>
              }
            />
          ) : undefined
        }
        source={span && !span.own ? undefined : statusSourceLine(statusRow, formatDay)}
        picture={span ? <DecidedPath span={span} status={row.status} /> : undefined}
        pictureFirst
        actions={
          pending ? (
            <AnswerNext caseNumber={row.caseNumber} program="pwd" />
          ) : matchWatch ? (
            <div className="-mx-5 border-l-4 border-primary bg-tint px-5 py-5 sm:mx-0">
              <WatchThisNumber caseNumber={row.caseNumber} program="pwd" variant="inline" afterIssue expires={expires} />
            </div>
          ) : undefined
        }
      >
        DOL&apos;s status for this wage request is{" "}
        <b className="font-semibold" translate="no">
          {prettyStatus(row.status)}
        </b>
        .{filed && !span ? ` It was filed ${filed}.` : ""}{" "}
        {/* "In process" under a date says itself; any other word keeps what it means. */}
        {pending && !notPerm && (dated || fallbackMonth) && upper.trim() === "IN PROCESS" ? "" : statusSummary}
        {pending && !notPerm && line
          ? ` DOL is deciding requests filed ${longDate(line.day)}, by our check of DOL's records.`
          : pending && !notPerm && oews
            ? ` DOL is working requests received in ${formatMonth(oews)} where the wage comes from the OEWS survey.`
            : ""}{" "}
        {undated ? <SeenDecision status={row.status} seen={seen} filedOn={filedDay} drawn={span !== null} /> : null}
      </AnswerPanel>{" "}
      {!notPerm ? (
        <AddToMyCases
          record={{
            caseNumber: row.caseNumber,
            ...(row.employerName ? { employer: row.employerName } : {}),
            ...(row.jobTitle ? { title: row.jobTitle } : {}),
            ...(filedDay ? { filed: filedDay } : {}),
            outcome: row.status,
            ...wageRequestFileFacts(disclosed, detail),
          }}
        />
      ) : null}

      {notPerm ? (
        <p className="mt-6 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {h1bJob
            ? `This request is for ${/^(?:H-?1B|E-?3)/i.test(row.visaType ?? "") ? `an ${row.visaType}` : "an H-1B, H-1B1 or E-3"} job, which DOL works apart from PERM's.`
            : `DOL tags this request as ${row.visaType}, which DOL works apart from PERM's.`}
          {h1bMonth?.month
            ? ` By DOL's own table${h1bMonth.asOf ? ` of ${formatAsOf(h1bMonth.asOf) ?? h1bMonth.asOf}` : ""}, DOL is on requests filed in ${formatMonth(h1bMonth.month)} where the wage comes from DOL's OEWS survey.`
            : ""}
        </p>
      ) : null}

      {disclosed ? <Determination d={disclosed} perms={perms} citing={citing} detail={detail} /> : null}
      {likely ? <PwdLikelySection likely={likely} issued={issued} jobTitle={row.jobTitle ?? null} state={null} /> : null}
      {likelyPermsSection}

      {pending && !notPerm ? (
        <PageSection id="wage-queue" title="Where this request sits in DOL's wage queue">
          {line ? (
            <p className="max-w-2xl text-base leading-relaxed text-soft">
              By our check of DOL&apos;s case status on {longDate(line.asOf)}, DOL is deciding requests filed{" "}
              {longDate(line.day)}: {sharePct(line.decidedShare)} of that day&apos;s {formatInt(line.filed)} PERM requests have left DOL&apos;s line.
            </p>
          ) : null}{" "}
          {oews ? (
            <p className="max-w-2xl text-base leading-relaxed text-soft">
              {line ? "DOL's own table, as of " : "As of "}
              {formatAsOf(est?.asOf ?? null) ?? est?.asOf}, {line ? "is on" : "DOL is working"} requests received in{" "}
              {formatMonth(oews)} where the wage comes from the OEWS survey
              {est?.frontier?.nonOewsMonth ? `, and ${formatMonth(est.frontier.nonOewsMonth)} where it doesn't` : ""}
              . A case record doesn&apos;t say which line this one is in.
            </p>
          ) : (
            <p className="text-base text-soft">
              DOL&apos;s current queue position didn&apos;t load. The{" "}
              <IntentLink href="/tools/pwd-calculator" className="link">
                PWD queue calculator
              </IntentLink>{" "}
              has it.
            </p>
          )}{" "}
          {estimate && month ? (
            <FigureRow className="mt-6">
              <Figure kind="measured"
                label={`Requests ahead of ${formatMonth(month)}`}
                icon={<QueueIcon weight="bold" className="text-primary-text" />}
                value={formatInt(estimate.requestsAhead)}
              />
              {/* DOL's table runs to its as-of month: a later month has no row yet, and a 0 would read as nobody else filing then. */}
              {monthInDolTable(month, est?.asOf ?? null) ? (
                <Figure kind="measured"
                  label="Received the same month"
                  icon={<CalendarBlankIcon weight="bold" className="text-primary-text" />}
                  value={formatInt(estimate.requestsSameMonth)}
                />
              ) : null}
            </FigureRow>
          ) : null}{" "}
          {dated ? (
            <p className="mt-6 max-w-2xl text-base leading-relaxed text-soft">
              The likely range: <b className="font-semibold text-foreground">{formatDay(dated.earliest)}</b> to{" "}
              <b className="font-semibold text-foreground">{formatDay(dated.latest)}</b>.
            </p>
          ) : null}{" "}
          {dated ? (
            <p className="mt-2 text-base leading-relaxed text-soft">
              Past ones are graded on the{" "}
              <IntentLink href="/estimate-scorecard" className="link">
                estimate scorecard
              </IntentLink>
              .
            </p>
          ) : null}{" "}
          {/* How the date and its range are made waits in a fold under them, word for word. */}
          <FinePrint summary="How this is worked out" className="mt-3">
            {dated ? (
              <p>
                {dated.rangeFrom === "measured"
                  ? "Going by how far recent determinations landed from their dates, between "
                  : "At DOL's fastest and slowest recent weeks, between "}
                <b className="font-semibold text-foreground">{formatDay(dated.earliest)}</b> and{" "}
                <b className="font-semibold text-foreground">{formatDay(dated.latest)}</b>.{" "}
                {formatInt(dated.requestsAhead)} PERM wage requests filed before this one are still in process, and DOL
                has been finishing about {formatInt(Math.round(dated.pace))} on each working day (weekdays
                that aren&apos;t federal holidays or days off by executive order).
                {dayData?.tested
                  ? ` Tested on ${formatInt(dayData.tested.decided)} requests DOL has since decided, the date was ${
                      dayData.tested.typicalMissDays === 0
                        ? "typically the day DOL decided them"
                        : `typically ${dayData.tested.typicalMissDays} ${dayData.tested.typicalMissDays === 1 ? "day" : "days"} off`
                    }${dayData.tested.within7Share !== null ? `, and ${sharePct(dayData.tested.within7Share)} were within a week` : ""}.`
                  : ""}
              </p>
            ) : null}{" "}
            <p>
              An estimate only, assuming DOL keeps clearing requests at the recent rate. The{" "}
              <IntentLink href="/tools/pwd-calculator" className="link">
                PWD queue calculator
              </IntentLink>{" "}
              shows the same figures for any month.
            </p>
          </FinePrint>
        </PageSection>
      ) : null}

      <PageSection title="The record" lede="As DOL shows the request.">
        <RecordList
          rows={[
            {
              label: "Employer",
              raw: true,
              value: row.employerName ? (
                <IntentLink href={`/pwd-cases?q=${encodeURIComponent(row.employerName)}`} className="link">
                  {row.employerName}
                </IntentLink>
              ) : (
                "Not given"
              ),
            },
            { label: "Job title", value: row.jobTitle ?? "Not given", raw: !!row.jobTitle },
            { label: "Case number", value: row.caseNumber, raw: true, mono: true },
            {
              label: "Filed with DOL",
              raw: true,
              value:
                filed && filedDay && !notPerm ? (
                  <>
                    {filed}{" "}
                    <IntentLink href={`/pwd-cases?filed=${filedDay}`} className="link inline-flex min-h-11 items-center">
                      Requests filed the same day
                    </IntentLink>
                  </>
                ) : (
                  (filed ?? "Unknown")
                ),
            },
            ...statusRecordRows(statusRow, formatDay),
          ]}
        />
      </PageSection>

      {/* The broader signal: hear when DOL reaches this filing month. Same
          machinery as the calculator page's form, same PWD queues; the source
          tag says which page asked. */}
      {pending && (!notPerm || h1bJob) ? (
        <PageSection title="Or hear when DOL reaches this month" lede="One email when DOL's wage queue gets to your filing month.">
          <QueueAlert source="pwd-status" defaultMonth={filedDay?.slice(0, 7)} queue={h1bJob ? "h1b-oews" : "pwd-oews"} allowPwdChoice bare />
        </PageSection>
      ) : null}

      {row.isFinal && !disclosed ? (
        <p className="mt-6 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          The wage DOL set isn&apos;t in the live record. The wage arrives in the next quarterly disclosure file, which this page reads as soon as DOL publishes.
        </p>
      ) : null}

      {row.isFinal ? (
        <PageSection title="What comes next">
          <p className="max-w-2xl text-base leading-relaxed text-soft">
            With the wage set, the employer recruits, then files the PERM. That gets its own G- case number. Once
            filed, the{" "}
            <IntentLink href="/perm-cases" className="link">
              PERM case search
            </IntentLink>{" "}
            finds the request by employer, usually within a day.
          </p>
        </PageSection>
      ) : null}

      {shared ? shareWords(row.status, shared.when, shared.day) : null}{" "}
      {followBox(!notPerm)}
    </div>
  );
}
