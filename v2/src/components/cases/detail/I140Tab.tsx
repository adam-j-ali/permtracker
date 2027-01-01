"use client";

import { ToneBadge } from "@/components/ui/badge";
import { ClockIcon, ShieldIcon } from "@phosphor-icons/react";
import { buildEditUrl, buildEditSectionUrl } from "@/lib/cases/editDeepLinks";
import type { CaseDetailData } from "./case-detail-types";
import { fmtISODate, computeWindowStatus } from "./case-detail-utils";
import { WindowCard } from "./WindowCard";
import { ResponseEntryGrid } from "./ResponseEntryGrid";
import { ReportedI140ForCase } from "./ReportedI140ForCase";
import { useStepFigures } from "@/hooks/useStepFigures";
import { officialTimeFor, type EstimateCaseDates } from "@/lib/caseStepEstimates";
import { formatAsOf } from "@/lib/dolFormat";
import { PremiumNote } from "./PremiumNote";
import { PublicNumber } from "./PublicNumber";
import { CardEditLink } from "./CardEditLink";
import { StepNotStarted } from "./StepNotStarted";
import { Fact } from "./Fact";
import { PetitionDeniedNote } from "./PetitionDeniedNote";
import { PendingFormShares } from "./FormShares";
import { PetitionKindTime } from "./PetitionKindTime";
import { PETITION_KIND_LABEL, petitionKindChoices, petitionKindOf } from "@convex/lib/petitionKind";
import { SERVICE_CENTER_CHOICES } from "@/lib/caseChoices";
import { BULLETIN_CATEGORIES_HREF, receiptPageHref } from "@/lib/cases/publicLinks";
import { LATER_DECISION_LABELS, petitionRevokedOn } from "@convex/lib/laterDecisions";
import { i140Filed } from "@convex/lib/perm/filed";
import { casePriorityDate, i140CategoryFor, i140PremiumCounts, needsLaborCertification, petitionFormOf, prioritySourceWords, rfeEntriesOn } from "@/lib/perm";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";

interface I140TabProps {
  caseData: CaseDetailData;
  /** Whether an EB-4 case may keep its kind of petition yet (usePetitionKindOpen). */
  kindOpen?: boolean;
}

