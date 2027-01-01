"use client";

/**
 * The case page's green card tab: the path past the I-140 and every date and receipt on it, then the visa bulletin
 * line the category and chargeability put the case in, with the priority date read against the newest bulletin. A
 * family-based case starts with its I-130 and reads the family bulletin's line; an immediate relative has none.
 *
 * The line's reading uses the central calculator (estimatePriorityDate) on the archive the public bulletin pages
 * read (/api/bulletin-line), so the case page and the public line page can't disagree. The bulletin says only when a
 * priority date is current; how long the I-485 and the work permit take is its own card (StepEstimatesCard), three
 * kinds of figure, each named.
 */

import Link from "next/link";
import {
  AirplaneTiltIcon,
  IdentificationCardIcon,
  CalendarCheckIcon,
  PencilSimpleIcon,
  ShieldIcon,
  UsersThreeIcon,
  CaretDownIcon,
} from "@phosphor-icons/react";

import { i130Filed } from "@convex/lib/perm/filed";
import { buildEditSectionUrl } from "@/lib/cases/editDeepLinks";
import { receiptPageHref } from "@/lib/cases/publicLinks";
import { bulletinsOf } from "@/lib/bulletinLineHistory";
import { lineName } from "@/lib/bulletinLines";
import { countryName } from "@/lib/countries";
import { easternDay } from "@/lib/time";
import { officeByCode, officePlace } from "@/lib/uscisOffices";
import { I485_FOLD_TITLES } from "@/lib/myCase/road";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import {
  CONSULAR_DATE_FIELDS,
  CONSULAR_DETAILS_OPEN,
  EB_CATEGORY_LABELS,
  FAMILY_CATEGORY_LABELS,
  GREEN_CARD_FIELD_LABELS,
  GREEN_CARD_PATH_LABELS,
  bulletinLineOf,
  casePriorityDate,
  prioritySourceWords,
  chargeabilityOf,
  estimatePriorityDate,
  greenCardPathOf,
  isFamilyBased,
  needsLaborCertification,
  PERMIT_RFE_FORMS,
  rfeEntriesOn,
  type ChartKind,
  type GreenCardDateField,
  type GreenCardReceiptField,
  type PriorityDateEstimate,
} from "@/lib/perm";
import { LATER_DECISION_LABELS, type LaterDecisionField } from "@convex/lib/laterDecisions";
import { STEP_DETAIL_LABELS } from "@convex/lib/stepDetails";
import { FilingDeniedNote } from "./FilingDeniedNote";
import { I485DeniedNote } from "./I485DeniedNote";
import { PetitionDeniedNote } from "./PetitionDeniedNote";
import { InvestorConditionsNote } from "./InvestorConditionsNote";
import type { CaseDetailData } from "./case-detail-types";
import { fmtISODate } from "./case-detail-utils";
import { PublicNumber } from "./PublicNumber";
import { ResponseEntryGrid } from "./ResponseEntryGrid";
import { BulletinAlertSwitch } from "./BulletinAlertSwitch";
import { useBulletinLine } from "./useBulletinLine";
import { bulletinSentence, i485FilingSentence } from "@/lib/visaAvailability";
import { PlaceStepsForCase } from "./PlaceStepsForCase";
import { I485_FORMS, PendingFormShares } from "./FormShares";
import { StepEstimatesCard } from "./StepEstimatesCard";
import { PostStatusNote } from "@/components/consular/PostStatusNote";
import { ConsularInterviewEstimateCard } from "./ConsularInterviewEstimateCard";
import { VisaStatusCard } from "./VisaStatusCard";
import { CaseReceiptsCard } from "./CaseReceiptsCard";
import { ClientTravelBanNote } from "./TravelBanNote";
import { CaseTimelineShare } from "./CaseTimelineShare";
import { CourtHearingsCard } from "./CourtHearingsCard";
import { CardEditLink } from "./CardEditLink";
import { StepNotStarted } from "./StepNotStarted";
import { Fact } from "./Fact";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { cn } from "@/lib/utils";

