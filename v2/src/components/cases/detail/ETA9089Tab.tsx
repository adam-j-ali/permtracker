"use client";

import { LATER_DECISION_LABELS, laterDecisionOffered } from "@convex/lib/laterDecisions";
import { BALCA_DECIDED } from "@convex/lib/perm/calculators/denialReview";
import { eta9089Filed } from "@convex/lib/perm/filed";
import { SUPERVISED_LABELS } from "@convex/lib/dolReviewSteps";
import { dolReviewDeadlineDate } from "@convex/lib/perm/deadlines/dolReviewDeadlines";
import { auditAnswerDue, auditAsOne, openAudit, requestsWithAuditAnswer } from "@convex/lib/perm/deadlines/auditAnswer";
import type { ReactNode } from "react";
import { ClockIcon, FileTextIcon } from "@phosphor-icons/react";
import { easternDay } from "@/lib/time";
import { FILING_WINDOW_WAIT_DAYS, cantFileLine, denialReviewDeadline, denialStanding, getReadyToFileDate, isRecruitmentComplete, pwdFilingLimitFromCase, recruitmentStanding } from "@/lib/perm";
import { FILING_WINDOW_RULE, FILING_WINDOW_RULE_LIMITED } from "@/lib/cases/dateRules";
import { DolStepNow, dolStepStatus } from "./DolStepNow";
import { PermReviewsAsk } from "./PermReviewsAsk";
import { RuleHint } from "./RuleHint";
import { buildEditUrl, buildEditSectionUrl } from "@/lib/cases/editDeepLinks";
import type { CaseDetailData } from "./case-detail-types";
import { fmtISODate, fmtISOShort, computeWindowStatus } from "./case-detail-utils";
import { WindowCard } from "./WindowCard";
import { ResponseEntryGrid } from "./ResponseEntryGrid";
import { PublicNumber } from "./PublicNumber";
import { dolCasePageHref } from "@/lib/cases/publicLinks";
import { LayoffCheckCard } from "./LayoffCheckCard";
import { CardEditLink } from "./CardEditLink";
import { StepNotStarted } from "./StepNotStarted";
import { Fact } from "./Fact";
import type { LookupEmployer } from "@/lib/api/employerLookup";

/**
 * The status line of an ETA 9089 not filed yet, on DOL's day (Eastern), where it's filed: what's left of recruitment, when the window
 * opens, that it's open and the last day to file, or that it closed. It read "Recruitment must be completed first"
 * under every unfiled case, finished recruitment and an open window included.
 */
export function notFiledLine(opens: string | undefined, closes: string | undefined, today: string = easternDay(), ready: string | undefined = opens): ReactNode {
  const day = (iso: string) => <strong className="whitespace-nowrap text-foreground">{fmtISODate(iso)}</strong>;
  if (!opens || !closes) return "Awaiting filing. Recruitment must be completed first.";
  if (ready && ready > opens && today < ready) return <>Ready to file from {day(ready)}, the day after the last recruitment step ends.</>;
  if (today < opens) return <>Recruitment is done. Ready to file from {day(opens)}, when the {FILING_WINDOW_WAIT_DAYS}-day quiet period ends.</>;
  if (today <= closes) return <>The filing window is open. File by {day(closes)}.</>;
  return <>The filing window closed {day(closes)}.</>;
}

/** The status line of a filed ETA 9089 with no decision: the audit first, when DOL sent one, then the wait. */
export function filedLine(auditDue: string | undefined, answered: string | null | undefined, today: string = easternDay()): ReactNode {
  const day = (iso: string) => <strong className="whitespace-nowrap text-foreground">{fmtISODate(iso)}</strong>;
  if (auditDue) return <>ETA 9089 filed and under audit. The answer {auditDue < today ? "was" : "is"} due {day(auditDue)}.</>;
  if (answered) return <>ETA 9089 filed. Audit answered {day(answered)}. Awaiting DOL decision.</>;
  return "ETA 9089 filed. Awaiting DOL decision.";
}

/** DOL's own word for the step (DolStepNow). */
const SUPERVISED = "SUPERVISED RECRUITMENT";

interface ETA9089TabProps {
  caseData: CaseDetailData;
  filingWindowOpens?: string;
  filingWindowCloses?: string;
  /** The employer's public page, when its name matches exactly (useEmployerPage), for the layoff check. */
  employer?: LookupEmployer | null;
}