export function I140Tab({ caseData, kindOpen = false }: I140TabProps) {
  // The petition's own form: the I-360 for an EB-4, the I-526 for an EB-5, else the I-140 (petitionFormOf).
  const form = petitionFormOf(caseData);
  // The petition's own requests: an I-485's, which the person records on their road, isn't shown as the petition's.
  const rfeEntries = rfeEntriesOn(caseData.rfeEntries, "I-140");

  const isFiled = i140Filed(caseData);
  // USCIS's posted time for the case's own category, said where too few people reported an I-140 like it.
  const { figures } = useStepFigures(form === "I-140", null, null);
  const o = figures ? officialTimeFor("i140", figures, caseData as unknown as EstimateCaseDates) : null;
  const posted = o
    ? `USCIS's posted time for this category is ${o.min === o.max ? o.min : `${o.min} to ${o.max}`} months: 8 in 10 were decided within that (posted ${formatAsOf(o.postedOn) ?? o.postedOn}).`
    : null;

  // I-140 filing window: from ETA 9089 certification to expiration. A case whose category needs no labor
  // certification has none, whatever certification it kept from before its category changed.
  const certified = needsLaborCertification(caseData);
  const ws = certified
    ? computeWindowStatus(
        caseData.eta9089CertificationDate,
        caseData.eta9089ExpirationDate,
        { filed: isFiled, filedLabel: caseData.i140FilingDate ? `${form} filed ${fmtISODate(caseData.i140FilingDate)}` : `${form} filed` },
      )
    : null;

  return (
    <div className="space-y-6">
      {/* I-140 Filing Window Card */}
      {ws && (
        <WindowCard
          ws={ws}
          title="I-140 filing window"
          to="to file the I-140"
          stageColor="var(--stage-i140)"
          startDate={caseData.eta9089CertificationDate}
          endDate={caseData.eta9089ExpirationDate}
        />
      )}

      {/* I-140 Petition Card */}
      <I140PetitionCard caseData={caseData} kindOpen={kindOpen} />

      {/* A premium I-140's clock: USCIS's last day, stopped and restarted by an evidence request, or the fee owed
          back once the day passes with nothing on the case (PremiumNote, the one rule in convex/lib/perm). */}
      {i140PremiumCounts(caseData) ? (
        <PremiumNote caseData={caseData as unknown as Record<string, unknown>} className="detail-card p-4 sm:p-5" />
      ) : null}

      {/* How I-140s like this one are going, from every case people reported: only for an I-140, never an EB-4's
          I-360 or an EB-5's I-526, which people's I-140 reports say nothing about. */}
      {form === "I-140" ? (
        <ReportedI140ForCase
          category={caseData.ebCategory?.startsWith("EB-1") ? caseData.ebCategory : caseData.i140Category}
          premium={caseData.i140PremiumProcessing}
          filedOn={caseData.i140FilingDate}
          decidedOn={caseData.i140ApprovalDate || caseData.i140DenialDate}
          posted={posted}
        />
      ) : null}{" "}

      {/* RFE Section */}
      <CardEditLink href={buildEditSectionUrl(caseData._id, "i140")} label="Edit the I-140 requests for evidence">
        <ResponseEntryGrid
          type="RFE"
          form={form}
          subtitle="USCIS"
          entries={rfeEntries}
          emptyIcon={<ShieldIcon className="h-8 w-8" />}
          emptyDescription={`If USCIS asks for evidence during ${form} review, add the request and the dates show here.`}
        />
      </CardEditLink>
    </div>
  );
}

/**
 * The I-140 petition: its category, dates, receipt and outcome. The I-140 tab shows it, and so does the Overview of a
 * case whose category needs no labor certification, where the petition is the case's first step.
 */