interface GreenCardTabProps {
  caseData: CaseDetailData;
}

/**
 * A row for one saved fact. `onlyWhenHeld`: a day most cases never have (a permit's own biometrics, the day it came),
 * shown once it's in. A client reading a firm's case never gets it, so an empty row would say the firm has none.
 */
type Row = { field: GreenCardDateField | "i130InterviewDate" | "petitionRevokedDate" | "eadDenialDate" | "apDenialDate"; onlyWhenHeld?: true } | { receipt: GreenCardReceiptField };

const ADJUSTMENT_ROWS: readonly Row[] = [
  { field: "i485FilingDate" },
  { field: "i485ReceiptDate" },
  { receipt: "i485ReceiptNumber" },
  { field: "i485BiometricsDate" },
  { field: "i485InterviewDate" },
  { field: "i485ApprovalDate" },
  { field: "i485DenialDate" },
];

const WORK_PERMIT_ROWS: readonly Row[] = [
  { field: "eadFilingDate" },
  { receipt: "eadReceiptNumber" },
  { field: "eadBiometricsDate", onlyWhenHeld: true },
  { field: "eadApprovalDate" },
  { field: "eadDenialDate", onlyWhenHeld: true },
  { field: "eadReceivedDate", onlyWhenHeld: true },
  { field: "eadExpirationDate" },
];

const TRAVEL_DOCUMENT_ROWS: readonly Row[] = [
  { field: "apFilingDate" },
  { receipt: "apReceiptNumber" },
  { field: "apBiometricsDate", onlyWhenHeld: true },
  { field: "apApprovalDate" },
  { field: "apDenialDate", onlyWhenHeld: true },
  { field: "apReceivedDate", onlyWhenHeld: true },
  { field: "apExpirationDate" },
];

/** The rest of the I-485; its Supplement J's receipt only on a case that holds one (convex/lib/i485jReceipts.ts). */
function moreRows(caseData: CaseDetailData): readonly Row[] {
  return [...(caseData.i485jReceiptNumber ? [{ receipt: "i485jReceiptNumber" } as const] : []), { field: "i485TransferDate" }];
}

/** Whether any row of these has something saved on it. */
const holdsAny = (rows: readonly Row[], caseData: CaseDetailData) =>
  rows.some((row) => !!caseData["receipt" in row ? row.receipt : row.field]);

/** A part of the I-485 under its own heading, closed until it holds something: a saved fact is never hidden. */
function RowsFold({ title, rows, caseData, office }: { title: string; rows: readonly Row[]; caseData: CaseDetailData; office?: string | null }) {
  const holds = !!office || holdsAny(rows, caseData);
  return (
    <details open={holds || undefined} className="group" style={{ borderTop: "1px solid var(--border)" }}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-base font-semibold [&::-webkit-details-marker]:hidden">
        <CaretDownIcon className="size-4 fold-caret" weight="bold" aria-hidden="true" />{" "}
        <KeepWhole>{title}</KeepWhole>
      </summary>
      <Cells rows={rows} caseData={caseData} office={office} />
    </details>
  );
}

/** The consulate's steps in State's order; a 221(g) shows only when the case has one, the visa and the entry once the
 * Privacy Policy names them (CONSULAR_DETAILS_OPEN). */
function consularRows(caseData: CaseDetailData): readonly Row[] {
  return CONSULAR_DATE_FIELDS.filter((f) => {
    if (f === "consularAdminProcessingDate") return !!caseData[f];
    if (f === "visaIssuedDate" || f === "usEntryDate") return CONSULAR_DETAILS_OPEN;
    return true;
  }).map((field) => ({ field }));
}

const CARD_ROWS: readonly Row[] = [{ field: "cardProducedDate" }, { field: "cardReceivedDate" }];

