"use client";

import { ChoiceRow } from "@/components/ui/choice-row";
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { CheckIcon, CopyIcon } from "@phosphor-icons/react";

import { expectedStage } from "@convex/lib/expectedStage";
import { longDate, monthYear } from "@convex/lib/months";
import { ExpectedSign } from "@/components/data/ExpectedSign";
import { DateInput } from "@/components/forms/DateInput";
import { CharLimit } from "@/components/ui/char-limit";
import { Label } from "@/components/ui/label";
import { SectionFold } from "@/components/ui/section-fold";
import { useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { DateRuler, type RulerMark } from "@/components/tools/DateRuler";
import { SelectedInFull } from "@/components/tools/SelectedInFull";
import { CaseAnswerLead } from "@/components/tools/CaseAnswerLead";
import { useN400OfficeCounts } from "@/components/tools/useN400OfficeCounts";
import { MonthFollowForm } from "@/components/uscis/MonthFollowForm";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { caseMarks, congressNote, decidedByWords, inquiryAnswer, ombudsmanFrom, OMBUDSMAN, postedInSentence, type InquiryAnswer } from "@/lib/uscisInquiry";
import { formatInt } from "@/lib/format";
import { caseLead } from "@/lib/caseAnswer";
import { FiledWithChoice, KindSoFar } from "@/components/uscis/OutlookByKind";
import type { FiledWithYou } from "@/lib/filedWithYou";
import type { FiledWith } from "@/lib/i485FiledWith";
import type { OutlookSet } from "@/lib/monthAhead";
import type { MonthFollowChoice } from "@/lib/monthFollow";
import { N400_CIVILIAN } from "@/lib/n400Offices";
import { n400OfficeHref, officeHref, officeKey } from "@/lib/uscisOffices";
import { readerToday } from "@/lib/readerToday";
import { daysBetween } from "@/lib/time";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

/** The forms whose receipt can name the National Benefits Center while the local field office's time is the one to read (USCIS's processing-times page, "more info"). */
const NBC_READS_FIELD_OFFICE: ReadonlySet<string> = new Set(["I-485", "N-400", "N-600"]);

/** One line of USCIS's newest posting as the page passes it: a form, a category and an office. */
export interface InquiryRow {
  form: string;
  subtype: string;
  label: string;
  office: string;
  officeLabel: string;
  /** The receipt date before which USCIS takes a question about a case. */
  requestDate: string | null;
  /** USCIS's posted time, the months it took to finish eight in ten, as a number and as printed. */
  posted: number | null;
  postedText: string | null;
  /**
   * The quarterly median, where USCIS's report has a line for this case. `wholeForm` marks a line that counts
   * every category of the form together (the I-140's): it's said of the form, never dated on this case.
   */
  median: { months: number; quarter: string; wholeForm?: boolean } | null;
}

/** What the page's own figures add to the posted rows, by form. */
export interface CaseExtras {
  /** The months ahead, for the forms whose sum holds. */
  outlooks: Readonly<Record<string, OutlookSet>>;
  /** The filing months that can be followed by email. */
  follows: Readonly<Record<string, MonthFollowChoice>>;
  /** The forms whose posted time can be followed by email. */
  postedFollows: readonly string[];
}

const NO_EXTRAS: CaseExtras = { outlooks: {}, follows: {}, postedFollows: [] };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * The category a form opens on, where the first one USCIS lists isn't one this site's readers hold: the
 * employment-based adjustment, the work permit and the travel paper filed with it, and the first I-140 class on
 * USCIS's list that rests on a PERM.
 */
const OPENS_ON: Record<string, string> = { "I-485": "131A", "I-765": "147-C9", "I-131": "141B-OTH", "I-140": "136A-E21" };
const SELECT =
  `mt-1.5 block w-full ${FIELD_BOX}`;
/** What each box of the note holds: a full name, a receipt or reference number, a short paragraph. */
const NAME_MAX = 120;
const NUMBER_MAX = 40;
const EXTRA_MAX = 1000;
const INPUT =
  "mt-1.5 block min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 py-2 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

const long = (iso: string) => longDate(iso) ?? iso;

/** A receipt day later than any posting's cutoff, so the calendar before a date is typed counts months from filing alone. */
const DAY_ONE = "2100-01-01";
const DAYS_PER_MONTH = 30.4375;
const monthsFromDayOne = (iso: string) => Math.round(daysBetween(DAY_ONE, iso) / DAYS_PER_MONTH);
const sayMonth = (iso: string) => (iso === DAY_ONE ? "Day one" : `Month ${monthsFromDayOne(iso)}`);

const STEPS = [
  { value: "ask", label: "Ask USCIS" },
  { value: "congress", label: "Congress" },
  { value: "ombudsman", label: "Ombudsman" },
  { value: "court", label: "Court" },
] as const;
type StepKey = (typeof STEPS)[number]["value"];

const E_REQUEST = "https://egov.uscis.gov/e-request/ccpt";
const USCIS_TIMES = "https://egov.uscis.gov/processing-times/";
const HOUSE = "https://www.house.gov/representatives/find-your-representative";
const SENATE = "https://www.senate.gov/senators/senators-contact.htm";
const OMBUDSMAN_PAGE = "https://www.dhs.gov/case-assistance";

/**
 * A USCIS case on its own calendar, from the form, the office and the receipt date: the day half of such cases
 * were decided by, the day eight in ten were, and the day USCIS will take a question about it, each from USCIS's
 * own figures. Then the steps after that day, in order, and a note for a congressional office. Everything typed
 * stays in this browser: the page sends nothing anywhere.
 */
export function UscisCaseTimeline({ rows, published, formNames, filedWithYou = null, extras = NO_EXTRAS, questions }: { rows: InquiryRow[]; published: string; formNames: Record<string, string>; filedWithYou?: FiledWithYou | null; extras?: CaseExtras; questions?: React.ReactNode }) {
  const ids = { form: useId(), subtype: useId(), office: useId(), receipt: useId(), name: useId(), number: useId(), asked: useId(), ref: useId(), extra: useId() };
  const forms = useMemo(() => [...new Set(rows.map((r) => r.form))].sort((a, b) => a.localeCompare(b, "en", { numeric: true })), [rows]);
  // A link from a form's own page opens on that form (`?form=I-140`). The address is only read: nothing typed here
  // goes into it.
  const linkedForm = (useUrlSearchParams().get("form") ?? "").trim().toUpperCase();
  const [pickedForm, setForm] = useState<string | null>(null);
  const form = pickedForm ?? (forms.includes(linkedForm) ? linkedForm : forms.includes("I-485") ? "I-485" : (forms[0] ?? ""));
  const subtypes = useMemo(() => [...new Map(rows.filter((r) => r.form === form).map((r) => [r.subtype, r.label])).entries()], [rows, form]);
  const [subtype, setSubtype] = useState("");
  // USCIS's first category is often one no reader here holds (the family-based adjustment, a deportation work permit).
  const opensOn = OPENS_ON[form] && subtypes.some(([s]) => s === OPENS_ON[form]) ? OPENS_ON[form]! : (subtypes[0]?.[0] ?? "");
  const pickedSubtype = subtypes.some(([s]) => s === subtype) ? subtype : opensOn;
  const offices = useMemo(() => rows.filter((r) => r.form === form && r.subtype === pickedSubtype), [rows, form, pickedSubtype]);
  const [office, setOffice] = useState("");
  const row = offices.find((r) => r.office === office) ?? offices[0] ?? null;
  const [receipt, setReceipt] = useState("");
  const [filedWith, setFiledWith] = useState<FiledWith | null>(null);
  const today = useMemo(() => readerToday(), []);
  const [step, setStep] = useState<StepKey>("ask");

  const dated = row !== null && DATE_RE.test(receipt) && receipt <= today;
  const notYet = DATE_RE.test(receipt) && receipt > today;
  const answer: InquiryAnswer | null = row && dated ? inquiryAnswer(receipt, row.requestDate, published, today) : null;
  const canAsk = answer !== null && (answer.kind === "now" || (answer.kind === "default" && answer.now));
  const filedMonth = receipt.slice(0, 7);
  const filed = filedWithYou?.forms[form];
  const filedShare = dated ? filed?.shares[filedMonth] : undefined;
  // Only a civilian N-400 at a field office has a line of its own.
  const code = row ? officeKey(row.office) : "";
  const n400Office = form === "N-400" && pickedSubtype === N400_CIVILIAN && n400OfficeHref(code) ? code : null;
  const n400 = useN400OfficeCounts(dated ? n400Office : null);
  // An I-485's months ahead by what it was filed with, once the kinds are held; any of them until picked.
  const outlooks = extras.outlooks[form];
  const chosen = outlooks?.byKind && filedWith ? outlooks.byKind[filedWith] : (outlooks?.all ?? null);
  const lead = dated && !n400.busy ? caseLead({ filed: receipt, office: n400Office, counts: n400.counts, outlook: chosen }) : null;
  const ours = lead && lead.kind !== "posted" ? lead : null;
  const monthFollow = extras.follows[form];
  const formWide = row?.median?.wholeForm ? row.median : null;
  const halfMonths = row?.median && !formWide ? row.median.months : null;
  // Before a date the same calendar counts months from the filing day; with one it counts days.
  const from = dated ? receipt : DAY_ONE;
  const marks = row ? caseMarks(from, halfMonths, row.posted) : null;
  const opens = dated || !row ? null : inquiryAnswer(DAY_ONE, row.requestDate, published, DAY_ONE);
  const openFrom = opens && (opens.kind === "later" || opens.kind === "default") ? opens.from : null;
  // The day a question opens: the cutoff already behind the case, or the day USCIS's formula gives.
  const askFrom = answer === null ? openFrom : answer.kind === "later" || answer.kind === "default" ? answer.from : null;
  const rulerEnd = askFrom ?? marks?.eightInTen ?? marks?.half ?? null;
  const rulerMarks: RulerMark[] = [
    ...(marks?.half && marks.half !== rulerEnd ? [{ at: marks.half, label: "Half decided by" } as RulerMark] : []),
    ...(marks?.eightInTen && marks.eightInTen !== rulerEnd ? [{ at: marks.eightInTen, label: "8 in 10 decided by" } as RulerMark] : []),
  ];

  const [name, setName] = useState("");
  const [number, setNumber] = useState("");
  const [asked, setAsked] = useState("");
  const [reference, setReference] = useState("");
  const [extra, setExtra] = useState("");
  const [copied, setCopied] = useState(false);
  const formLabel = `${form}${formNames[form] ? `, ${formNames[form]}` : ""}${row?.label ? ` (${row.label})` : ""}`;
  const note = row
    ? congressNote({
        name,
        receiptNumber: number.trim(),
        form: formLabel,
        filedOn: DATE_RE.test(receipt) ? long(receipt) : "",
        office: row.officeLabel,
        cutoff: row.requestDate && answer?.kind === "now" ? long(row.requestDate) : null,
        published: long(published),
        askedUscis: DATE_RE.test(asked) ? long(asked) : "",
        reference: reference.trim(),
        extra,
      })
    : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(note);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="object p-5 sm:p-8">
        <div aria-live="polite">
          {/* The picture first: the case's own calendar, with USCIS's two figures ticked on it. */}
          {!dated && row ? (
            <p className="mb-4 max-w-3xl font-heading text-2xl font-bold leading-snug sm:text-3xl">
              {halfMonths !== null
                ? `Half were decided within ${halfMonths} months.`
                : row.posted !== null
                  ? `8 in 10 were decided within ${postedInSentence(row.postedText) ?? `${row.posted} months`}.`
                  : "USCIS posts no time for this one."}{" "}
              {openFrom ? `Ask USCIS about yours after about ${monthsFromDayOne(openFrom)} months.` : null}
            </p>
          ) : null}{" "}
          <DateRuler
            from={rulerEnd ? from : null}
            to={rulerEnd}
            fromLabel={dated ? "Received" : "You file"}
            toLabel={askFrom ? (dated ? "You can ask from" : "Ask USCIS from") : marks?.eightInTen ? "8 in 10 decided by" : "Half decided by"}
            today={dated ? today : undefined}
            marks={rulerMarks}
            leftWord="to go"
            leftFill={dated ? undefined : "var(--chart-blue)"}
            say={dated ? undefined : sayMonth}
            emptyHint="Enter your receipt date"
            // The day a question can be asked is a date to act on, so it can go in a calendar.
            remind={askFrom && dated ? `${form} question to USCIS` : undefined}
          />{" "}
        </div>{" "}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0 mt-6">
          <div>
            <Label htmlFor={ids.form}>Form</Label>{" "}
            <select id={ids.form} value={form} onChange={(e) => { setForm(e.target.value); setSubtype(""); setOffice(""); }} className={SELECT}>
              {forms.map((f) => (
                <option key={f} value={f}>{formNames[f] ? `${f}, ${formNames[f]}` : f}</option>
              ))}
            </select>{" "}
            <SelectedInFull label={formNames[form] ? `${form}, ${formNames[form]}` : form} />
          </div>{" "}
          <div>
            <Label htmlFor={ids.subtype}>Category</Label>{" "}
            <select id={ids.subtype} value={pickedSubtype} onChange={(e) => { setSubtype(e.target.value); setOffice(""); }} className={SELECT}>
              {subtypes.map(([s, l]) => (
                <option key={s} value={s}>{l}</option>
              ))}
            </select>{" "}
            <SelectedInFull label={subtypes.find(([s]) => s === pickedSubtype)?.[1]} />
          </div>{" "}
          <div>
            <Label htmlFor={ids.office} className="leading-snug">Office on your receipt notice</Label>{" "}
            <select id={ids.office} value={row?.office ?? ""} onChange={(e) => setOffice(e.target.value)} className={SELECT}>
              {offices.map((r) => (
                <option key={r.office} value={r.office}>{r.officeLabel}</option>
              ))}
            </select>{" "}
            <SelectedInFull label={row?.officeLabel} />{" "}
            {NBC_READS_FIELD_OFFICE.has(form) ? (
              <p className="mt-1 text-sm text-muted-foreground">If yours says National Benefits Center, pick your local field office, as USCIS says to.</p>
            ) : null}
          </div>{" "}
          <div>
            <Label htmlFor={ids.receipt}>Receipt date</Label>{" "}
            <DateInput id={ids.receipt} value={receipt} onChange={(e) => setReceipt(e.target.value)} className="mt-1.5" />
          </div>
        </div>{" "}

        <div className="mt-6" aria-live="polite">
          {dated && n400.busy ? (
            <p role="status" className="mt-6 text-base text-muted-foreground">
              Reading this office&apos;s counts.
            </p>
          ) : null}{" "}
          {outlooks?.byKind ? (
            <div className="mt-6">
              <FiledWithChoice value={filedWith} onChange={setFiledWith} />{" "}
              {filedWith && dated && !ours ? (
                <div aria-live="polite" className="mt-4">
                  <KindSoFar outlooks={outlooks} kind={filedWith} month={filedMonth} />
                </div>
              ) : null}
            </div>
          ) : null}{" "}
          {ours ? <CaseAnswerLead lead={ours} form={form} filed={receipt} office={code} officeHref={officeHref(code)} /> : null}{" "}
          {ours ? (
            <>
              <h3 className="mt-8 font-heading text-lg font-bold">What USCIS posts</h3>{" "}
              <p className="mt-1 max-w-3xl text-base leading-relaxed">
                USCIS&apos;s time looks back at finished cases. Ours looks at the people still waiting, so the two can differ.
              </p>
            </>
          ) : null}
          {n400.failed && dated ? (
            <p className="mt-4 text-base text-muted-foreground">This office&apos;s counts couldn&apos;t be read just now, so here&apos;s USCIS&apos;s posted time alone.</p>
          ) : null}
          {lead?.kind === "posted" && lead.allButDone ? (
            <p className="mt-5 text-base leading-relaxed">Nearly everyone who filed then at this office has a decision.</p>
          ) : null}
          {notYet ? (
            <p className="mt-4 text-base text-muted-foreground">That date hasn&apos;t come yet. Enter the receipt date on your notice.</p>
          ) : !answer ? (
            <p className="mt-4 text-base text-muted-foreground">Enter the receipt date on your notice to see your case&apos;s dates.</p>
          ) : answer.kind === "now" ? (
            <Verdict small={ours !== null || n400.busy} tone="good" headline="You can ask USCIS about your case now.">
              USCIS takes questions for this one when the receipt date is before {long(answer.cutoff)}, and yours is. The posted time here is {postedInSentence(row?.postedText) ?? "not printed"}.
            </Verdict>
          ) : answer.kind === "edge" ? (
            <Verdict small={ours !== null || n400.busy} tone="warn" headline="Your receipt date is USCIS's cutoff day itself.">
              That&apos;s too close to call from the posting. Check your date with USCIS&apos;s own tool, linked below, before you ask.
            </Verdict>
          ) : answer.kind === "later" ? (
            <Verdict small={ours !== null || n400.busy} tone="wait" headline={`You can ask from about ${long(answer.from)}.`}>
              That&apos;s {formatInt(answer.days)} day{answer.days === 1 ? "" : "s"} from today, if USCIS&apos;s time for this one doesn&apos;t
              change. USCIS takes questions now only for receipt dates before {long(answer.cutoff)}, and the cutoff moves with each
              monthly posting.
            </Verdict>
          ) : (
            <Verdict small={ours !== null || n400.busy} tone={answer.now ? "good" : "wait"} headline={answer.now ? "You can ask USCIS about your case now." : `You can ask from ${long(answer.from)}.`}>
              USCIS posts no time for this one, so the default applies: a case may be asked about after six months pending.
            </Verdict>
          )}
          {dated && marks && (marks.half || marks.eightInTen || formWide) ? (
            <ul className="mt-5 space-y-2 text-base leading-relaxed">
              {marks.half && row?.median ? (
                <li>
                  <b className="font-bold">{decidedByWords("Half of cases like yours", marks.half, today, `the typical time of ${row.median.months} months`)}</b>{" "}
                  {marks.half < today ? <>USCIS&apos;s typical time for this kind of case was {row.median.months} months in</> : <>That time is for this kind of case in</>}{" "}
                  {row.median.quarter}, across every office.
                </li>
              ) : null}{" "}
              {marks.eightInTen ? (
                <li>
                  <b className="font-bold">
                    {decidedByWords("Eight in ten", marks.eightInTen, today, `the posted time of ${postedInSentence(row?.postedText) ?? `${row?.posted} months`}`)}
                  </b>{" "}
                  {marks.eightInTen < today ? <>USCIS&apos;s posted time for this office is {postedInSentence(row?.postedText) ?? "not printed"}.</> : null}{" "}
                  {/* No window given: the ruler above already counts the days past. */}
                  <ExpectedSign w={null} stage={expectedStage({ to: marks.eightInTen }, today)} today={today} className="mt-1.5" />
                </li>
              ) : null}{" "}
              {formWide && row ? (
                <li>
                  Across every {row.form} category together, half were decided within {formWide.months} months in{" "}
                  {formWide.quarter}. That figure counts all of them, so don&apos;t read a date for yours.
                </li>
              ) : null}
            </ul>
          ) : null}{" "}
          {filedWithYou && filed && filedShare ? (
            <p className="mt-4 text-base leading-relaxed">
              {/* Our own answer already says the share or the office's, so only the way to the month is left. */}
              {ours || (outlooks?.byKind && filedWith) ? null : (
                <>
                  <b className="font-bold">
                    {filedShare} of the {form}s filed in {monthYear(filedMonth)} are decided now
                  </b>
                  , on the receipts we check as of {long(filedWithYou.asOf)}.{" "}
                </>
              )}
              <Link href={filed.monthHref.replace("{month}", encodeURIComponent(filedMonth))} className="link">See that month and the ones nearby</Link>
              {filed.officesHref && !ours ? (
                <>
                  , or{" "}
                  <Link href={filed.officesHref} className="link">estimate when your field office reaches you</Link>
                </>
              ) : null}
              .
            </p>
          ) : null}{" "}
          <p className="mt-3 text-sm text-muted-foreground">
            From USCIS&apos;s posting of {long(published)}. USCIS&apos;s own{" "}
            <a href={USCIS_TIMES} className="link" target="_blank" rel="noopener noreferrer">processing times tool</a>{" "}
            is the last word.
          </p>
        </div>
      </div>{" "}

      {dated && monthFollow?.months.includes(filedMonth) ? (
        <MonthFollowForm
          // A new form or month starts the box afresh, so it never names the last one.
          key={`${form} ${filedMonth}`}
          forms={[monthFollow]}
          pageMonth={filedMonth}
          source="uscis-case-inquiry"
          intro={`Want one email when USCIS reaches ${monthYear(filedMonth)}? That day comes when at least half the ${form}s filed that month that we check are decided.`}
          className="border-2 border-border bg-card p-5"
        />
      ) : extras.postedFollows.includes(form) ? (
        <PostedFollowForm key={form} form={form} source="uscis-case-inquiry" className="border-2 border-border bg-card p-5" />
      ) : null}{" "}

      {questions}{" "}

      {form === "I-485" && (pickedSubtype === "131A" || pickedSubtype === "131A-FAM") ? (
        <p className="max-w-3xl border-l-[6px] border-l-data-warn pl-4 text-base leading-relaxed">
          <b className="font-bold">One thing the dates above can&apos;t see: your priority date.</b> USCIS can approve this application
          only while a visa number is available. The{" "}
          <Link href="/tools/i485-queue-position" className="link">place-in-line page</Link>{" "}
          checks yours against this month&apos;s visa bulletin.
        </p>
      ) : null}{" "}

      <section aria-labelledby={`${ids.form}-way`}>
        <SectionFold headingId={`${ids.form}-way`} foldOnWide title="What happens along the way" line="A receipt notice, then maybe fingerprints, more evidence or an interview">
        <p className="mt-2 max-w-3xl text-base leading-relaxed">
          USCIS mails a receipt notice with your receipt number, and for many forms an appointment to take fingerprints and a photo.
        </p>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed">
          USCIS may send a request for evidence or schedule an interview before deciding. None of these has a posted time, so the
          calendar above doesn&apos;t date them. The{" "}
          <Link href="/uscis-case-status" className="link">USCIS case status lookup</Link>{" "}
          shows the step your own case is on.
        </p>
        </SectionFold>
      </section>{" "}

      <section id="if-it-runs-late" className="scroll-mt-24" aria-labelledby={`${ids.form}-steps`}>
        <h2 id={`${ids.form}-steps`} className={SECTION_TITLE}>If the case runs late: the steps, in order</h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
          Waiting longer than other people at your field office doesn&apos;t open these steps by itself: your case inquiry date does,
          and the boxes above work yours out.
        </p>{" "}
        <ChoiceRow
          label="The steps"
          hideLabel
          options={STEPS.map((x, i) => ({ value: x.value, label: `${i + 1}. ${x.label}` }))}
          value={step}
          onChange={setStep}
          className="mt-4"
          rowClassName="grid grid-cols-2 sm:grid-cols-4"
        />{" "}
        <ol className="mt-4 max-w-3xl">
          <Step n={1} shown={step === "ask"} title="Ask USCIS" now={canAsk}>
            Once you&apos;re past the date above, send a case inquiry through{" "}
            <a href={E_REQUEST} className="link" target="_blank" rel="noopener noreferrer">USCIS&apos;s e-Request</a>, or call the Contact Center at
            800-375-5283. Keep the reference number USCIS sends: the Ombudsman asks for that number later. USCIS gives no time for an answer.
          </Step>{" "}
          <Step n={2} shown={step === "congress"} title="Ask your representative or senators">
            <p>
              A congressional office can ask USCIS on your behalf, usually once your case is outside normal processing. You&apos;ll sign the
              office&apos;s privacy release, because USCIS answers an office only with one.
            </p>{" "}
            <p>
              Find yours at{" "}
            <a href={HOUSE} className="link" target="_blank" rel="noopener noreferrer">house.gov</a> or{" "}
            <a href={SENATE} className="link" target="_blank" rel="noopener noreferrer">senate.gov</a>. The release form is on the office&apos;s own
            site. Many House offices take the form online instead of on paper, through the House&apos;s Digital Privacy Release Form
            (digitalprf.house.gov), which you open from your representative&apos;s casework page. The note below drafts the message.
            </p>
          </Step>{" "}
          <Step n={3} shown={step === "ombudsman"} title="Ask the CIS Ombudsman">
            The{" "}
            <a href={OMBUDSMAN_PAGE} className="link" target="_blank" rel="noopener noreferrer">Ombudsman</a>{" "}
            takes a delayed case once you asked USCIS in the last {OMBUDSMAN.contactWithinDays} days and gave the office at least {OMBUDSMAN.waitAtLeastDays},
            and not within {OMBUDSMAN.afterCongressDays} days of a congressional inquiry. The Ombudsman gives no time for an answer, and{" "}
            <a
              href="https://www.npr.org/2025/03/21/nx-s1-5336738/homeland-security-rif-cuts-dhs"
              className="link"
              target="_blank"
              rel="noopener noreferrer"
            >
              DHS cut the office&apos;s staff in March 2025
            </a>
            .
            {DATE_RE.test(asked) ? ` If you asked USCIS on ${long(asked)}, that's from ${long(ombudsmanFrom(asked, null))}.` : ""}
          </Step>{" "}
          <Step n={4} shown={step === "court"} title="Talk to an immigration attorney about mandamus">
            A mandamus case asks a federal court to order USCIS to decide. Courts treat it as a last resort, once the steps above are used up.
            Whether a delay is long enough is a question for a lawyer.
          </Step>
        </ol>
      </section>{" "}

      <section aria-labelledby={`${ids.form}-note`}>
        <SectionFold headingId={`${ids.form}-note`} foldOnWide title="A note for a congressional office" line="Fill in what you have and copy the note. Nothing leaves this browser.">
        <p className="mt-2 max-w-3xl text-base text-muted-foreground">
          Fill in what you have, then copy the note into the office&apos;s form or email. The note stays in this browser, and nothing is sent anywhere. Never include a Social Security number.
        </p>{" "}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <div>
            <Label htmlFor={ids.name}>Your name</Label>{" "}
            <input id={ids.name} maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} className={INPUT} autoComplete="name" />
          </div>{" "}
          <div>
            <Label htmlFor={ids.number}>Receipt number</Label>{" "}
            <input id={ids.number} maxLength={NUMBER_MAX} value={number} onChange={(e) => setNumber(e.target.value)} className={INPUT} autoComplete="off" spellCheck={false} />
          </div>{" "}
          <div>
            <Label htmlFor={ids.asked} className="leading-snug">The day you asked USCIS (optional)</Label>{" "}
            <DateInput id={ids.asked} value={asked} onChange={(e) => setAsked(e.target.value)} className="mt-1.5" />
          </div>{" "}
          <div>
            <Label htmlFor={ids.ref} className="leading-snug">USCIS&apos;s reference number (optional)</Label>{" "}
            <input id={ids.ref} maxLength={NUMBER_MAX} value={reference} onChange={(e) => setReference(e.target.value)} className={INPUT} autoComplete="off" spellCheck={false} />
          </div>
        </div>{" "}
        <div className="mt-4">
          <Label htmlFor={ids.extra} className="leading-snug">Anything the office should know (optional)</Label>{" "}
          <CharLimit max={EXTRA_MAX}>
            <textarea id={ids.extra} value={extra} onChange={(e) => setExtra(e.target.value)} rows={3} className={INPUT} />
          </CharLimit>
        </div>{" "}
        <pre className="mt-5 whitespace-pre-wrap break-words border-2 border-border bg-muted p-4 text-base leading-relaxed" data-testid="congress-note">
          {note}
        </pre>{" "}
        <button
          type="button"
          onClick={() => void copy()}
          className="mt-3 inline-flex min-h-11 items-center gap-2 border-2 border-foreground bg-primary px-4 py-2 font-bold text-primary-foreground"
        >
          {copied ? <CheckIcon size={18} weight="bold" aria-hidden="true" /> : <CopyIcon size={18} weight="bold" aria-hidden="true" />}
          {copied ? "Copied" : "Copy the note"}
        </button>
        </SectionFold>
      </section>
    </div>
  );
}

