"use client";

import { useMemo } from "react";
import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { eta9089Filed } from "@convex/lib/perm/filed";
import { recruitmentReport } from "@convex/lib/perm/recruitment/applicantReport";
import { caseRecruitmentSteps } from "@convex/lib/perm/recruitment/steps";
import { ApplicantLog } from "./recruitment/ApplicantLog";
import { RecruitmentProof } from "./recruitment/RecruitmentProof";
import { RecruitmentReportCard } from "./recruitment/RecruitmentReportCard";
import { SameMonthLine } from "./recruitment/SameMonthLine";
import { ShareWithClient } from "./recruitment/ShareWithClient";
import { format, parseISO, differenceInDays } from "date-fns";
import { ChartBarIcon, CheckIcon, ClockIcon, FileTextIcon, FlagIcon, NewspaperIcon, PencilSimpleIcon, UsersIcon, WarningIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { getMethodLabel } from "@/lib/recruitment";
import { countBusinessDays, isBusinessDay, getFederalHolidays, getFirstRecruitmentDate, getLastRecruitmentDate, getReadyToFileDate, cantFileLine, pwdBearingFromCase, recruitmentStanding, secondAdInJournal } from "@/lib/perm";
import { andList } from "@/lib/describe";
import { readerToday } from "@/lib/readerToday";
import { buildEditUrl, buildEditSectionUrl } from "@/lib/cases/editDeepLinks";
import { BEGAN_INSIDE_RULE, PWD_LIMITED_RULE, QUIET_PERIOD_RULE, recruitmentBeginRule, recruitmentCompleteRule } from "@/lib/cases/dateRules";
import { RuleHint } from "./RuleHint";
import type { CaseDetailData } from "./case-detail-types";
import { fmtISODate, fmtISOShort, computeWindowStatus } from "./case-detail-utils";
import { WindowCard } from "./WindowCard";
import { CardEditLink } from "./CardEditLink";
import { FactButtons } from "./Fact";
import { US_STATES } from "@/components/forms/sections/recruitment-section.constants";
import { keepWhole } from "@/components/ui/keep-whole";
import { ShowAll } from "@/components/ui/show-all";

// NOF mini-calendar using central business day logic from @/lib/perm
function NOFMiniCalendar({ start, end }: { start: string; end: string }) {
  const startD = parseISO(start);
  const endD = parseISO(end);
  const startMonth = new Date(startD.getFullYear(), startD.getMonth(), 1);
  const endMonth = new Date(endD.getFullYear(), endD.getMonth(), 1);
  const months: Date[] = [];
  const cur = new Date(startMonth);
  while (cur <= endMonth) {
    months.push(new Date(cur));
    cur.setMonth(cur.getMonth() + 1);
  }
  const HDRS = ["M","T","W","T","F","S","S"];

  // Build holiday lookup for all months in range
  const holidaysByYear = new Map<number, Map<string, string>>();
  for (const m of months) {
    const yr = m.getFullYear();
    if (!holidaysByYear.has(yr)) {
      const hols = getFederalHolidays(yr);
      holidaysByYear.set(yr, new Map(hols.map(h => [h.date, h.name])));
    }
  }

  function getDayInfo(d: Date): { cls: string; tooltip?: string } {
    const dateStr = format(d, "yyyy-MM-dd");
    const dayOfWeek = d.getDay();
    const isWknd = dayOfWeek === 0 || dayOfWeek === 6;
    const inRange = d >= startD && d <= endD;
    const bizDay = isBusinessDay(dateStr);
    const holName = holidaysByYear.get(d.getFullYear())?.get(dateStr);
    const dayName = dayOfWeek === 0 ? "Sunday" : dayOfWeek === 6 ? "Saturday" : "";

    // Business day within posting range — posted
    if (inRange && bizDay) {
      return { cls: "nof-day posted", tooltip: `Posted, ${format(d, "MMM d")}` };
    }

    // Weekend (may also be a holiday — combine both reasons)
    if (isWknd) {
      const reasons = [dayName];
      if (holName) reasons.push(holName);
      return { cls: "nof-day weekend", tooltip: reasons.join(", ") };
    }

    // Weekday holiday: not a business day, so it's greyed like a weekend, in the posting period or out of it.
    if (holName) {
      return {
        cls: "nof-day weekend",
        tooltip: `${holName} (Holiday)`,
      };
    }

    // Outside posting period
    if (!inRange) {
      return { cls: "nof-day outside", tooltip: "Outside posting period" };
    }

    return { cls: "nof-day" };
  }

  // The weekday holidays inside the posting. The line under the calendar names them and the weekends, because a day's
  // own reason shows only under a pointer.
  const skipped = [...holidaysByYear.values()]
    .flatMap((year) => [...year])
    .filter(([day]) => day >= start && day <= end && ![0, 6].includes(parseISO(day).getDay()) && !isBusinessDay(day))
    .sort(([a], [b]) => a.localeCompare(b));

  return (
    <>
    <div className="nof-months">
      {months.map((m) => {
        const yr = m.getFullYear();
        const mo = m.getMonth();
        const daysInMonth = new Date(yr, mo + 1, 0).getDate();
        const firstDow = (new Date(yr, mo, 1).getDay() + 6) % 7; // Monday=0
        const label = format(m, "MMM yyyy");
        return (
          <div key={label}>
            <div className="nof-month-label">{label}</div>
            <div className="nof-calendar">
              {HDRS.map((h, i) => <div key={i} className="nof-hdr">{h}</div>)}
              {Array.from({ length: firstDow }, (_, i) => <div key={`e${i}`} className="nof-day empty">&nbsp;</div>)}
              {Array.from({ length: daysInMonth }, (_, i) => {
                const day = new Date(yr, mo, i + 1);
                const info = getDayInfo(day);
                return (
                  <div
                    key={i + 1}
                    className={info.cls}
                    {...(info.tooltip ? { "data-tooltip": info.tooltip } : {})}
                  >
                    {i + 1}
                    {info.tooltip ? <span className="sr-only">, {info.tooltip}</span> : null}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>{" "}
    <p className="mt-3 text-center text-sm text-muted-foreground">
      {skipped.length > 0
        ? `Weekends don't count, and neither ${skipped.length === 1 ? "does" : "do"} ${andList(skipped.map(([day, name]) => `${name} (${fmtISOShort(day)})`))}.`
        : "Weekends don't count."}
    </p>
    </>
  );
}

const PROJECTED_DATES = "Based on current dates. Complete all recruitment activities for final dates.";
const FINAL_DATES = "Recruitment complete. Dates are final.";

interface RecruitmentTabProps {
  caseData: CaseDetailData;
  /** Upload a file into a recruitment step's proof slot; resolves to the reason it failed, or null. */
  onUpload?: (file: File, category: "recruitment", step: string) => Promise<string | null>;
}

export function RecruitmentTab({ caseData, onUpload }: RecruitmentTabProps) {
  // The applicant log, read once for the log, the report and the summary's count.
  const applicants = useQuery(api.recruitmentApplicants.listForCase, { caseId: caseData._id });
  const steps = useMemo(() => caseRecruitmentSteps(caseData), [caseData]);
  const report = useMemo(() => recruitmentReport(caseData, applicants ?? []), [caseData, applicants]);
  // The log's count once it has entries; the number typed in the case form before the log existed otherwise.
  const applicantCount = applicants?.length ? applicants.length : caseData.recruitmentApplicantsCount;
  const hasJobOrder = !!caseData.jobOrderStartDate;
  const hasSundayAds = !!caseData.sundayAdFirstDate;
  const hasNOF = !!caseData.noticeOfFilingStartDate;
  const methods = caseData.additionalRecruitmentMethods || [];

  // Use canonical recruitment date functions from @/lib/perm
  const journalAd = secondAdInJournal(caseData);
  const secondPublication = journalAd ? caseData.sundayAdJournalName || "Professional journal" : caseData.sundayAdNewspaper;
  const recruitStartDate = getFirstRecruitmentDate(caseData);
  const recruitEndDate = getLastRecruitmentDate(caseData, caseData.isProfessionalOccupation ?? false);
  // A date can be entered ahead of its day, so nothing is done until the day is over: a posting or an order runs through
  // its last day, an ad is out on its own.
  const today = readerToday();
  const ended = (last: string | null | undefined) => !!last && last < today;
  const out = (day: string | null | undefined) => !!day && day <= today;
  // Every step over, the last additional one included: it may run inside the quiet period, so it's left out of the
  // window's dates and still has to end.
  const { over: recruitmentComplete, overOn: recruitmentOver, finishBy: recruitWindow, noDayToFile } = recruitmentStanding(caseData, today);
  const noticeDays =
    caseData.noticeOfFilingStartDate && caseData.noticeOfFilingEndDate
      ? countBusinessDays(caseData.noticeOfFilingStartDate, caseData.noticeOfFilingEndDate)
      : null;

  // The window the edit page counts (RecruitmentDeadlineIndicator), from the same rules: before the first step, the wage
  // determination's own days, which recruitment has to begin inside; after it, the first step to the day recruitment
  // has to be complete by.
  const begun = !!recruitWindow && !!recruitStartDate && pwdBearingFromCase(caseData) !== "not-begun";
  const windowStart = begun ? recruitStartDate : caseData.pwdDeterminationDate;
  const windowEnd = begun ? recruitWindow.closes : caseData.pwdExpirationDate;
  const ws = computeWindowStatus(windowStart, windowEnd, {
    filed: eta9089Filed(caseData),
    filedLabel: caseData.eta9089FilingDate ? `ETA 9089 filed ${fmtISODate(caseData.eta9089FilingDate)}` : "ETA 9089 filed",
    done: begun && recruitmentComplete && recruitmentOver ? `Last step ended ${fmtISODate(recruitmentOver)}` : undefined,
  });

  // Which rule set the window the card shows.
  const windowRule = !begun
    ? caseData.pwdExpirationDate
      ? recruitmentBeginRule(caseData.pwdExpirationDate, today)
      : null
    : recruitWindow.isPwdLimited
      ? PWD_LIMITED_RULE
      : [recruitmentCompleteRule(), pwdBearingFromCase(caseData) === "began-inside" ? BEGAN_INSIDE_RULE : ""].filter(Boolean).join(" ");

  const readyToFile = noDayToFile ? null : getReadyToFileDate(caseData);
  const cantFile = cantFileLine(caseData);

  return (
    <div className="space-y-6">
      {/* Recruitment Window Card */}
      {ws && (
        <WindowCard
          ws={ws}
          title={begun ? "Recruitment window" : "Time to begin recruitment"}
          to={begun ? "to finish recruitment" : "to begin recruitment"}
          stageColor="var(--stage-recruitment)"
          startDate={windowStart}
          endDate={windowEnd}
          hint={
            windowRule ? (
              <RuleHint label="How the recruitment window is worked out">
                <p>{windowRule}</p>
              </RuleHint>
            ) : null
          }
        />
      )}

      {caseData.isSample ? null : <SameMonthLine began={recruitStartDate} />}

      {/* Recruitment Steps — 2x2 grid */}
      <div>
        <div className="recruit-grid">
          {/* Job Order */}
          <CardEditLink href={buildEditUrl(caseData._id, "jobOrderStartDate")} label="Edit the job order">
            <div className="detail-card">
              <div className="detail-card-head ch-rec">
                <h2 className="flex items-center gap-1.5">
                  <FlagIcon className="h-3.5 w-3.5" />
                  Job Order (SWA)
                </h2>
                {hasJobOrder && ended(caseData.jobOrderEndDate) && (
                  <span className="head-badge">
                    <CheckIcon className="h-2.5 w-2.5" /> Done
                  </span>
                )}
              </div>
              <div className="detail-card-body">
                {hasJobOrder ? (
                  <>
                    <div className="recruit-range-bar">
                      <span className="recruit-range-date">{fmtISOShort(caseData.jobOrderStartDate)}</span>
                      <div className="recruit-range-fill" style={{ background: "var(--stage-recruitment)" }} />
                      <span className="recruit-range-date">{fmtISODate(caseData.jobOrderEndDate)}</span>
                    </div>
                    <div className="recruit-range-meta">
                      {caseData.jobOrderStartDate && caseData.jobOrderEndDate && (
                        <span className="recruit-range-duration">
                          {differenceInDays(parseISO(caseData.jobOrderEndDate), parseISO(caseData.jobOrderStartDate))} days
                        </span>
                      )}
                      {caseData.jobOrderState && (
                        <span
                          style={{
                            fontSize: "0.875rem",
                            fontWeight: 700,
                            padding: "2px 8px",
                            border: "1px solid var(--border)",
                            background: "var(--muted)",
                          }}
                        >
                          {caseData.jobOrderState}
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="detail-empty-state">
                    <div className="detail-empty-state-title">Not started</div>
                    <div className="detail-empty-state-desc">Add the job order dates and they show here.</div>
                  </div>
                )}
                <FactButtons
                  caseData={caseData}
                  facts={[
                    { field: "jobOrderStartDate", label: "Job order start" },
                    { field: "jobOrderEndDate", label: "Job order end" },
                    { field: "jobOrderState", label: "State", kind: US_STATES },
                  ]}
                />
              </div>
            </div>
          </CardEditLink>

          {/* Sunday Ads */}
          <CardEditLink href={buildEditUrl(caseData._id, "sundayAdFirstDate")} label="Edit the Sunday ads">
            <div className="detail-card">
              <div className="detail-card-head ch-rec">
                <h2 className="flex items-center gap-1.5">
                  <NewspaperIcon className="h-3.5 w-3.5" />
                  {journalAd ? "Sunday ad and journal ad" : "Sunday ads"}
                </h2>
                {hasSundayAds && out(caseData.sundayAdFirstDate) && out(caseData.sundayAdSecondDate) && (
                  <span className="head-badge">
                    <CheckIcon className="h-2.5 w-2.5" /> Done
                  </span>
                )}
              </div>
              <div className="detail-card-body">
                {hasSundayAds || (journalAd && caseData.sundayAdSecondDate) ? (
                  <div>
                    {hasSundayAds && <div className="recruit-ad-entry">
                      <div className="recruit-ad-num">1</div>
                      <div className="min-w-0">
                        <div className="recruit-ad-date">{fmtISODate(caseData.sundayAdFirstDate)}</div>
                        {caseData.sundayAdNewspaper && (
                          <div className="recruit-ad-pub" title={caseData.sundayAdNewspaper}>{caseData.sundayAdNewspaper}</div>
                        )}
                      </div>
                    </div>}
                    {caseData.sundayAdSecondDate && (
                      <div className="recruit-ad-entry">
                        <div className="recruit-ad-num">{hasSundayAds ? 2 : 1}</div>
                        <div className="min-w-0">
                          <div className="recruit-ad-date">{fmtISODate(caseData.sundayAdSecondDate)}</div>
                          {secondPublication && (
                            <div className="recruit-ad-pub" title={secondPublication}>{secondPublication}</div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="detail-empty-state">
                    <div className="detail-empty-state-title">Not started</div>
                    <div className="detail-empty-state-desc">Add the Sunday ad dates and they show here.</div>
                  </div>
                )}
                <FactButtons
                  caseData={caseData}
                  facts={[
                    { field: "sundayAdFirstDate", label: "First Sunday ad" },
                    { field: "sundayAdSecondDate", label: journalAd ? "Journal ad" : "Second Sunday ad" },
                    { field: "sundayAdNewspaper", label: "Newspaper", kind: "text" },
                  ]}
                />
              </div>
            </div>
          </CardEditLink>

          {/* Notice of Filing */}
          <CardEditLink href={buildEditUrl(caseData._id, "noticeOfFilingStartDate")} label="Edit the notice of filing">
            <div className="detail-card">
              <div className="detail-card-head ch-rec">
                <h2 className="flex items-center gap-1.5">
                  <FileTextIcon className="h-3.5 w-3.5" />
                  Notice of filing
                </h2>
                {hasNOF && ended(caseData.noticeOfFilingEndDate) && (
                  <span className="head-badge">
                    <CheckIcon className="h-2.5 w-2.5" /> Done
                  </span>
                )}
              </div>
              <div className="detail-card-body">
                {hasNOF ? (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                    <div className="recruit-posting-info" style={{ marginBottom: 10, textAlign: "center" }}>
                      {noticeDays !== null ? (
                        <>
                          {noticeDays} business {noticeDays === 1 ? "day" : "days"},{" "}
                          <span className="whitespace-nowrap">{fmtISOShort(caseData.noticeOfFilingStartDate)}</span> to{" "}
                          <span className="whitespace-nowrap">{fmtISODate(caseData.noticeOfFilingEndDate)}</span>
                        </>
                      ) : (
                        <>Posted from {fmtISODate(caseData.noticeOfFilingStartDate)}</>
                      )}
                    </div>
                    {caseData.noticeOfFilingStartDate && caseData.noticeOfFilingEndDate && (
                      <NOFMiniCalendar start={caseData.noticeOfFilingStartDate} end={caseData.noticeOfFilingEndDate} />
                    )}
                  </div>
                ) : (
                  <div className="detail-empty-state">
                    <div className="detail-empty-state-title">Not started</div>
                    <div className="detail-empty-state-desc">Add the notice of filing dates and they show here.</div>
                  </div>
                )}
                <FactButtons
                  caseData={caseData}
                  facts={[
                    { field: "noticeOfFilingStartDate", label: "Posting start" },
                    { field: "noticeOfFilingEndDate", label: "Posting end" },
                  ]}
                />
              </div>
            </div>
          </CardEditLink>

          {/* Additional Methods */}
            <div className="detail-card">
              <div className="detail-card-head ch-rec">
                <h2 className="flex items-center gap-1.5">
                  <UsersIcon className="h-3.5 w-3.5" />
                  Additional methods
                </h2>{" "}
                <div className="flex items-center gap-2">
                  <span className="head-badge">{methods.length} / {caseData.isProfessionalOccupation ? Math.max(3, methods.length) : methods.length}</span>{" "}
                  {/* A link of its own: the card holds a button, which can't sit inside a link. */}
                  <Link href={buildEditSectionUrl(caseData._id, "recruitment")} className="icon-btn" title="Edit in case form" aria-label="Edit the additional methods">
                    <PencilSimpleIcon aria-hidden="true" />
                  </Link>
                </div>
              </div>
              <div className="detail-card-body" >
                {methods.length > 0 ? (
                  <ShowAll maxHeight="20rem">
                  {methods.map((method, i) => {
                  const hasDate = !!(method.date || method.startDate || (method.subEntries && method.subEntries.length > 0));
                  // Ticked once its last day is over; a date still ahead waits.
                  const methodDays = [method.date, method.startDate, ...(method.subEntries ?? []).map((e) => e.date)].filter((d): d is string => !!d);
                  const methodDone = hasDate && methodDays.every(out) && (!method.endDate || ended(method.endDate));
                  const dateDisplay = method.startDate && method.endDate
                    ? `${fmtISOShort(method.startDate)} to ${fmtISOShort(method.endDate)}`
                    : method.date
                      ? fmtISODate(method.date)
                      : null;
                  return (
                    <div key={i} className="recruit-row">
                      <div className={`recruit-icon ${methodDone ? "done" : "pending"}`}>
                        {methodDone ? (
                          <CheckIcon className="h-3.5 w-3.5" />
                        ) : (
                          <ClockIcon className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="recruit-info">
                        <div className="recruit-title" title={getMethodLabel(method.method)}>{getMethodLabel(method.method)}</div>
                        {method.description && (
                          <div className="recruit-detail" title={method.description}>{keepWhole(method.description)}</div>
                        )}
                        {method.subEntries && method.subEntries.length > 0 && (
                          <div className="recruit-sub-entries">
                            {method.subEntries.map((sub, j) => (
                              <div key={j} className="recruit-sub-entry">
                                {sub.date && <span className="recruit-sub-date">{fmtISODate(sub.date)}</span>}
                                {sub.description && <span className="recruit-sub-desc" title={sub.description}>{keepWhole(sub.description)}</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      {dateDisplay && (
                        <span className="recruit-date">{dateDisplay}</span>
                      )}
                    </div>
                  );
                })}
                  </ShowAll>
              ) : (
                <div className="detail-empty-state">
                  <div className="detail-empty-state-title">No methods</div>
                  <div className="detail-empty-state-desc">
                    {caseData.isProfessionalOccupation ? "Professional occupations require 3+ additional methods." : "Additional methods not required."}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Summary */}
      <div>
        <div className="detail-card">
          <div className="detail-card-head ch-muted">
            <h2 className="flex items-center gap-1.5">
              <ChartBarIcon className="h-3.5 w-3.5" />
              Summary
            </h2>
          </div>
          <div className="field-grid" style={{ padding: 0, borderBottom: "1px solid var(--border)" }}>
            <div className="field-cell">
              <div className="fc-label">Applicants</div>
              <div className="fc-val">{applicantCount || "-"}</div>
            </div>
            <div className="field-cell">
              <div className="fc-label flex items-center gap-1">
                Recruitment period{!recruitmentComplete && recruitStartDate && " (projected)"}
                {recruitStartDate && (
                  <RuleHint label="About the recruitment period" className={recruitmentComplete ? "text-primary-text" : "text-data-warn-ink"}>
                    <p>{recruitmentComplete ? FINAL_DATES : PROJECTED_DATES}</p>
                  </RuleHint>
                )}
              </div>
              <div className="fc-val tabular-nums">
                {recruitStartDate && recruitEndDate
                  ? `${fmtISOShort(recruitStartDate)} to ${fmtISOShort(recruitmentOver ?? recruitEndDate)}`
                  : "-"}
              </div>
            </div>
            <div className="field-cell">
              <div className="fc-label flex items-center gap-1">
                Ready to file{!recruitmentComplete && recruitEndDate && " (projected)"}
                {recruitEndDate && (
                  <RuleHint label="How the first day to file is worked out" className={recruitmentComplete ? "text-primary-text" : "text-data-warn-ink"}>
                    <p>{QUIET_PERIOD_RULE}</p>{" "}
                    <p>{recruitmentComplete ? FINAL_DATES : PROJECTED_DATES}</p>
                  </RuleHint>
                )}
              </div>
              <div className="fc-val tabular-nums">
                {noDayToFile ? "No day on these dates" : fmtISODate(readyToFile)}
              </div>
            </div>
          </div>
          {cantFile ? (
            <div className="detail-status-bar">
              <WarningIcon aria-hidden="true" className="h-4 w-4 shrink-0 text-data-bad-ink" />
              <span>{cantFile}</span>
            </div>
          ) : null}
          {(caseData.recruitmentNotes || caseData.recruitmentSummaryCustom) && (
            <div style={{ padding: "16px 20px" }}>
              <div style={{ fontSize: "0.875rem", color: "var(--muted-foreground)", marginBottom: 6 }}>Result</div>
              <ShowAll maxHeight="6.2em" className="text-sm leading-[1.55] whitespace-pre-line">
                {caseData.recruitmentSummaryCustom || caseData.recruitmentNotes}
              </ShowAll>
            </div>
          )}
        </div>
      </div>

      <ApplicantLog caseId={caseData._id} applicants={applicants} steps={steps} typedCount={caseData.recruitmentApplicantsCount ?? undefined} />
      {onUpload ? (
        <RecruitmentProof
          caseId={caseData._id}
          steps={steps}
          documents={(caseData.documents ?? []).map((d) => ({ id: d.id, name: d.name, url: d.url, ...(d.step ? { step: d.step } : {}) }))}
          filingWindowOpens={(!noDayToFile && caseData.filingWindowOpens) || null}
          filed={eta9089Filed(caseData)}
          onUpload={onUpload}
        />
      ) : null}
      <RecruitmentReportCard
        report={report}
        applicants={applicants ?? []}
        documents={(caseData.documents ?? []).map((d) => ({ name: d.name, url: d.url, mimeType: d.mimeType, category: d.category ?? null, step: d.step ?? null }))}
        employer={caseData.employerName ?? null}
        position={caseData.positionTitle ?? null}
        caseNumber={caseData.caseNumber ?? null}
      />
      <ShareWithClient caseId={caseData._id} />
    </div>
  );
}