const I130_ROWS: readonly Row[] = [
  { field: "i130FilingDate" },
  { field: "i130ReceiptDate" },
  { receipt: "i130ReceiptNumber" },
  { field: "i130InterviewDate", onlyWhenHeld: true },
  { field: "i130ApprovalDate" },
  { field: "i130DenialDate" },
  { field: "petitionRevokedDate", onlyWhenHeld: true },
];

/** Where a priority date comes from, in the words the line card uses. */

/** "Work permit approved", not "Work permit (I-765) approved": the subhead already names the form. */
const SHORT_LABELS: Partial<Record<GreenCardDateField, string>> & Record<"i130InterviewDate" | LaterDecisionField, string> = {
  ...LATER_DECISION_LABELS,
  i130InterviewDate: STEP_DETAIL_LABELS.i130InterviewDate,
  eadApprovalDate: "Work permit approved",
  apApprovalDate: "Travel document approved",
};

/** `nvcNumber` on the consulate's steps alone: the National Visa Center's case number, or null while the case has none. */
function Cells({ rows, caseData, office, nvcNumber }: { rows: readonly Row[]; caseData: CaseDetailData; office?: string | null; nvcNumber?: string | null }) {
  return (
    <div className="field-grid" style={{ padding: 0, borderTop: "1px solid var(--border)" }}>
      {office ? (
        <div className="field-cell">
          <div className="fc-label">Field office</div>
          <div className="fc-val">{office}</div>
        </div>
      ) : null}
      {nvcNumber !== undefined ? (
        <div className="field-cell">
          <div className="fc-label">NVC case number</div>
          <div className={`fc-val mono ${nvcNumber ? "" : "dim"}`} data-private>
            {nvcNumber ?? "Not added"}
          </div>
        </div>
      ) : null}
      {rows.map((row) => {
        if ("receipt" in row) {
          const value = caseData[row.receipt];
          return (
            <Fact key={row.receipt} caseData={caseData} field={row.receipt} label={GREEN_CARD_FIELD_LABELS[row.receipt]} kind="number">
              <div className={`fc-val mono ${!value ? "dim" : ""}`} title={value || undefined} data-private>
                <PublicNumber isPrivate value={value} href={receiptPageHref(value)} />
              </div>
            </Fact>
          );
        }
        const value = caseData[row.field];
        if (row.onlyWhenHeld && !value) return null;
        return (
          <Fact key={row.field} caseData={caseData} field={row.field} label={SHORT_LABELS[row.field] ?? GREEN_CARD_FIELD_LABELS[row.field as GreenCardDateField]}>
            <div className={`fc-val num ${!value ? "dim" : ""}`}>{fmtISODate(value)}</div>
          </Fact>
        );
      })}
    </div>
  );
}

/** "November 2026" for "2026-11"; "newest" when the archive gave no month. */
function bulletinMonthWords(month: string | null): string {
  if (!month || !/^\d{4}-\d{2}$/.test(month)) return "newest";
  return new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
}

const CHART_NAME: Record<ChartKind, string> = { finalAction: "Final Action", datesForFiling: "Dates for Filing" };

/** One chart's reading in a sentence: current, shut, or how far the cutoff is behind the priority date. */
function chartSentence(chart: ChartKind, e: PriorityDateEstimate): string {
  const name = CHART_NAME[chart];
  if (!e.latest) return `The ${name} chart prints nothing for this line.`;
  if (e.latest.kind === "unavailable") return `No visa numbers on the ${name} chart this month.`;
  if (e.isCurrent) return `Current on the ${name} chart.`;
  if (e.latest.kind === "date" && e.daysFromCutoff !== null) {
    const months = Math.max(1, Math.round(Math.abs(e.daysFromCutoff) / 30.44));
    return `Not current yet on the ${name} chart: the cutoff is ${fmtISODate(e.latest.iso)}, about ${months.toLocaleString("en-US")} ${months === 1 ? "month" : "months"} before the priority date.`;
  }
  return `Not current yet on the ${name} chart.`;
}