function Verdict({ tone, headline, small, children }: { tone: "good" | "warn" | "wait"; headline: string; small: boolean; children: React.ReactNode }) {
  // Green for open now, yellow for waiting: the site's one status code.
  const border = tone === "good" ? "border-l-data-good" : "border-l-data-warn";
  return (
    <div className={`mt-5 border-l-[6px] ${border} pl-4`}>
      <p className={`font-heading font-bold ${small ? "text-lg" : "text-2xl"}`}>{headline}</p>{" "}
      <p className="mt-2 text-base leading-relaxed">{children}</p>
    </div>
  );
}

function Step({ n, title, shown, now = false, children }: { n: number; title: string; shown: boolean; now?: boolean; children: React.ReactNode }) {
  return (
    <li hidden={!shown} className={shown ? "grid grid-cols-[2.75rem_minmax(0,1fr)] gap-3 [&>*]:min-w-0" : undefined}>
      <span className={`flex size-11 items-center justify-center border-2 border-foreground font-heading text-lg font-bold ${now ? "bg-primary text-primary-foreground" : ""}`} aria-hidden="true">
        {n}
      </span>
      <div>
        <p className="font-heading text-lg font-bold">
          {title}
          {now ? <span className="ml-2 text-base font-normal text-soft">Open to you now</span> : null}
        </p>{" "}
        <div className="mt-1 space-y-2 text-base leading-relaxed">{children}</div>
      </div>
    </li>
  );
}