export function I140PetitionCard({ caseData, kindOpen = false }: I140TabProps) {
  const form = petitionFormOf(caseData);
  const isFiled = i140Filed(caseData);
  const priority = casePriorityDate(caseData);
  const revoked = petitionRevokedOn(caseData) !== null;
  const isApproved = !!caseData.i140ApprovalDate;
  const isDenied = !!caseData.i140DenialDate;
  const statusLabel = revoked ? "Revoked" : isApproved ? "Approved" : isDenied ? "Denied" : isFiled ? "Filed" : "Pending";
  const certified = needsLaborCertification(caseData);
  // An EB-4 and an EB-5 have no older I-140 category, so theirs is the preference category itself.
  const eb = caseData.ebCategory;
  const category = caseData.i140Category ?? (eb && (i140CategoryFor(eb) ?? eb));
  // An EB-4's kind of petition, which picks USCIS's posted time: offered once a case may keep it.
  const kind = petitionKindOf(caseData);
  // Nothing typed about the petition yet. An EB-4 still picking its kind keeps the card, which holds that box.
  const notStarted =
    !isFiled && !isApproved && !isDenied && !revoked && !caseData.i140ReceiptDate && !caseData.i140ReceiptNumber && !caseData.i140ServiceCenter && !kind && !(form === "I-360" && kindOpen);
  return (
    <div>
      <CardEditLink href={buildEditUrl(caseData._id, "i140FilingDate")} label={`Edit the ${form} petition`}>
        <div className="detail-card">
          <div className="detail-card-head ch-i140">
            <h2 className="flex items-center gap-1.5">
              <ShieldIcon className="h-3.5 w-3.5" />
              <KeepWhole>{`${form} petition`}</KeepWhole>
            </h2>{" "}
            <span className="head-badge">{statusLabel}</span>
          </div>

          {notStarted ? (
            <>
              <StepNotStarted
                picture="employer"
                words={`The ${form} goes here: the filing day, the receipt number and USCIS's decision.`}
                href={buildEditSectionUrl(caseData._id, "i140")}
              />
              {category || priority ? (
                <p className="px-4 pb-3 text-base">
                  {[category ? `Category ${category}` : null, priority ? `Priority date ${fmtISODate(priority.date)}` : null].filter(Boolean).join(". ")}
                </p>
              ) : null}
            </>
          ) : (
          <>
          {/* Filing Details */}
          <div className="detail-subhead">Filing details</div>
          <div className="field-grid" style={{ padding: 0, borderTop: "1px solid var(--border)" }}>
            <div className="field-cell">
              <div className="fc-label">Category</div>
              <div className={`fc-val ${!category ? "dim" : ""}`}>
                <PublicNumber value={category} href={category ? BULLETIN_CATEGORIES_HREF : null} />
              </div>
            </div>
            {form === "I-360" && (kindOpen || kind) ? (
              <Fact caseData={caseData} field="petitionKind" label={PETITION_KIND_LABEL} kind={petitionKindChoices("eb4")}>
                <div className={`fc-val ${kind ? "" : "dim"}`} data-private>{kind?.label ?? "-"}</div>
              </Fact>
            ) : null}
            <Fact caseData={caseData} field="i140FilingDate" label="Filing date">
              <div className={`fc-val num ${!caseData.i140FilingDate ? "dim" : ""}`}>{fmtISODate(caseData.i140FilingDate)}</div>
            </Fact>
            <div className="field-cell">
              <div className="fc-label">Priority date</div>
              <div className={`fc-val num ${!priority ? "dim" : ""}`} title={priority ? prioritySourceWords(priority.from, caseData).replace(/^\w/, (ch) => ch.toUpperCase()) : undefined}>
                {priority ? fmtISODate(priority.date) : "-"}
              </div>
            </div>
            {form === "I-140" ? (
              <Fact caseData={caseData} field="i140PremiumProcessing" label="Premium processing" kind="yesno">
                <div className={`fc-val ${!caseData.i140PremiumProcessing ? "dim" : ""}`}>
                  {caseData.i140PremiumProcessing ? "Yes" : "No"}
                </div>
              </Fact>
            ) : null}
          </div>

          {/* Receipt & Processing */}
          <div className="detail-subhead" style={{ borderTop: "1px solid var(--border)" }}>Receipt &amp; Processing</div>
          <div className="field-grid" style={{ padding: 0, borderTop: "1px solid var(--border)" }}>
            <Fact caseData={caseData} field="i140ReceiptDate" label="Receipt date">
              <div className={`fc-val num ${!caseData.i140ReceiptDate ? "dim" : ""}`}>{fmtISODate(caseData.i140ReceiptDate)}</div>
            </Fact>
            <Fact caseData={caseData} field="i140ReceiptNumber" label="Receipt number" kind="number">
              <div className={`fc-val mono ${!caseData.i140ReceiptNumber ? "dim" : ""}`} title={caseData.i140ReceiptNumber || undefined} data-private>
                <PublicNumber isPrivate value={caseData.i140ReceiptNumber} href={receiptPageHref(caseData.i140ReceiptNumber)} />
              </div>
            </Fact>
            <Fact caseData={caseData} field="i140ServiceCenter" label="Service center" kind={SERVICE_CENTER_CHOICES}>
              <div className={`fc-val mono ${!caseData.i140ServiceCenter ? "dim" : ""}`} title={caseData.i140ServiceCenter || undefined}>
                {caseData.i140ServiceCenter || "-"}
              </div>
            </Fact>
            {/* Premium asked for after filing: the premium clock counts from this day (PremiumNote). */}
            {form === "I-140" && (caseData.i140PremiumProcessing || caseData.i140I907ReceivedDate) ? (
              <Fact caseData={caseData} field="i140I907ReceivedDate" label="I-907 received">
                <div className={`fc-val num ${!caseData.i140I907ReceivedDate ? "dim" : ""}`}>{fmtISODate(caseData.i140I907ReceivedDate)}</div>
              </Fact>
            ) : null}
            {form === "I-140" && caseData.i907ReceiptNumber ? (
              <Fact caseData={caseData} field="i907ReceiptNumber" label="I-907 receipt number" kind="number">
                <div className="fc-val mono num" data-private>{caseData.i907ReceiptNumber}</div>
              </Fact>
            ) : null}
          </div>

          {/* Outcome */}
          <div className="detail-subhead" style={{ borderTop: "1px solid var(--border)" }}>Outcome</div>
          <div className="field-grid" style={{ padding: 0, borderTop: "1px solid var(--border)" }}>
            <Fact caseData={caseData} field="i140ApprovalDate" label="Approval date">
              <div className={`fc-val num ${!isApproved ? "dim" : ""}`}>{fmtISODate(caseData.i140ApprovalDate)}</div>
            </Fact>
            <Fact caseData={caseData} field="i140DenialDate" label="Denial date">
              <div className={`fc-val num ${!isDenied ? "dim" : ""}`}>{fmtISODate(caseData.i140DenialDate)}</div>
            </Fact>
            {caseData.petitionRevokedDate ? (
              <Fact caseData={caseData} field="petitionRevokedDate" label={LATER_DECISION_LABELS.petitionRevokedDate}>
                <div className="fc-val num">{fmtISODate(caseData.petitionRevokedDate)}</div>
              </Fact>
            ) : null}
            <div className="field-cell">
              <div className="fc-label">Status</div>
              <div className="fc-val">
                <ToneBadge tone={isApproved && !revoked ? "good" : isDenied || revoked ? "bad" : "flat"}>
                  {statusLabel}
                </ToneBadge>
              </div>
            </div>
          </div>

          </>
          )}

          {/* Status Summary */}
          {!isApproved && !isDenied && (
            <div className="detail-status-bar">
              <ClockIcon className="h-4 w-4 shrink-0" style={{ color: "var(--stage-i140-ink)" }} />
              <span>
                {keepWhole(isFiled
                  ? `${form} filed. Awaiting USCIS decision.`
                  : !certified
                    ? `This category needs no labor certification. File the ${form} with USCIS when it's ready.`
                    : caseData.eta9089CertificationDate
                    ? "PERM certified. Ready to file I-140 with USCIS."
                    : "Awaiting PERM certification before I-140 can be filed with USCIS.")}
              </span>
            </div>
          )}
        </div>
      </CardEditLink>
      <PetitionDeniedNote caseData={caseData as unknown as Record<string, unknown>} className="mt-3" />{" "}
      <PetitionKindTime caseData={caseData as unknown as Record<string, unknown>} className="mt-3" />{" "}
      <PendingFormShares caseData={caseData} forms={[["i140", form]]} />{" "}
      {/* 8 CFR 204.5(e), as USCIS's Policy Manual words it (Volume 6, Part E, Chapter 8; read Dec 22 2026). Outside the
          card's own link, so the two never nest. */}
      {isApproved && form === "I-140" ? (
        <p className="mt-3 text-base leading-relaxed">
          {keepWhole(
            "The priority date from an approved I-140 is normally kept for a later EB-1, EB-2 or EB-3 petition, even with a new employer. The date is lost if USCIS revokes the approval for fraud or a willful misrepresentation, because the labor certification was revoked or invalidated, or because the approval was a material error.",
          )}{" "}
          <a href="https://www.uscis.gov/policy-manual/volume-6-part-e-chapter-8" className="link inline-flex min-h-11 items-center" target="_blank" rel="noopener">
            {keepWhole("USCIS's Policy Manual on priority dates")}
          </a>
        </p>
      ) : null}
    </div>
  );
}