/** What the line card says before it can name a line: the step the case is missing, and where it's added. */
function missingLineWords(caseData: CaseDetailData, where: string): string {
  if (isFamilyBased(caseData)) {
    if (caseData.familyCategory === "IR") {
      return "An immediate relative isn't in the visa bulletin: a visa is available as soon as the I-130 is approved.";
    }
    return `Add the family category and the country of birth ${where} to name the line.`;
  }
  return `Add the preference category and the country of birth ${where} to name the line.`;
}

/** The line the case is in, the priority date against the newest bulletin, and the alert for it. */
/** `where`: where the missing facts are added ("in the case form", or "under About you" on the person's own page). */
export function BulletinLineCard({ caseData, where = "in the case form" }: { caseData: CaseDetailData; where?: string }) {
  const bulletin = bulletinLineOf(caseData);
  const set = bulletin?.set;
  const category = bulletin?.category;
  const column = bulletin?.country;
  const priority = casePriorityDate(caseData);
  const { line, failed, uscisCharts } = useBulletinLine(set, category, column);

  const reading = (chart: ChartKind) =>
    line && priority && category && column
      ? estimatePriorityDate({ priorityDate: priority.date, category, country: column, chart, bulletins: bulletinsOf(line) })
      : null;
  const finalAction = reading("finalAction");
  const datesForFiling = reading("datesForFiling");
  // What the month means for the case, by the agency that finishes it: State's two charts on a consular case, never
  // the I-485 (bulletinSentence).
  const path = greenCardPathOf(caseData);
  const consular = path === "consular";
  const i485Filed = !!(caseData.i485FilingDate || caseData.i485ReceiptDate || caseData.i485ReceiptNumber);
  const sentence =
    !finalAction || !datesForFiling
      ? null
      : consular || i485Filed
        ? bulletinSentence({
            path,
            i485Filed,
            month: bulletinMonthWords(finalAction.asOfBulletin),
            current: { finalAction: finalAction.isCurrent, datesForFiling: datesForFiling.isCurrent },
          })
        : line && priority && category && column
          ? i485FilingSentence({ bulletins: bulletinsOf(line), charts: uscisCharts, category, country: column, priorityDate: priority.date, today: easternDay(), pathPicked: path !== undefined })
          : null;

  return (
    <section aria-label="Visa bulletin line" className="detail-card">
      <div className="detail-card-head">
        <h2 className="flex items-center gap-1.5">
          <CalendarCheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Visa bulletin line
        </h2>
      </div>
      <div className="space-y-3 p-4 text-sm">
        {category && column ? (
          <>
            <p className="font-heading text-lg font-bold">
              <KeepWhole>{lineName(category, column)}</KeepWhole>
            </p>{" "}
            <p className="text-soft">
              {keepWhole(
                priority
                  ? `Priority date ${fmtISODate(priority.date)}, ${prioritySourceWords(priority.from, caseData)}.`
                  : set === "family"
                    ? "The priority date is the I-130's filing day. Add that date to read the line."
                    : needsLaborCertification(caseData)
                      ? "The priority date is the ETA 9089's filing day. Add that date to read the line."
                      : `The priority date is ${prioritySourceWords("i140", caseData)}. Add that date to read the line.`,
              )}
            </p>{" "}
            {failed ? (
              <p className="text-data-warn-ink">The bulletin couldn&rsquo;t be read just now. Try again in a minute.</p>
            ) : finalAction && datesForFiling ? (
              <ul className="space-y-1.5">
                {/* Dates for Filing first: it's the chart a person can act on sooner (the Dec 19 2026 review). */}
                <li>{keepWhole(chartSentence("datesForFiling", datesForFiling))}</li>{" "}
                <li>{keepWhole(chartSentence("finalAction", finalAction))}</li>{" "}
                {sentence ? <li className="font-semibold">{keepWhole(sentence)}</li> : null}{" "}
                <li className="text-soft">
                  {keepWhole(
                    consular
                      ? `From the State Department's ${bulletinMonthWords(finalAction.asOfBulletin)} visa bulletin. NVC accepts visa applications by the Dates for Filing chart, and the State Department issues visas by the Final Action chart.`
                      : `From the State Department's ${bulletinMonthWords(finalAction.asOfBulletin)} visa bulletin. The Final Action chart determines when a green card can be approved. ${uscisCharts?.some((c) => c.chart) ? "USCIS names the chart for filing an I-485 each month." : "Each month USCIS says which chart decides when an I-485 can be filed."}`,
                  )}
                </li>
              </ul>
            ) : priority ? (
              <p className="text-soft">Reading the bulletin&hellip;</p>
            ) : null}
            {/* A failed read of the alert (a server a release behind) leaves the line on show without the switch. */}
            <ErrorBoundary fallback={<></>}>
              <BulletinAlertSwitch caseId={caseData._id} />
            </ErrorBoundary>
          </>
        ) : (
          <p className="text-soft">{keepWhole(missingLineWords(caseData, where))}</p>
        )}
      </div>
    </section>
  );
}