export function ETA9089Tab({
  caseData,
  filingWindowOpens: waitOver,
  filingWindowCloses,
  employer = null,
}: ETA9089TabProps) {
  // The window from the first day the filing can go in: a posting still up when the wait ends holds it.
  const filingWindowOpens = waitOver && getReadyToFileDate(caseData, waitOver);
  // An audit logged as a request too: one letter, its day and its answer the same in both places.
  const rfiEntries = requestsWithAuditAnswer(caseData);
  const audited = auditAsOne(caseData);
  const audit = openAudit(caseData, easternDay());

  // Filing window only shown if recruitment is complete (or ETA already filed)
  const recruitDone = isRecruitmentComplete(caseData);
  const isFiled = eta9089Filed(caseData);
  // Dates that leave no day between the first to file and the last make no window to draw.
  const { noDayToFile } = recruitmentStanding(caseData);
  const showFilingWindow = (recruitDone || isFiled) && !noDayToFile && !!filingWindowOpens && !!filingWindowCloses;
  const cantFile = cantFileLine(caseData);

  // Filing window calc
  const ws = showFilingWindow
    ? computeWindowStatus(filingWindowOpens, filingWindowCloses, { filed: isFiled, filedLabel: caseData.eta9089FilingDate ? `ETA 9089 filed ${fmtISODate(caseData.eta9089FilingDate)}` : "ETA 9089 filed", today: easternDay() })
    : null;

  // The window ends on the determination's expiry: that's the rule to say.
  const pwdSetTheClose = !!pwdFilingLimitFromCase(caseData) && filingWindowCloses === caseData.pwdExpirationDate;

  const isCertified = !!caseData.eta9089CertificationDate;
  // A certification after a denial is a reversal, and the certification counts.
  // Where it stands, by the case's dates or DOL's record (calculators/denialReview.ts).
  const denialStep = denialStanding(caseData);
  const reviewDue = denialReviewDeadline(caseData);
  const isDenied = !!denialStep && denialStep !== "certified";
  // Supervised recruitment: each request's answer, or the day it's due while DOL hasn't decided.
  const supervised = ([["supervised_ad_due", "supervisedAdSentDate", "supervisedAdDueDate"], ["supervised_report_due", "supervisedReportSentDate", "supervisedReportDueDate"]] as const).flatMap(
    ([type, sent, dueField]) => {
      const due = isCertified || isDenied ? undefined : dolReviewDeadlineDate(type, caseData);
      return caseData[sent] ? [{ label: SUPERVISED_LABELS[sent], day: caseData[sent] }] : due ? [{ label: SUPERVISED_LABELS[dueField], day: due }] : [];
    },
  );
  const dolStatus = isCertified ? null : dolStepStatus(caseData);
  // The case's own letter places it at supervised recruitment until DOL's status says otherwise.
  const underSupervision = !!caseData.supervisedNoticeDate && !isCertified && !isDenied && !audit && (dolStatus ?? SUPERVISED) === SUPERVISED;

  // Nothing typed about the form yet: the card says what goes on it in place of a grid of dashes.
  const notStarted =
    !isFiled && !isCertified && !isDenied && !caseData.eta9089CaseNumber && !caseData.eta9089AuditDate && !caseData.supervisedNoticeDate && supervised.length === 0;

  return (
    <div className="space-y-6">
      {/* Filing Window Card — only shown when recruitment is complete or ETA already filed */}
      {ws && (
        <WindowCard
          ws={ws}
          title="ETA 9089 filing window"
          to="to file the ETA 9089"
          stageColor="var(--stage-eta9089)"
          startDate={filingWindowOpens}
          endDate={filingWindowCloses}
          hint={
            <RuleHint label="How the filing window is worked out">
              <p>{pwdSetTheClose ? FILING_WINDOW_RULE_LIMITED : FILING_WINDOW_RULE}</p>
            </RuleHint>
          }
        />
      )}

      {/* ETA Form 9089 Card */}
      <div>
        <CardEditLink href={buildEditUrl(caseData._id, "eta9089FilingDate")} label="Edit the ETA 9089">
          <div className="detail-card">
            <div className="detail-card-head ch-eta">
              <h2 className="flex items-center gap-1.5">
                <FileTextIcon className="h-3.5 w-3.5" />
                ETA Form 9089
              </h2>{" "}
              <span className="head-badge">
                {isCertified ? "Certified" : isDenied ? "Denied" : isFiled ? "Filed" : "Pending"}
              </span>
            </div>
            {notStarted ? (
              <StepNotStarted
                picture="queue"
                words="The ETA 9089 goes here: the filing day, the case number and DOL's decision."
                href={buildEditSectionUrl(caseData._id, "eta9089")}
              />
            ) : (
            <div className="field-grid">
              <Fact caseData={caseData} field="eta9089FilingDate" label="Filing date">
                <div className={`fc-val num ${!caseData.eta9089FilingDate ? "dim" : ""}`}>{fmtISODate(caseData.eta9089FilingDate)}</div>
              </Fact>
              <Fact caseData={caseData} field="eta9089CaseNumber" label="Case number" kind="number">
                <div className={`fc-val mono ${!caseData.eta9089CaseNumber ? "dim" : ""}`} title={caseData.eta9089CaseNumber || undefined} data-private><PublicNumber isPrivate value={caseData.eta9089CaseNumber} href={dolCasePageHref(caseData.eta9089CaseNumber)} /></div>
              </Fact>
              <Fact caseData={caseData} field="eta9089AuditDate" label="Audit letter date">
                <div className={`fc-val num ${!caseData.eta9089AuditDate ? "dim" : ""}`}>{fmtISODate(caseData.eta9089AuditDate)}</div>
              </Fact>
              {audited.eta9089AuditResponseDate || (auditAnswerDue(audited) && !isCertified && !isDenied) ? (
                <div className="field-cell">
                  <div className="fc-label">{audited.eta9089AuditResponseDate ? "Audit answered" : "Audit answer due"}</div>{" "}
                  <div className="fc-val num">{fmtISODate(audited.eta9089AuditResponseDate || auditAnswerDue(audited))}</div>
                </div>
              ) : null}
              {caseData.supervisedNoticeDate ? (
                <Fact caseData={caseData} field="supervisedNoticeDate" label={SUPERVISED_LABELS.supervisedNoticeDate}>
                  <div className="fc-val num">{fmtISODate(caseData.supervisedNoticeDate)}</div>
                </Fact>
              ) : null}
              {supervised.map((s) => (
                <div key={s.label} className="field-cell">
                  <div className="fc-label">{s.label}</div>{" "}
                  <div className="fc-val num">{fmtISODate(s.day)}</div>
                </div>
              ))}
              <Fact caseData={caseData} field="eta9089CertificationDate" label="Certification date">
                <div className={`fc-val num ${!isCertified ? "dim" : ""}`}>{fmtISODate(caseData.eta9089CertificationDate)}</div>
              </Fact>
              <div className="field-cell">
                <div className="fc-label">Expiration date</div>
                <div className={`fc-val num ${!caseData.eta9089ExpirationDate ? "dim" : ""}`}>
                  {caseData.eta9089ExpirationDate ? (
                    <span style={{ color: "var(--data-warn-ink)" }}>{fmtISODate(caseData.eta9089ExpirationDate)}</span>
                  ) : "-"}
                </div>
              </div>
              {caseData.eta9089DenialDate ? (
                <>
                  <Fact caseData={caseData} field="eta9089DenialDate" label="Denial date">
                    <div className="fc-val num">{fmtISODate(caseData.eta9089DenialDate)}</div>
                  </Fact>
                  <Fact caseData={caseData} field="eta9089ReconsiderationDate" label="Reconsideration requested">
                    <div className={`fc-val num ${!caseData.eta9089ReconsiderationDate ? "dim" : ""}`}>{fmtISODate(caseData.eta9089ReconsiderationDate)}</div>
                  </Fact>
                  <Fact caseData={caseData} field="eta9089ReconsiderationDeniedDate" label="Reconsideration denied">
                    <div className={`fc-val num ${!caseData.eta9089ReconsiderationDeniedDate ? "dim" : ""}`}>{fmtISODate(caseData.eta9089ReconsiderationDeniedDate)}</div>
                  </Fact>
                  <Fact caseData={caseData} field="eta9089BalcaRequestDate" label="BALCA review requested">
                    <div className={`fc-val num ${!caseData.eta9089BalcaRequestDate ? "dim" : ""}`}>{fmtISODate(caseData.eta9089BalcaRequestDate)}</div>
                  </Fact>
                  {laterDecisionOffered("eta9089BalcaDecisionDate", caseData, "form") ? (
                    <Fact caseData={caseData} field="eta9089BalcaDecisionDate" label={LATER_DECISION_LABELS.eta9089BalcaDecisionDate}>
                      <div className={`fc-val num ${!caseData.eta9089BalcaDecisionDate ? "dim" : ""}`}>{fmtISODate(caseData.eta9089BalcaDecisionDate)}</div>
                    </Fact>
                  ) : null}
                </>
              ) : null}
              <div className="field-cell">
                <div className="fc-label">Filing window</div>
                <div className="fc-val tabular-nums" style={{ fontSize: "0.875rem" }}>
                  {noDayToFile
                    ? "No day on these dates"
                    : filingWindowOpens && filingWindowCloses
                    ? `${fmtISOShort(filingWindowOpens)} to ${fmtISOShort(filingWindowCloses)}`
                    : "-"}
                </div>
              </div>
            </div>
            )}
            {!isCertified && (
              <div className="detail-status-bar">
                <ClockIcon className="h-4 w-4 shrink-0" style={{ color: "var(--stage-eta9089-ink)" }} />
                <span>
                  {reviewDue ? (
                    <>
                      {reviewDue.kind === "review" ? "ETA 9089 denied. Reconsideration or BALCA review is due " : "Reconsideration upheld the denial. BALCA review is due "}
                      <strong className="text-foreground">{fmtISODate(reviewDue.date)}</strong>, 30 days after the {reviewDue.kind === "review" ? "denial" : "notice"}.
                    </>
                  ) : denialStep === "reconsidering"
                    ? "ETA 9089 denied. Reconsideration requested, now awaiting the Certifying Officer."
                    : denialStep === "at-balca"
                      ? "ETA 9089 denied. BALCA review requested, now awaiting BALCA."
                    : denialStep === "balca-decided"
                      ? `${BALCA_DECIDED}.`
                    : denialStep === "request-balca"
                      ? "DOL looked at the denial again and didn't change the decision. BALCA review is due 30 days after the date on DOL's notice, so add that date here."
                    : denialStep === "over"
                      ? "The appeals board's decision is the last step at DOL, and the denial stands."
                    : denialStep === "certified"
                      ? "DOL's record now shows this case certified. Add the date on the certification here."
                      : isFiled
                        ? filedLine(audit?.due, audited.eta9089AuditResponseDate)
                        : cantFile ?? notFiledLine(recruitDone ? waitOver : undefined, filingWindowCloses, easternDay(), filingWindowOpens)}
                </span>
              </div>
            )}
          </div>
        </CardEditLink>
      </div>

      {/* The step an audited or denied case is at, as DOL's live record shows it. */}
      <DolStepNow
        step={denialStep && denialStep !== "over" && denialStep !== "certified" ? denialStep : audit ? "audit" : null}
        status={underSupervision ? SUPERVISED : dolStatus}
        since={denialStep === "at-balca" ? caseData.eta9089BalcaRequestDate : denialStep === "reconsidering" ? caseData.eta9089ReconsiderationDate : underSupervision ? caseData.supervisedNoticeDate : null}
        today={easternDay()}
      />{" "}
      <PermReviewsAsk caseData={caseData} />{" "}

      {/* RFI Section */}
      <CardEditLink href={buildEditSectionUrl(caseData._id, "eta9089")} label="Edit the ETA 9089 requests for information">
        <ResponseEntryGrid
          type="RFI"
          subtitle="DOL Audit"
          entries={rfiEntries}
          emptyIcon={<FileTextIcon className="h-8 w-8" />}
          emptyDescription="If DOL sends a request during an audit, add the request and the dates show here."
        />
      </CardEditLink>{" "}

      {/* The six months before filing, against the employer's WARN notices (20 CFR 656.17(k)). */}
      <LayoffCheckCard employer={employer} eta9089FilingDate={caseData.eta9089FilingDate} />
    </div>
  );
}