/** A family case's petition: its category and the I-130's dates and receipt. The Overview shows it too. */
export function I130Card({ caseData }: { caseData: CaseDetailData }) {
  const decided = caseData.i130ApprovalDate ? "Approved" : caseData.i130DenialDate ? "Denied" : i130Filed(caseData) ? "Filed" : "Not filed";
  return (
    <div className="detail-card">
      <div className="detail-card-head ch-i130">
        <h2 className="flex items-center gap-1.5">
          <UsersThreeIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <KeepWhole>{"I-130, the relative's petition"}</KeepWhole>
        </h2>{" "}
        <span className="flex items-center gap-3">
          <span className="head-badge">{decided}</span>{" "}
          <Link
            href={buildEditSectionUrl(caseData._id, "i130")}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
          >
            <PencilSimpleIcon aria-hidden="true" className="size-4" />
            Edit
          </Link>
        </span>
      </div>
      {!caseData.familyCategory && !holdsAny(I130_ROWS, caseData) ? (
        <StepNotStarted
          picture="family"
          words="The I-130 goes here: the filing day, the receipt number and USCIS's decision."
          href={buildEditSectionUrl(caseData._id, "i130")}
        />
      ) : (
        <>
          <div className="field-grid" style={{ padding: 0, borderTop: "1px solid var(--border)" }}>
            <div className="field-cell">
              <div className="fc-label">{GREEN_CARD_FIELD_LABELS.familyCategory}</div>
              <div className={`fc-val ${!caseData.familyCategory ? "dim" : ""}`}>
                {caseData.familyCategory ? keepWhole(FAMILY_CATEGORY_LABELS[caseData.familyCategory]) : "-"}
              </div>
            </div>
          </div>
          <Cells rows={I130_ROWS} caseData={caseData} />
        </>
      )}{" "}
      <PetitionDeniedNote caseData={caseData as unknown as Record<string, unknown>} className="m-4" />
    </div>
  );
}

export function GreenCardTab({ caseData }: GreenCardTabProps) {
  const path = greenCardPathOf(caseData);
  const head = path === "consular" ? "ch-consular" : path === "adjustment" ? "ch-i485" : "";
  const Icon = path === "consular" ? AirplaneTiltIcon : IdentificationCardIcon;
  const chargeability = chargeabilityOf(caseData);
  const family = isFamilyBased(caseData);
  const officeCode = caseData.i485FieldOffice;
  const found = officeCode ? officeByCode(officeCode) : undefined;
  const fieldOffice = found ? officePlace(found) : (officeCode ?? null);

  // A path picked with none of its days saved: one line and a button stand in for its rows of dashes.
  const notStarted =
    path === "adjustment"
      ? !holdsAny([...ADJUSTMENT_ROWS, ...CARD_ROWS], caseData)
      : path === "consular"
        ? !caseData.nvcCaseNumber && !holdsAny([...consularRows(caseData), ...CARD_ROWS], caseData)
        : false;

  return (
    <div className="space-y-6">
      {family ? <I130Card caseData={caseData} /> : null}

      {/* A plain card with its own edit link: the receipt numbers inside are links, and a link can't hold a link. */}
      <div className="detail-card">
          <div className={cn("detail-card-head", head)}>
            <h2 className="flex items-center gap-1.5">
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <KeepWhole>{path ? GREEN_CARD_PATH_LABELS[path] : "The green card"}</KeepWhole>
            </h2>{" "}
            <span className="flex items-center gap-3">
              <span className="head-badge">{caseData.cardReceivedDate ? "Card received" : path ? "In progress" : "Not started"}</span>{" "}
              <Link
                href={buildEditSectionUrl(caseData._id, "greenCard")}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
              >
                <PencilSimpleIcon aria-hidden="true" className="size-4" />
                Edit
              </Link>
            </span>
          </div>

          {(family ? caseData.familyCategory : caseData.ebCategory || caseData.i140Category) || caseData.countryOfBirth ? (
          <>
          <div className="detail-subhead">The case</div>
          <div className="field-grid" style={{ padding: 0, borderTop: "1px solid var(--border)" }}>
            {family ? (
              <div className="field-cell">
                <div className="fc-label">{GREEN_CARD_FIELD_LABELS.familyCategory}</div>
                <div className={`fc-val ${!caseData.familyCategory ? "dim" : ""}`}>{caseData.familyCategory || "-"}</div>
              </div>
            ) : (
              <div className="field-cell">
                <div className="fc-label">Preference category</div>
                <div className={`fc-val ${!caseData.ebCategory ? "dim" : ""}`}>
                  {caseData.ebCategory ? keepWhole(EB_CATEGORY_LABELS[caseData.ebCategory]) : caseData.i140Category || "-"}
                </div>
              </div>
            )}
            <div className="field-cell">
              <div className="fc-label">Country of birth</div>
              <div className={`fc-val ${!caseData.countryOfBirth ? "dim" : ""}`}>
                {caseData.countryOfBirth ? countryName(caseData.countryOfBirth) : "-"}
              </div>
            </div>
            <div className="field-cell">
              <div className="fc-label">Chargeability</div>
              <div className={`fc-val ${!chargeability ? "dim" : ""}`}>
                {chargeability ? countryName(chargeability) : "-"}
              </div>
            </div>
          </div>
          </>
          ) : null}

          {path === "adjustment" ? (
            <>
              <div className="detail-subhead" style={{ borderTop: "1px solid var(--border)" }}><KeepWhole>{"I-485"}</KeepWhole></div>
              {notStarted ? (
                <StepNotStarted
                  picture="card"
                  words="The I-485 goes here: filing, receipt, biometrics, interview and decision."
                  href={buildEditSectionUrl(caseData._id, "greenCard")}
                />
              ) : (
                <Cells rows={ADJUSTMENT_ROWS} caseData={caseData} />
              )}{" "}
              <I485DeniedNote caseData={caseData as unknown as Record<string, unknown>} className="m-4" />{" "}
              <InvestorConditionsNote caseData={caseData as unknown as Record<string, unknown>} className="m-4" />
              <RowsFold title={I485_FOLD_TITLES.ead} rows={WORK_PERMIT_ROWS} caseData={caseData} />
              <FilingDeniedNote caseData={caseData as unknown as Record<string, unknown>} of="ead" className="m-4" />
              <RowsFold title={I485_FOLD_TITLES.ap} rows={TRAVEL_DOCUMENT_ROWS} caseData={caseData} />
              <FilingDeniedNote caseData={caseData as unknown as Record<string, unknown>} of="ap" className="m-4" />
              <RowsFold title={I485_FOLD_TITLES.more} rows={moreRows(caseData)} caseData={caseData} office={fieldOffice} />
            </>
          ) : null}
          {path === "consular" ? (
            <>
              <div className="detail-subhead" style={{ borderTop: "1px solid var(--border)" }}>Consular processing</div>
              {notStarted ? (
                <StepNotStarted
                  picture="globe"
                  words="The consulate's steps go here, from the visa application to the card."
                  href={buildEditSectionUrl(caseData._id, "greenCard")}
                />
              ) : (
                <Cells rows={consularRows(caseData)} caseData={caseData} nvcNumber={caseData.nvcCaseNumber ?? null} />
              )}
            </>
          ) : null}
          {path && !notStarted ? (
            <>
              <div className="detail-subhead" style={{ borderTop: "1px solid var(--border)" }}>The card</div>
              <Cells rows={CARD_ROWS} caseData={caseData} />
            </>
          ) : null}
          {path ? null : (
            <StepNotStarted
              picture="card"
              words="Choose the I-485 in the US or a visa at a consulate in the case form, and the steps appear here."
              href={buildEditSectionUrl(caseData._id, "greenCard")}
              action="Choose the path"
            />
          )}
      </div>

      {/* The requests for evidence on the I-485, the work permit and the travel document (rfeForms.ts), each once one is
          recorded (the green card section of the case form adds them); the I-140's are on the I-140 tab, and a family
          case's petition's come first here, added in the I-130 section. */}
      {(["I-130", "I-129F", "I-485", ...PERMIT_RFE_FORMS] as const).map((form) => {
        const entries = rfeEntriesOn(caseData.rfeEntries, form);
        return entries.length > 0 ? (
          <CardEditLink key={form} href={buildEditSectionUrl(caseData._id, form === "I-130" || form === "I-129F" ? "i130" : "greenCard")} label={`Edit the ${form} requests for evidence`}>
            <ResponseEntryGrid
              type="RFE"
              form={form}
              subtitle="USCIS"
              entries={entries}
              emptyIcon={<ShieldIcon className="h-8 w-8" />}
              emptyDescription={`If USCIS asks for evidence during ${form} review, add the request and the dates show here.`}
            />
          </CardEditLink>
        ) : null;
      })}

      {/* An immigration court case's court and hearings, on either path, once the case has one (HEARING_DATES_OPEN). */}
      <CourtHearingsCard caseData={caseData} />

      {/* A server a release behind has no receipts query: the tab keeps its rows without the card. */}
      <ErrorBoundary fallback={<></>}>
        <CaseReceiptsCard caseId={caseData._id} neighbours={caseData} />
      </ErrorBoundary>

      {/* Its figures are employment-based (USCIS's posted time for those I-485s, people's employment timelines), and
          family cases never count in those, so a family case doesn't borrow them. */}
      {path === "adjustment" && !family ? <StepEstimatesCard caseData={caseData} permitCounts /> : null}

      {/* How USCIS has been deciding each form the case still waits on: the share approved and asked for evidence. */}
      <PendingFormShares caseData={caseData} forms={[...(family ? ([["i130", "I-130"]] as const) : []), ...(path === "adjustment" ? I485_FORMS : [])]} />

      <PlaceStepsForCase caseData={caseData as unknown as Record<string, unknown>} />

      {/* The case's own interview estimate: its consulate's scheduling month against its documentarily complete month. */}
      {path === "consular" ? <PostStatusNote slug={caseData.consularPost} forCase /> : null}
      {path === "consular" ? <ConsularInterviewEstimateCard caseData={caseData} /> : null}
      {path === "consular" ? (
        <ErrorBoundary fallback={<></>}>
          {caseData.colleague ? null : <VisaStatusCard caseId={caseData._id} caseData={caseData as unknown as Record<string, unknown>} kind="iv" />}
        </ErrorBoundary>
      ) : null}
      {path === "consular" ? <ClientTravelBanNote caseData={caseData as unknown as Record<string, unknown>} /> : null}

      <BulletinLineCard caseData={caseData} />

      <CaseTimelineShare caseData={caseData} />
    </div>
  );
}
